import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Box, Button, Card, Checkbox, Dropdown, FormField, Heading, Input, Text, TextButton } from '@wix/design-system';
import { DismissSmall } from '@wix/wix-ui-icons-common/lazy';
import { download, errorMessage, languageName, languageOptions, loadTags, seg, SPEAKER_OPTIONS, toast, useLanguages, useTags, vs } from '../../lib/client';
import { clock, when, type Tx } from '../../lib/format';
import { CopyField, ErrorBox, Muted, Spinner, Stack } from '../../ui';
import { useMedia } from './Transcript';

const NEW = '__new__';
const POLL_MS = 5000;

export function Tags({ t, onChange, resync }: { t: Tx; onChange: () => Promise<void> | void; resync: boolean }) {
  const [key, setKey] = useState(0);
  const known = useTags(key);
  const [pick, setPick] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mine = t.tags ?? [];
  const free = known.filter((k) => !mine.some((m) => m.id === k.id));
  const sync = resync ? t.id : undefined;

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
      await onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const put = (tagId: string, add: boolean) => vs(`tags/${seg(tagId)}/transcriptions`, { method: 'POST', body: add ? { add: [t.id] } : { remove: [t.id] }, resync: sync });

  const add = () =>
    run(async () => {
      if (pick === NEW) {
        const tag = await vs<{ id: string }>('tags', { method: 'POST', body: { name: name.trim() } });
        await loadTags(true);
        setKey((k) => k + 1);
        await put(tag.id, true);
        setName('');
      } else await put(pick, true);
      setPick('');
    });

  return (
    <Stack gap="SP2">
      <Box gap="SP2" verticalAlign="middle" style={{ flexWrap: 'wrap' }}>
        <Text size="small" weight="bold">
          Tags
        </Text>
        {mine.map((tag) => (
          <Badge
            key={tag.id}
            size="small"
            skin="neutral"
            uppercase={false}
            suffixIcon={<DismissSmall />}
            onClick={() => !busy && void run(() => put(tag.id, false))}
            ariaLabel={`Remove the tag ${tag.name}`}
          >
            {tag.name}
          </Badge>
        ))}
        <Box width="180px">
          <Dropdown
            size="small"
            placeholder="Add a tag"
            options={[...free.map((x) => ({ id: x.id, value: x.name })), { id: NEW, value: 'New tag…' }]}
            selectedId={pick}
            onSelect={(o) => setPick(String(o.id))}
            disabled={busy}
          />
        </Box>
        {pick === NEW && (
          <Box width="180px">
            <Input size="small" placeholder="Tag name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onEnterPressed={() => name.trim() && !busy && void add()} />
          </Box>
        )}
        {pick && (
          <Button size="small" priority="secondary" onClick={() => void add()} disabled={busy || (pick === NEW && !name.trim())}>
            Add
          </Button>
        )}
      </Box>
      <ErrorBox error={error} onClose={() => setError('')} />
    </Stack>
  );
}

type SummaryState = { state: string; title?: string | null; summary?: string | null };

