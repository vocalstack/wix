import { useCallback, useEffect, useRef, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { Badge, Box, Button, Card, Dropdown, Heading, IconButton, Input, LinearProgressBar, Tabs, Text, TextButton } from '@wix/design-system';
import { Edit } from '@wix/wix-ui-icons-common/lazy';
import { api, confirm, errorMessage, languageName, languageOptions, seg, toast, useLanguages, vs, type Status } from '../lib/client';
import { bytes, isRecording, lengthOf, RUNNING, sourceLine, statusOf, titleOf, type Tx } from '../lib/format';
import { useNav } from '../nav';
import { ErrorBox, Muted, Note, Spinner, Stack, StatusBadge } from '../ui';
import Corrections from './detail/Corrections';
import { Export, ShareLinks, Summary, Tags, TxSettings, Voices, Widget } from './detail/Parts';
import { TranscriptView } from './detail/Transcript';

const POLL_MS = 5000;

type Cms = { published: boolean; syncedAt?: string | null; file: { id: string; name: string; mediaType: string; url: string } | null };

function Title({ value, onSave }: { value: string; onSave: (v: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  if (!editing)
    return (
      <Box gap="SP1" verticalAlign="middle">
        <Heading size="medium">{value}</Heading>
        <IconButton size="tiny" priority="tertiary" ariaLabel="Rename" onClick={() => (setDraft(value), setEditing(true))}>
          <Edit />
        </IconButton>
      </Box>
    );
  const save = async () => {
    if (!draft.trim()) return;
    setBusy(true);
    try {
      await onSave(draft.trim());
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box gap="SP2" verticalAlign="middle">
      <Box width="360px">
        <Input value={draft} maxLength={80} autoFocus onChange={(e) => setDraft(e.target.value)} onEnterPressed={save} onEscapePressed={() => setEditing(false)} />
      </Box>
      <Button size="small" onClick={save} disabled={busy || !draft.trim()}>
        Save
      </Button>
      <TextButton onClick={() => setEditing(false)}>Cancel</TextButton>
    </Box>
  );
}

export function LiveControls({ id, state, onChange }: { id: string; state: string; onChange: () => void }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const act = async (action: 'pause' | 'resume' | 'stop') => {
    setBusy(action);
    setError('');
    try {
      if (action === 'stop' && state === 'live') await vs(`transcriptions/${seg(id)}/pause`, { method: 'POST' });
      await vs(`transcriptions/${seg(id)}/${action}`, { method: 'POST', body: action === 'stop' ? { reason: 'Stopped from the Wix dashboard' } : undefined });
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };
  return (
    <Stack gap="SP2">
      <Box gap="SP2" verticalAlign="middle">
        <Badge size="small" skin={state === 'live' ? 'danger' : 'warning'} uppercase={false}>
          {state === 'live' ? 'Live' : 'Paused'}
        </Badge>
        <Button size="small" priority="secondary" onClick={() => act(state === 'live' ? 'pause' : 'resume')} disabled={Boolean(busy)}>
          {state === 'live' ? 'Pause' : 'Resume'}
        </Button>
        <Button size="small" priority="secondary" skin="destructive" onClick={() => act('stop')} disabled={Boolean(busy)}>
          {busy === 'stop' ? 'Stopping…' : 'Stop'}
        </Button>
      </Box>
      <ErrorBox error={error} />
    </Stack>
  );
}

export default function Detail({ id, status }: { id: string; status: Status }) {
  const { go } = useNav();
  const languages = useLanguages();
  const [t, setT] = useState<Tx | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tab, setTab] = useState('transcript');
  const [lang, setLang] = useState('');
  const [correcting, setCorrecting] = useState(false);
  const [busy, setBusy] = useState('');
  const [cms, setCms] = useState<Cms | null>(null);
  const wasRunning = useRef(false);
  const copyToCms = status.settings.copyToCms;

  const loadCms = useCallback(() => api<Cms>('owner/sync', { query: { transcriptionId: id } }).then(setCms, () => undefined), [id]);

  const load = useCallback(async () => {
    try {
      setT(await vs<Tx>(`transcriptions/${seg(id)}`));
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === 'not_found' ? 'This transcription is not in the workspace this site is connected to. It belongs to another workspace, or it was deleted in VocalStack.' : errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    setT(null);
    setError('');
    void load();
    void loadCms();
  }, [load, loadCms]);

  useEffect(() => {
    if (t) dashboard.setPageTitle(titleOf(t));
    return () => dashboard.setPageTitle(null);
  }, [t?.name, t?.title]);

  const running = Boolean(t && (RUNNING.includes(t.job?.state ?? '') || isRecording(t)));
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [running, load]);

  useEffect(() => {
    if (!t) return;
    const finished = t.job?.state === 'done' || (t.live && ['ended', 'finalized'].includes(t.state));
    if (wasRunning.current && finished && copyToCms) {
      api<{ published: boolean; skipped?: boolean }>('owner/sync', { body: { transcriptionId: id, auto: true } })
        .then((r) => {
          if (r.published && !r.skipped) toast('The transcript was copied to the CMS.');
          void loadCms();
        })
        .catch(() => undefined);
    }
    wasRunning.current = running;
  }, [t, running]);

  const resync = Boolean(cms?.published && copyToCms);

  const act = async (action: 'archive' | 'restore' | 'purge') => {
    if (action === 'purge') {
      const ok = await confirm('Delete permanently?', `${t ? titleOf(t) : 'This transcription'}, its transcript, audio and translations are deleted for good. Its copy in the CMS is removed too.`, 'Delete permanently');
      if (!ok) return;
    }
    setBusy(action);
    setNotice('');
    try {
      await vs(`transcriptions/${seg(id)}/${action}`, { method: 'POST', resync: resync ? id : undefined });
      if (action === 'restore') await load();
      else {
        toast(action === 'archive' ? 'Archived. It is no longer shown on your site.' : 'Deleted.');
        go('/transcriptions');
      }
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const retry = async () => {
    setBusy('retry');
    setNotice('');
    try {
      await vs(`transcriptions/${seg(id)}/job/retry`, { method: 'POST' });
      await load();
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const sync = async () => {
    setBusy('sync');
    setNotice('');
    try {
      await api('owner/sync', { body: { transcriptionId: id } });
      toast('Copied to the CMS.');
      await loadCms();
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const unpublish = async () => {
    const ok = await confirm('Remove from the CMS?', 'The transcript is taken out of the Transcripts collection. It stays in VocalStack.', 'Remove');
    if (!ok) return;
    setBusy('sync');
    try {
      await api('owner/sync', { method: 'DELETE', query: { transcriptionId: id } });
      await loadCms();
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const rename = async (name: string) => {
    try {
      setT(await vs<Tx>(`transcriptions/${seg(id)}`, { method: 'PATCH', body: { name }, resync: resync ? id : undefined }));
    } catch (e) {
      setNotice(errorMessage(e));
    }
  };

  const back = (
    <Box>
      <TextButton onClick={() => go('/transcriptions')}>← Transcriptions</TextButton>
    </Box>
  );

  if (error)
    return (
      <Stack>
        {back}
        <ErrorBox error={error} />
      </Stack>
    );
  if (!t) return <Spinner />;

  const chip = statusOf(t);
  const archived = t.lifecycle === 'archived';
  const failed = t.job?.state === 'failed';
  const live = t.live && ['live', 'paused'].includes(t.state);
  const recorded = !t.live || (Boolean(t.state) && t.state !== 'idle');
  const playable = recorded && !failed && (t.job?.hasAudio ?? true) && !live;
  const video = Boolean(t.job?.hasVideo);
  const source = t.job?.source;
  const meta = [sourceLine(t), source?.format, source?.bytes ? bytes(source.bytes) : null, lengthOf(t) !== '—' ? lengthOf(t) : null, languageName(languages, t.settings?.spokenLanguage ?? t.spokenLanguage)].filter(Boolean).join(' · ');
  const translatable = [{ id: '', value: 'As spoken' }, ...languageOptions(languages, { auto: false, filter: (l) => l.translation })];
  const nothing = <Muted>Nothing recorded yet.</Muted>;

  const tabs = [
    { id: 'transcript', title: 'Transcript' },
    { id: 'summary', title: 'Summary' },
    { id: 'voices', title: 'Spoken translations' },
    { id: 'share', title: 'Share' },
    { id: 'widget', title: 'Site and CMS' },
    { id: 'export', title: 'Export' },
    { id: 'settings', title: 'Settings' },
  ];

  return (
    <Stack>
      {back}
      <Box verticalAlign="top" gap="SP3">
        <Box direction="vertical" gap="SP1" flexGrow={1}>
          <Box gap="SP2" verticalAlign="middle">
            <Title value={titleOf(t)} onSave={rename} />
            <StatusBadge chip={chip} />
            {archived && (
              <Badge size="small" skin="warning" uppercase={false}>
                Archived
              </Badge>
            )}
            {cms?.published && (
              <Badge size="small" skin="neutral" uppercase={false}>
                In CMS
              </Badge>
            )}
          </Box>
          <Muted>{meta}</Muted>
          {cms?.file && <Muted>Media Manager file: {cms.file.name}</Muted>}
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
              {copyToCms && recorded && !running && (
                <Button priority="secondary" onClick={sync} disabled={Boolean(busy)}>
                  {busy === 'sync' ? 'Copying…' : cms?.published ? 'Sync to CMS' : 'Copy to CMS'}
                </Button>
              )}
              <Button priority="secondary" onClick={() => act('archive')} disabled={Boolean(busy) || Boolean(live)}>
                Archive
              </Button>
            </>
          )}
        </Box>
      </Box>

      <ErrorBox error={notice} onClose={() => setNotice('')} />
      <Tags t={t} onChange={load} resync={resync} />

      {failed && (
        <Note appearance="danger" title={t.job?.errorCode === 'stopped' ? 'Stopped' : 'The transcription failed'}>
          <Stack gap="SP2">
            <Text size="small">{t.job?.error || 'The transcription failed.'}</Text>
            {t.job?.errorCode !== 'stopped' && (
              <Box>
                <Button size="small" priority="secondary" onClick={retry} disabled={Boolean(busy)}>
                  {busy === 'retry' ? 'Retrying…' : 'Try again'}
                </Button>
              </Box>
            )}
          </Stack>
        </Note>
      )}
      {chip?.pct !== undefined && (
        <Box direction="vertical" gap="SP1" maxWidth="420px">
          <Text size="small">{chip.label}</Text>
          <LinearProgressBar value={chip.pct} />
        </Box>
      )}
      {live && <LiveControls id={t.id} state={t.state} onChange={load} />}

      <Card>
        <Tabs items={tabs} activeId={tab} onClick={(i) => setTab(String(i.id))} />
        <Card.Divider />
        <Card.Content>
          {tab === 'transcript' &&
            (recorded ? (
              <Stack gap="SP3">
                <Box gap="SP3" verticalAlign="middle">
                  {!correcting && (
                    <Box width="240px">
                      <Dropdown options={translatable} selectedId={lang} onSelect={(o) => setLang(String(o.id))} />
                    </Box>
                  )}
                  {!running && !archived && (
                    <Button priority={correcting ? 'primary' : 'secondary'} onClick={() => (setCorrecting(!correcting), setLang(''))}>
                      {correcting ? 'Done correcting' : 'Correct the transcript'}
                    </Button>
                  )}
                </Box>
                {lang && !correcting && <Muted>Reading it in another language is billed to your VocalStack workspace the first time.</Muted>}
                {correcting ? <Corrections transcriptionId={t.id} playable={playable} video={video} resync={resync} /> : <TranscriptView key={`${t.id}:${t.job?.state}:${t.state}`} transcriptionId={t.id} lang={lang || undefined} playable={playable} video={video} resync={resync} />}
              </Stack>
            ) : (
              nothing
            ))}
          {tab === 'summary' && (recorded ? <Summary id={t.id} resync={resync} /> : nothing)}
          {tab === 'voices' && (recorded && !running ? <Voices id={t.id} /> : <Muted>Spoken translations can be rendered once the transcription has finished.</Muted>)}
          {tab === 'share' && <ShareLinks parent="transcriptions" id={t.id} />}
          {tab === 'widget' && <Widget t={t} cms={cms} onSync={sync} onUnpublish={unpublish} copyToCms={copyToCms} busy={Boolean(busy)} />}
          {tab === 'export' && (recorded ? <Export t={t} running={running} /> : nothing)}
          {tab === 'settings' && <TxSettings t={t} onSaved={setT} />}
        </Card.Content>
      </Card>
    </Stack>
  );
}
