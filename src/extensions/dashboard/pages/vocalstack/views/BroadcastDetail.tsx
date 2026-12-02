import { useCallback, useEffect, useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { Badge, Box, Button, Card, FormField, Heading, Input, Tabs, Text, TextButton } from '@wix/design-system';
import { confirm, errorMessage, languageName, seg, toast, useLanguages, vs } from '../lib/client';
import { bareUrl, clock, when, type Tx } from '../lib/format';
import { useNav } from '../nav';
import { CopyField, ErrorBox, Muted, Note, Spinner, Stack } from '../ui';
import { BroadcastFields, broadcastBody, CODE_MIN, liveOf, type Broadcast, type BroadcastValues } from './Broadcasts';
import { LiveControls } from './Detail';
import { ShareLinks } from './detail/Parts';

const POLL_MS = 5000;

function Qr({ url, name }: { url: string; name: string }) {
  const src = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(url);
    q.make();
    return q.createDataURL(6, 2);
  }, [url]);
  return (
    <Box direction="vertical" gap="SP2" align="left">
      <img src={src} alt={`QR code for ${bareUrl(url)}`} width={180} height={180} />
      <Box>
        <TextButton
          size="small"
          onClick={() => {
            const a = document.createElement('a');
            a.href = src;
            a.download = `${name.replace(/[^\w .-]+/g, '').slice(0, 60) || 'broadcast'} QR.gif`;
            document.body.appendChild(a);
            a.click();
            a.remove();
          }}
        >
          Download QR code
        </TextButton>
      </Box>
    </Box>
  );
}

function Recorded({ b }: { b: Broadcast }) {
  const { go } = useNav();
  const [items, setItems] = useState<Tx[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(
    async (next: string | null = null) => {
      try {
        const r = await vs<{ transcriptions: Tx[]; nextCursor?: string | null }>('transcriptions', { query: { broadcast: b.id, limit: 25, cursor: next, lifecycle: 'all' } });
        setItems((prev) => (next ? [...(prev ?? []), ...(r.transcriptions ?? [])] : r.transcriptions ?? []));
        setCursor(r.nextCursor ?? null);
      } catch (e) {
        setError(errorMessage(e));
        setItems([]);
      }
    },
    [b.id],
  );
  useEffect(() => {
    void load();
  }, [load, b.transcriptionCount]);
  if (error) return <ErrorBox error={error} />;
  if (!items) return <Spinner />;
  if (!items.length) return <Muted>Nothing recorded yet. Press Go live, or add an audio source and start recording from it.</Muted>;
  return (
    <Stack gap="SP2">
      {items.map((t) => (
        <Box key={t.id} gap="SP3" verticalAlign="middle">
          <Box direction="vertical" flexGrow={1}>
            <Box gap="SP2" verticalAlign="middle">
              <Text>{t.title?.trim() || t.name || when(t.startedAt ?? t.createdAt)}</Text>
              {['live', 'paused'].includes(t.state) && (
                <Badge size="small" skin={t.state === 'live' ? 'danger' : 'warning'} uppercase={false}>
                  {t.state === 'live' ? 'Live' : 'Paused'}
                </Badge>
              )}
            </Box>
            <Muted>{[when(t.startedAt ?? t.createdAt), t.durationS ? clock(t.durationS) : null].filter(Boolean).join(' · ')}</Muted>
          </Box>
          <TextButton size="small" onClick={() => go(`/transcriptions/${t.id}`)}>
            Open
          </TextButton>
        </Box>
      ))}
      {cursor && (
        <Box>
          <TextButton onClick={() => load(cursor)}>Load more</TextButton>
        </Box>
      )}
    </Stack>
  );
}

type Check = { state?: string; message?: string; problem?: string; fix?: string };

function Sources({ b, onChange }: { b: Broadcast; onChange: () => void }) {
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const live = liveOf(b);
  const run = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };
  return (
    <Stack gap="SP3">
      <Muted>An audio source is a stream VocalStack listens to and transcribes live: a YouTube live, an Icecast or HLS radio stream, or an RTMP feed.</Muted>
      <ErrorBox error={error} onClose={() => setError('')} />
      {(b.audioSources ?? []).length === 0 && <Muted>No audio sources yet.</Muted>}
      {(b.audioSources ?? []).map((s) => {
        const r = checks[s.id];
        return (
          <Stack key={s.id} gap="SP1">
            <Box gap="SP2" verticalAlign="middle">
              <Box direction="vertical" flexGrow={1}>
                <Text>{s.name || 'Stream'}</Text>
                <Muted>{bareUrl(s.url)}</Muted>
              </Box>
              <Button size="small" priority="secondary" disabled={Boolean(busy)} onClick={() => run(`check:${s.id}`, async () => setChecks({ ...checks, [s.id]: await vs<Check>(`broadcasts/${seg(b.id)}/audio-sources/${seg(s.id)}/check`, { query: { fresh: 1 } }) }))}>
                {busy === `check:${s.id}` ? 'Checking…' : 'Check'}
              </Button>
              <Button
                size="small"
                disabled={Boolean(busy) || Boolean(live)}
                onClick={() =>
                  run(`start:${s.id}`, async () => {
                    await vs(`broadcasts/${seg(b.id)}/record`, { method: 'POST', idempotent: true, body: { audioSource: s.id } });
                    onChange();
                  })
                }
              >
                Start recording
              </Button>
              <TextButton
                size="small"
                skin="destructive"
                disabled={Boolean(busy)}
                onClick={() =>
                  run(`remove:${s.id}`, async () => {
                    await vs(`broadcasts/${seg(b.id)}/audio-sources/${seg(s.id)}`, { method: 'DELETE' });
                    onChange();
                  })
                }
              >
                Remove
              </TextButton>
            </Box>
            {r && (
              <Note appearance={r.state === 'ready' ? 'success' : 'warning'}>
                {r.state === 'ready' ? 'The stream can be reached.' : r.message || r.problem || 'The stream could not be reached.'}
                {r.fix ? ` ${r.fix}` : ''}
              </Note>
            )}
          </Stack>
        );
      })}
      <Text weight="bold">Add a source</Text>
      <Box gap="SP2" verticalAlign="bottom" style={{ flexWrap: 'wrap' }}>
        <Box width="320px">
          <FormField label="Stream address">
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
          </FormField>
        </Box>
        <Box width="200px">
          <FormField label="Name (optional)">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>
        </Box>
        <Button
          priority="secondary"
          disabled={!url.trim() || Boolean(busy)}
          onClick={() =>
            run('add', async () => {
              await vs(`broadcasts/${seg(b.id)}/audio-sources`, { method: 'POST', body: { url: url.trim(), ...(name.trim() ? { name: name.trim() } : {}) } });
              setUrl('');
              setName('');
              onChange();
            })
          }
        >
          Add source
        </Button>
      </Box>
    </Stack>
  );
}