export function Summary({ id, resync }: { id: string; resync: boolean }) {
  const [s, setS] = useState<SummaryState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(() => vs<SummaryState>(`transcriptions/${seg(id)}/summary`).then(setS, (e) => setError(errorMessage(e))), [id]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (s?.state !== 'pending') return;
    const t = setTimeout(load, POLL_MS);
    return () => clearTimeout(t);
  }, [s, load]);
  const request = async () => {
    setBusy(true);
    setError('');
    try {
      await vs(`transcriptions/${seg(id)}/summarize`, { method: 'POST', idempotent: true, resync: resync ? id : undefined });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (error) return <ErrorBox error={error} />;
  if (!s) return <Spinner />;
  if (s.state === 'ready')
    return (
      <Stack gap="SP2">
        {s.title && <Heading size="small">{s.title}</Heading>}
        {String(s.summary ?? '')
          .split(/\n{2,}/)
          .map((p, i) => (
            <Text key={i}>{p}</Text>
          ))}
      </Stack>
    );
  if (s.state === 'pending') return <Muted>Writing the summary…</Muted>;
  if (s.state === 'unavailable') return <Muted>Summaries are not available right now.</Muted>;
  return (
    <Stack gap="SP2">
      <Muted>No summary yet. Recordings shorter than a minute don’t get one.</Muted>
      <Box>
        <Button priority="secondary" onClick={request} disabled={busy}>
          {busy ? 'Asking…' : 'Write a summary'}
        </Button>
      </Box>
    </Stack>
  );
}

type Track = { lang: string; state: string; error?: string | null; durationS?: number | null; voiceKey: string; voices?: string | null };
const DONE = ['sealed', 'ready', 'done', 'failed', 'error'];

export function Voices({ id }: { id: string }) {
  const languages = useLanguages();
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [lang, setLang] = useState('');
  const [play, setPlay] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { links } = useMedia(id, true);
  const path = `transcriptions/${seg(id)}/voice`;
  const load = useCallback(() => vs<Track[]>(path).then((r) => setTracks(Array.isArray(r) ? r : []), (e) => setError(errorMessage(e))), [path]);
  useEffect(() => {
    void load();
  }, [load]);
  const pending = (tracks ?? []).some((t) => !DONE.includes(t.state) && !t.error);
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [pending, load]);
  const render = async () => {
    setBusy(true);
    setError('');
    try {
      await vs(path, { method: 'POST', idempotent: true, body: { langs: [lang], voices: 'synthetic' } });
      setLang('');
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const have = new Set((tracks ?? []).map((t) => t.lang));
  const voiced = languages.filter((l) => l.voice && !have.has(l.code));
  return (
    <Stack gap="SP3">
      <Muted>VocalStack can read this transcription aloud in another language: each speaker’s own words, translated, in a voice of its own. Rendering a language is billed to your VocalStack workspace; a transcription holds up to 10 languages.</Muted>
      <ErrorBox error={error} onClose={() => setError('')} />
      {tracks === null && !error && <Spinner />}
      {tracks?.length === 0 && <Muted>No spoken translations yet.</Muted>}
      {(tracks ?? []).map((t) => {
        const ready = t.state === 'sealed' || t.state === 'ready' || t.state === 'done';
        return (
          <Stack key={`${t.lang}:${t.voiceKey}`} gap="SP1">
            <Box gap="SP2" verticalAlign="middle">
              <Text>{languageName(languages, t.lang)}</Text>
              {t.durationS ? <Muted>{clock(t.durationS)}</Muted> : null}
              <Badge size="small" uppercase={false} skin={t.error ? 'danger' : ready ? 'success' : 'standard'}>
                {t.error ? 'Failed' : ready ? 'Ready' : 'Rendering'}
              </Badge>
              {ready && links && (
                <TextButton size="small" onClick={() => setPlay(play === t.lang ? '' : t.lang)}>
                  {play === t.lang ? 'Hide player' : 'Listen'}
                </TextButton>
              )}
            </Box>
            {t.error && <Muted>{t.error}</Muted>}
            {play === t.lang && links && <audio controls autoPlay src={`${links.voice}${encodeURIComponent(t.lang)}`} style={{ width: '100%' }} />}
          </Stack>
        );
      })}
      {languages.length > 0 && (
        <Box gap="SP2" verticalAlign="bottom">
          <Box width="280px">
            <FormField label="Render a spoken translation in">
              <Dropdown placeholder="Choose a language" options={languageOptions(voiced, { auto: false, filter: (l) => l.voice })} selectedId={lang} onSelect={(o) => setLang(String(o.id))} />
            </FormField>
          </Box>
          <Button priority="secondary" onClick={render} disabled={busy || !lang}>
            {busy ? 'Starting…' : 'Render'}
          </Button>
        </Box>
      )}
    </Stack>
  );
}

type Link = { id: string; label: string; url: string; views: number; lastViewedAt?: string | null; revokedAt?: string | null; allowDownload: boolean; allowExport: boolean; allowTranslate: boolean };
const FLAGS: [keyof Link, string][] = [
  ['allowDownload', 'Download audio'],
  ['allowExport', 'Export transcript'],
  ['allowTranslate', 'Translate'],
];

export function ShareLinks({ parent, id }: { parent: 'transcriptions' | 'broadcasts'; id: string }) {
  const [links, setLinks] = useState<Link[] | null>(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await vs<{ links: Link[] }>(`${parent}/${seg(id)}/share-links`);
      setLinks((r.links ?? []).filter((l) => !l.revokedAt));
    } catch (e) {
      setError(errorMessage(e));
      setLinks([]);
    }
  }, [parent, id]);
  useEffect(() => {
    void load();
  }, [load]);
  const run = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k);
    setError('');
    try {
      await fn();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };
  return (
    <Stack gap="SP3">
      <Muted>Anyone with a share link can read the transcript and listen, without a VocalStack account. Revoke a link to stop it working.</Muted>
      <ErrorBox error={error} onClose={() => setError('')} />
      {links === null && <Spinner />}
      {links?.length === 0 && <Muted>No share links yet.</Muted>}
      {(links ?? []).map((l) => (
        <Card key={l.id}>
          <Card.Content>
            <Stack gap="SP2">
              <Box gap="SP2" verticalAlign="middle">
                <Text weight="bold">{l.label}</Text>
                <Muted>
                  {l.views} view{l.views === 1 ? '' : 's'}
                  {l.lastViewedAt ? ` · last ${when(l.lastViewedAt)}` : ''}
                </Muted>
              </Box>
              <CopyField label="Link" value={l.url} />
              <Box gap="SP4" verticalAlign="middle" style={{ flexWrap: 'wrap' }}>
                {FLAGS.map(([flag, text]) => (
                  <Checkbox key={flag} checked={l[flag] !== false} disabled={Boolean(busy)} onChange={(e) => void run(`${l.id}:${flag}`, () => vs(`share-links/${seg(l.id)}`, { method: 'PATCH', body: { [flag]: e.target.checked } }))}>
                    {text}
                  </Checkbox>
                ))}
                <Box marginLeft="auto">
                  <TextButton size="small" skin="destructive" disabled={Boolean(busy)} onClick={() => void run(`${l.id}:revoke`, () => vs(`share-links/${seg(l.id)}`, { method: 'DELETE' }))}>
                    Revoke
                  </TextButton>
                </Box>
              </Box>
            </Stack>
          </Card.Content>
        </Card>
      ))}
      <Box gap="SP2" verticalAlign="bottom">
        <Box width="280px">
          <FormField label="New link, for">
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Newsletter" />
          </FormField>
        </Box>
        <Button
          priority="secondary"
          disabled={Boolean(busy)}
          onClick={() =>
            void run('create', async () => {
              await vs(`${parent}/${seg(id)}/share-links`, { method: 'POST', body: { label: label.trim() || 'Shared link' } });
              setLabel('');
            })
          }
        >
          {busy === 'create' ? 'Creating…' : 'Create link'}
        </Button>
      </Box>
    </Stack>
  );
}

