import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge, Box, Button, Card, Cell, Checkbox, Dropdown, FormField, Heading, Input, Layout, Text, TextButton } from '@wix/design-system';
import { DismissSmall } from '@wix/wix-ui-icons-common/lazy';
import { download, errorMessage, languageName, languageOptions, loadTags, seg, SPEAKER_OPTIONS, toast, useLanguages, useTags, vs } from '../../lib/client';
import { clock, when, type Tx } from '../../lib/format';
import { Actions, CopyField, ErrorBox, Muted, Section, Spinner, Stack } from '../../ui';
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
      {mine.length > 0 && (
        <Box gap="SP1" verticalAlign="middle" style={{ flexWrap: 'wrap' }}>
          {mine.map((tag) => (
            <Badge key={tag.id} size="small" skin="neutral" uppercase={false} suffixIcon={<DismissSmall />} onClick={() => !busy && void run(() => put(tag.id, false))} ariaLabel={`Remove the tag ${tag.name}`}>
              {tag.name}
            </Badge>
          ))}
        </Box>
      )}
      <Box gap="SP2" verticalAlign="middle">
        <Box flexGrow={1} minWidth={0}>
          <Dropdown
            size="small"
            placeholder="Add a tag"
            options={[...free.map((x) => ({ id: x.id, value: x.name })), { id: NEW, value: 'New tag…' }]}
            selectedId={pick}
            onSelect={(o) => setPick(String(o.id))}
            disabled={busy}
            popoverProps={{ appendTo: 'window' }}
          />
        </Box>
        {pick && pick !== NEW && (
          <Button size="small" priority="secondary" onClick={() => void add()} disabled={busy}>
            Add
          </Button>
        )}
      </Box>
      {pick === NEW && (
        <Box gap="SP2" verticalAlign="middle">
          <Box flexGrow={1} minWidth={0}>
            <Input size="small" autoFocus placeholder="Tag name" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onEnterPressed={() => name.trim() && !busy && void add()} />
          </Box>
          <Button size="small" priority="secondary" onClick={() => void add()} disabled={busy || !name.trim()}>
            Add
          </Button>
        </Box>
      )}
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
  const wrap = (body: React.ReactNode, suffix?: React.ReactNode) => (
    <Section title="Summary" suffix={suffix}>
      {body}
    </Section>
  );
  if (error) return wrap(<ErrorBox error={error} />);
  if (!s) return wrap(<Spinner />);
  if (s.state === 'ready')
    return wrap(
      <Stack gap="SP3">
        {s.title && <Heading size="small">{s.title}</Heading>}
        {String(s.summary ?? '')
          .split(/\n{2,}/)
          .map((p, i) => (
            <Text key={i}>{p}</Text>
          ))}
      </Stack>
    );
  if (s.state === 'pending') return wrap(<Muted>Writing the summary…</Muted>);
  if (s.state === 'unavailable') return wrap(<Muted>Summaries are not available right now.</Muted>);
  return wrap(
    <Muted>No summary yet. Recordings shorter than a minute don’t get one.</Muted>,
    <Button priority="secondary" onClick={request} disabled={busy}>
      {busy ? 'Asking…' : 'Write a summary'}
    </Button>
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
  const load = useCallback(
    () =>
      vs<Track[]>(path).then(
        (r) => setTracks(Array.isArray(r) ? r : []),
        (e) => setError(errorMessage(e))
      ),
    [path]
  );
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
  const shown = useMemo(() => {
    const rank = (t: Track) => (t.state === 'sealed' || t.state === 'ready' || t.state === 'done' ? 3 : t.error ? 0 : DONE.includes(t.state) ? 1 : 2);
    const best = new Map<string, Track>();
    for (const t of tracks ?? []) {
      const b = best.get(t.lang);
      if (!b || rank(t) > rank(b)) best.set(t.lang, t);
    }
    return [...best.values()];
  }, [tracks]);
  const have = new Set(shown.map((t) => t.lang));
  const voiced = languages.filter((l) => l.voice && !have.has(l.code));
  return (
    <Section
      title="Spoken translations"
      subtitle="VocalStack can read this transcription aloud in another language: each speaker’s own words, translated, in a voice of its own. Rendering a language is billed to your VocalStack workspace; a transcription holds up to 10 languages."
    >
      <Stack gap="SP4">
        <ErrorBox error={error} onClose={() => setError('')} />
        {tracks === null && !error && <Spinner />}
        {tracks?.length === 0 && <Muted>No spoken translations yet.</Muted>}
        {shown.map((t) => {
          const ready = t.state === 'sealed' || t.state === 'ready' || t.state === 'done';
          return (
            <Stack key={t.lang} gap="SP2">
              <Box gap="SP2" verticalAlign="middle">
                <Text weight="normal">{languageName(languages, t.lang)}</Text>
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
          <>
            <Card.Divider />
            <Box gap="SP2" verticalAlign="bottom">
              <Box width="50%">
                <FormField label="Render a spoken translation in">
                  <Dropdown placeholder="Choose a language" options={languageOptions(voiced, { auto: false, filter: (l) => l.voice })} selectedId={lang} onSelect={(o) => setLang(String(o.id))} />
                </FormField>
              </Box>
              <Button priority="secondary" onClick={render} disabled={busy || !lang}>
                {busy ? 'Starting…' : 'Render'}
              </Button>
            </Box>
          </>
        )}
      </Stack>
    </Section>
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
  const create = () =>
    void run('create', async () => {
      await vs(`${parent}/${seg(id)}/share-links`, { method: 'POST', body: { label: label.trim() || 'Shared link' } });
      setLabel('');
    });
  return (
    <Section title="Share links" subtitle="Anyone with a share link can read the transcript and listen, without a VocalStack account. Revoke a link to stop it working.">
      <Stack gap="SP4">
        <ErrorBox error={error} onClose={() => setError('')} />
        {links === null && <Spinner />}
        {links?.length === 0 && <Muted>No share links yet.</Muted>}
        {(links ?? []).map((l, i) => (
          <Stack key={l.id} gap="SP3">
            {i > 0 && <Card.Divider />}
            <Box gap="SP2" verticalAlign="middle">
              <Text weight="normal">{l.label}</Text>
              <Muted>
                {l.views} view{l.views === 1 ? '' : 's'}
                {l.lastViewedAt ? ` · last ${when(l.lastViewedAt)}` : ''}
              </Muted>
              <Box marginLeft="auto">
                <TextButton size="small" skin="destructive" disabled={Boolean(busy)} onClick={() => void run(`${l.id}:revoke`, () => vs(`share-links/${seg(l.id)}`, { method: 'DELETE' }))}>
                  Revoke
                </TextButton>
              </Box>
            </Box>
            <CopyField label="Link" value={l.url} />
            <Box gap="SP5" verticalAlign="middle" style={{ flexWrap: 'wrap' }}>
              {FLAGS.map(([flag, text]) => (
                <Checkbox key={flag} checked={l[flag] !== false} disabled={Boolean(busy)} onChange={(e) => void run(`${l.id}:${flag}`, () => vs(`share-links/${seg(l.id)}`, { method: 'PATCH', body: { [flag]: e.target.checked } }))}>
                  {text}
                </Checkbox>
              ))}
            </Box>
          </Stack>
        ))}
        <Card.Divider />
        <Box gap="SP2" verticalAlign="bottom">
          <Box width="50%">
            <FormField label="New link, for">
              <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Newsletter" onEnterPressed={() => !busy && create()} />
            </FormField>
          </Box>
          <Button priority="secondary" disabled={Boolean(busy)} onClick={create}>
            {busy === 'create' ? 'Creating…' : 'Create link'}
          </Button>
        </Box>
      </Stack>
    </Section>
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
        `${(t.name || 'transcript').replace(/[^\w .-]+/g, '').slice(0, 80) || 'transcript'}.${ext}`
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };
  return (
    <Section title="Export" subtitle={running ? 'The transcription is still running: an export now holds what is done so far.' : 'Download the transcript.'}>
      <Stack gap="SP4">
        <Layout gap="16px">
          <Cell span={6}>
            <FormField label="Language" statusMessage={lang ? 'A translation is billed to your VocalStack workspace.' : undefined}>
              <Dropdown options={options} selectedId={lang} onSelect={(o) => setLang(String(o.id))} />
            </FormField>
          </Cell>
          <Cell span={6}>
            <FormField label="Include">
              <Box direction="vertical" gap="SP2">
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
            </FormField>
          </Cell>
        </Layout>
        <ErrorBox error={error} onClose={() => setError('')} />
        <Card.Divider />
        <FormField label="Download as">
          <Box gap="SP2" style={{ flexWrap: 'wrap' }}>
            {FORMATS.map(([format, label, ext]) => (
              <Button key={format} priority="secondary" disabled={Boolean(busy)} onClick={() => void get(format, ext)}>
                {busy === format ? 'Preparing…' : label}
              </Button>
            ))}
          </Box>
        </FormField>
      </Stack>
    </Section>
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
    <Section title="Settings" subtitle={t.live ? 'These apply to this live transcription from now on.' : 'These apply if the file is transcribed again, and speaker labels to how the transcript is shown and exported.'}>
      <Stack gap="SP4">
        <Layout gap="16px">
          <Cell span={6}>
            <FormField label="Spoken language">
              <Dropdown options={languageOptions(languages)} selectedId={language} onSelect={(o) => setLanguage(String(o.id))} />
            </FormField>
          </Cell>
          <Cell span={6}>
            <FormField label="Speaker labels">
              <Dropdown options={SPEAKER_OPTIONS} selectedId={speakers} onSelect={(o) => setSpeakers(String(o.id))} />
            </FormField>
          </Cell>
        </Layout>
        <ErrorBox error={error} />
        <Actions>
          <Button onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save settings'}
          </Button>
        </Actions>
      </Stack>
    </Section>
  );
}

export function Widget({ t, cms, onSync, onUnpublish, copyToCms, busy }: { t: Tx; cms: { published: boolean; syncedAt?: string | null } | null; onSync: () => void; onUnpublish: () => void; copyToCms: boolean; busy: boolean }) {
  return (
    <Stack gap="SP6">
      <Section
        title="Show it on your site"
        subtitle="In the Editor, add a VocalStack widget (Player, Transcript, Summary, Download or Clip) and pick this transcript from its list, which shows the transcripts copied to the CMS. Or paste this transcription ID: a pasted ID works when the transcription has one of the tags the site publishes (Settings)."
      >
        <Stack gap="SP4">
          <CopyField label="Transcription ID" value={t.id} />
          {t.shareUrl && <CopyField label="Public page" value={t.shareUrl} hint="Only people with a share link can open it, unless the transcription is on a public broadcast." />}
        </Stack>
      </Section>
      <Section
        title="CMS"
        subtitle={
          !copyToCms
            ? 'Copying transcripts to the CMS is off in Settings.'
            : cms?.published
            ? `This transcript is in the Transcripts collection${cms.syncedAt ? `, copied ${when(String(cms.syncedAt))}` : ''}. Copy it again after you change it.`
            : 'This transcript is not in the Transcripts collection yet.'
        }
        suffix={
          copyToCms ? (
            <Box gap="SP3" verticalAlign="middle">
              {cms?.published && (
                <TextButton size="small" skin="destructive" onClick={onUnpublish} disabled={busy}>
                  Remove from CMS
                </TextButton>
              )}
              <Button priority="secondary" onClick={onSync} disabled={busy}>
                {cms?.published ? 'Copy to CMS again' : 'Copy to CMS'}
              </Button>
            </Box>
          ) : undefined
        }
      />
    </Stack>
  );
}