function Settings({ b, onSaved }: { b: Broadcast; onSaved: (b: Broadcast) => void }) {
  const [values, setValues] = useState<BroadcastValues>({
    name: b.name,
    code: b.code,
    language: b.settings?.spokenLanguage ?? '',
    speakers: b.settings?.speakerLabels ?? 'auto',
    access: b.access,
    password: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const becomingPrivate = values.access === 'private' && b.access !== 'private';
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      onSaved(await vs<Broadcast>(`broadcasts/${seg(b.id)}`, { method: 'PATCH', body: broadcastBody(values) }));
      toast('Broadcast saved.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box direction="vertical" gap="SP4" maxWidth="640px">
      <BroadcastFields values={values} onChange={setValues} />
      <ErrorBox error={error} />
      <Box>
        <Button onClick={save} disabled={busy || !values.name.trim() || values.code.length < CODE_MIN || (becomingPrivate && values.password.length < 4)}>
          {busy ? 'Saving…' : 'Save broadcast'}
        </Button>
      </Box>
    </Box>
  );
}

export default function BroadcastDetail({ id }: { id: string }) {
  const { go } = useNav();
  const languages = useLanguages();
  const [b, setB] = useState<Broadcast | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState('share');
  const load = useCallback(async () => {
    try {
      setB(await vs<Broadcast>(`broadcasts/${seg(id)}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);
  useEffect(() => {
    setB(null);
    void load();
  }, [load]);
  const live = b ? liveOf(b) : null;
  useEffect(() => {
    if (!live) return;
    const t = setInterval(load, POLL_MS);
    return () => clearInterval(t);
  }, [live, load]);

  const act = async (action: 'archive' | 'restore' | 'purge') => {
    if (action === 'purge' && !(await confirm('Delete permanently?', `${b?.name ?? 'This broadcast'} and its link are deleted for good. Its transcriptions stay.`, 'Delete permanently'))) return;
    setBusy(action);
    setNotice('');
    try {
      await vs(`broadcasts/${seg(id)}/${action}`, { method: 'POST' });
      if (action === 'restore') await load();
      else go('/broadcasts');
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const back = (
    <Box>
      <TextButton onClick={() => go('/broadcasts')}>← Broadcasts</TextButton>
    </Box>
  );
  if (error)
    return (
      <Stack>
        {back}
        <ErrorBox error={error} />
      </Stack>
    );
  if (!b) return <Spinner />;
  const archived = b.lifecycle === 'archived';

  return (
    <Stack>
      {back}
      <Box verticalAlign="top" gap="SP3">
        <Box direction="vertical" gap="SP1" flexGrow={1}>
          <Box gap="SP2" verticalAlign="middle">
            <Heading size="medium">{b.name}</Heading>
            {live && (
              <Badge size="small" skin={live.state === 'live' ? 'danger' : 'warning'} uppercase={false}>
                {live.state === 'live' ? 'Live' : live.state === 'paused' ? 'Paused' : 'Starting'}
              </Badge>
            )}
            {b.access === 'private' && (
              <Badge size="small" skin="neutral" uppercase={false}>
                Private
              </Badge>
            )}
            {archived && (
              <Badge size="small" skin="warning" uppercase={false}>
                Archived
              </Badge>
            )}
          </Box>
          <Muted>{[bareUrl(b.shareUrl), languageName(languages, b.settings?.spokenLanguage), live ? `${b.listenersNow ?? 0} listening now` : null].filter(Boolean).join(' · ')}</Muted>
        </Box>
        <Box gap="SP2">
          {archived ? (
            <>
              <Button priority="secondary" onClick={() => act('restore')} disabled={Boolean(busy)}>
                Restore
              </Button>
              <Button priority="secondary" skin="destructive" onClick={() => act('purge')} disabled={Boolean(busy)}>
                Delete permanently
              </Button>
            </>
          ) : (
            <>
              <Button onClick={() => go(`/live/${b.id}`)} disabled={Boolean(busy)}>
                {live ? 'Take over live' : 'Go live'}
              </Button>
              <Button priority="secondary" onClick={() => act('archive')} disabled={Boolean(busy) || Boolean(live)}>
                Archive
              </Button>
            </>
          )}
        </Box>
      </Box>
      <ErrorBox error={notice} onClose={() => setNotice('')} />
      {live && <LiveControls id={live.transcriptionId} state={live.state} onChange={load} />}
      <Card>
        <Tabs
          items={[
            { id: 'share', title: 'Share' },
            { id: 'recorded', title: 'Transcriptions' },
            { id: 'sources', title: 'Audio sources' },
            { id: 'settings', title: 'Settings' },
          ]}
          activeId={tab}
          onClick={(i) => setTab(String(i.id))}
        />
        <Card.Divider />
        <Card.Content>
          {tab === 'share' && (
            <Stack>
              <Box gap="SP6" style={{ flexWrap: 'wrap' }}>
                <Box direction="vertical" gap="SP3" flexGrow={1} minWidth="300px">
                  <CopyField label="Broadcast link" value={b.shareUrl} />
                  {b.access === 'public' ? (
                    <Muted>To show it on your site: in the Editor, add the VocalStack Player widget, set Play to A live broadcast and paste this link, or one of the share links below.</Muted>
                  ) : (
                    <Muted>Private broadcasts need the password, so the VocalStack Player on your site can’t show them. Make it public in Settings to show it on your site.</Muted>
                  )}
                  <Muted>Listeners open the link, or scan the code, to read and hear the transcript live in their own language.</Muted>
                </Box>
                <Qr url={b.shareUrl} name={b.name} />
              </Box>
              <Text weight="bold">Share links</Text>
              <ShareLinks parent="broadcasts" id={b.id} />
            </Stack>
          )}
          {tab === 'recorded' && <Recorded b={b} />}
          {tab === 'sources' && <Sources b={b} onChange={load} />}
          {tab === 'settings' && <Settings b={b} onSaved={setB} />}
        </Card.Content>
      </Card>
    </Stack>
  );
}