const FORMATS: [string, string, string][] = [
  ['pdf', 'PDF', 'pdf'],
  ['xlsx', 'Excel', 'xlsx'],
  ['txt', 'Plain text', 'txt'],
  ['md', 'Markdown', 'md'],
  ['srt', 'SRT subtitles', 'srt'],
  ['vtt', 'WebVTT subtitles', 'vtt'],
  ['json', 'JSON', 'json'],
];

export function Export({ t, running }: { t: Tx; running: boolean }) {
  const languages = useLanguages();
  const [lang, setLang] = useState('');
  const [timestamps, setTimestamps] = useState(true);
  const [speakers, setSpeakers] = useState(true);
  const [summary, setSummary] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const options = useMemo(() => [{ id: '', value: 'As spoken' }, ...languageOptions(languages, { auto: false, filter: (l) => l.translation })], [languages]);
  const get = async (format: string, ext: string) => {
    setBusy(format);
    setError('');
    try {
      await download(
        `transcriptions/${seg(t.id)}/export`,
        { format, lang: lang || undefined, timestamps: timestamps ? undefined : 'off', speakerLabels: speakers ? undefined : 'off', summary: summary ? true : undefined },
        `${(t.name || 'transcript').replace(/[^\w .-]+/g, '').slice(0, 80) || 'transcript'}.${ext}`,
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };
  return (
    <Stack gap="SP3">
      <Muted>{running ? 'The transcription is still running: an export now holds what is done so far.' : 'Download the transcript.'}</Muted>
      <Box gap="SP4" verticalAlign="bottom" style={{ flexWrap: 'wrap' }}>
        <Box width="260px">
          <FormField label="Language" statusMessage={lang ? 'A translation is billed to your VocalStack workspace.' : undefined}>
            <Dropdown options={options} selectedId={lang} onSelect={(o) => setLang(String(o.id))} />
          </FormField>
        </Box>
        <Checkbox checked={timestamps} onChange={(e) => setTimestamps(e.target.checked)}>
          Timestamps
        </Checkbox>
        <Checkbox checked={speakers} onChange={(e) => setSpeakers(e.target.checked)}>
          Speaker names
        </Checkbox>
        <Checkbox checked={summary} onChange={(e) => setSummary(e.target.checked)}>
          Include the summary
        </Checkbox>
      </Box>
      <ErrorBox error={error} onClose={() => setError('')} />
      <Box gap="SP2" style={{ flexWrap: 'wrap' }}>
        {FORMATS.map(([format, label, ext]) => (
          <Button key={format} priority="secondary" disabled={Boolean(busy)} onClick={() => void get(format, ext)}>
            {busy === format ? 'Preparing…' : label}
          </Button>
        ))}
      </Box>
    </Stack>
  );
}

export function TxSettings({ t, onSaved }: { t: Tx; onSaved: (t: Tx) => void }) {
  const languages = useLanguages();
  const [language, setLanguage] = useState(t.settings?.spokenLanguage ?? '');
  const [speakers, setSpeakers] = useState<string>(t.settings?.speakerLabels ?? 'auto');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      onSaved(await vs<Tx>(`transcriptions/${seg(t.id)}`, { method: 'PATCH', body: { settings: { spokenLanguage: language || null, speakerLabels: speakers } } }));
      toast('Settings saved.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack gap="SP3">
      <Muted>{t.live ? 'These apply to this live transcription from now on.' : 'These apply if the file is transcribed again, and speaker labels to how the transcript is shown and exported.'}</Muted>
      <Box gap="SP4">
        <Box width="280px">
          <FormField label="Spoken language">
            <Dropdown options={languageOptions(languages)} selectedId={language} onSelect={(o) => setLanguage(String(o.id))} />
          </FormField>
        </Box>
        <Box width="200px">
          <FormField label="Speaker labels">
            <Dropdown options={SPEAKER_OPTIONS} selectedId={speakers} onSelect={(o) => setSpeakers(String(o.id))} />
          </FormField>
        </Box>
      </Box>
      <ErrorBox error={error} />
      <Box>
        <Button onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save settings'}
        </Button>
      </Box>
    </Stack>
  );
}

export function Widget({ t, cms, onSync, onUnpublish, copyToCms, busy }: { t: Tx; cms: { published: boolean; syncedAt?: string | null } | null; onSync: () => void; onUnpublish: () => void; copyToCms: boolean; busy: boolean }) {
  return (
    <Stack gap="SP4">
      <Stack gap="SP2">
        <Text weight="bold">Show it on your site</Text>
        <Muted>In the Editor, add a VocalStack widget (Player, Transcript, Summary, Download or Clip) and pick this transcript from its list, which shows the transcripts copied to the CMS. Or paste this transcription ID: a pasted ID works when the transcription has one of the tags the site publishes (Settings).</Muted>
        <CopyField label="Transcription ID" value={t.id} />
        {t.shareUrl && <CopyField label="Public page" value={t.shareUrl} hint="Only people with a share link can open it, unless the transcription is on a public broadcast." />}
      </Stack>
      <Stack gap="SP2">
        <Text weight="bold">CMS</Text>
        {!copyToCms ? (
          <Muted>Copying transcripts to the CMS is off in Settings.</Muted>
        ) : cms?.published ? (
          <Muted>This transcript is in the Transcripts collection{cms.syncedAt ? `, copied ${when(String(cms.syncedAt))}` : ''}. Copy it again after you change it.</Muted>
        ) : (
          <Muted>This transcript is not in the Transcripts collection yet.</Muted>
        )}
        {copyToCms && (
          <Box gap="SP2">
            <Button priority="secondary" onClick={onSync} disabled={busy}>
              {cms?.published ? 'Copy to CMS again' : 'Copy to CMS'}
            </Button>
            {cms?.published && (
              <TextButton size="small" skin="destructive" onClick={onUnpublish} disabled={busy}>
                Remove from CMS
              </TextButton>
            )}
          </Box>
        )}
      </Stack>
    </Stack>
  );
}
