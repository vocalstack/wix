import { useCallback, useEffect, useRef, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { Badge, Box, Button, Card, Cell, Dropdown, IconButton, Input, Layout, LinearProgressBar, Tabs, Text, TextButton } from '@wix/design-system';
import { Edit } from '@wix/wix-ui-icons-common/lazy';
import { api, confirm, errorMessage, languageName, languageOptions, seg, toast, useLanguages, vs, type Status } from '../lib/client';
import { bytes, isRecording, lengthOf, RUNNING, sourceLine, statusOf, titleOf, type Tx } from '../lib/format';
import { useNav } from '../nav';
import { ErrorBox, Fact, host, Muted, Note, Screen, Section, Spinner, Stack, StatusBadge } from '../ui';
import Corrections from './detail/Corrections';
import { MetadataFact } from './detail/Metadata';
import { Export, ShareLinks, Summary, Tags, TxSettings, Voices, Widget } from './detail/Parts';
import { TranscriptView } from './detail/Transcript';
import { TxWidgets } from './detail/Widgets';

const POLL_MS = 5000;

type Cms = { published: boolean; syncedAt?: string | null; file: { id: string; name: string; mediaType: string; url: string } | null };

function Title({ value, onSave }: { value: string; onSave: (v: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  if (!editing)
    return (
      <Box gap="SP2" verticalAlign="middle" minWidth={0}>
        <span>{value}</span>
        <IconButton size="small" priority="tertiary" ariaLabel="Rename" onClick={() => (setDraft(value), setEditing(true))}>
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
      <Box width="420px">
        <Input size="medium" value={draft} maxLength={80} autoFocus onChange={(e) => setDraft(e.target.value)} onEnterPressed={save} onEscapePressed={() => setEditing(false)} />
      </Box>
      <Button size="small" onClick={save} disabled={busy || !draft.trim()}>
        Save
      </Button>
      <TextButton skin="dark" onClick={() => setEditing(false)}>
        Cancel
      </TextButton>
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
    <Card>
      <Card.Header
        title={
          <Box gap="SP2" verticalAlign="middle">
            <Badge size="small" skin={state === 'live' ? 'danger' : 'warning'} uppercase={false}>
              {state === 'live' ? 'Live' : 'Paused'}
            </Badge>
            <span>{state === 'live' ? 'Recording live' : 'Recording paused'}</span>
          </Box>
        }
        suffix={
          <Box gap="SP2" verticalAlign="middle">
            <Button priority="secondary" onClick={() => act(state === 'live' ? 'pause' : 'resume')} disabled={Boolean(busy)}>
              {state === 'live' ? 'Pause' : 'Resume'}
            </Button>
            <Button priority="secondary" skin="destructive" onClick={() => act('stop')} disabled={Boolean(busy)}>
              {busy === 'stop' ? 'Stopping…' : 'Stop'}
            </Button>
          </Box>
        }
      />
      {error ? (
        <Card.Content>
          <ErrorBox error={error} />
        </Card.Content>
      ) : null}
    </Card>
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

  const crumbs = [{ label: 'Transcriptions', to: '/transcriptions' }, { label: t ? titleOf(t) : 'Transcription' }];

  if (error)
    return (
      <Screen title="Transcription" crumbs={crumbs} back="/transcriptions">
        <ErrorBox error={error} />
      </Screen>
    );
  if (!t)
    return (
      <Screen title="Transcription" crumbs={crumbs} back="/transcriptions">
        <Spinner />
      </Screen>
    );

  const chip = statusOf(t);
  const archived = t.lifecycle === 'archived';
  const failed = t.job?.state === 'failed';
  const live = t.live && ['live', 'paused'].includes(t.state);
  const recorded = !t.live || (Boolean(t.state) && t.state !== 'idle');
  const playable = recorded && !failed && (t.job?.hasAudio ?? true) && !live;
  const video = Boolean(t.job?.hasVideo);
  const source = t.job?.source;
  const spoken = languageName(languages, t.settings?.spokenLanguage ?? t.spokenLanguage);
  const length = lengthOf(t) !== '—' ? lengthOf(t) : null;
  const where = source?.kind === 'url' ? source.site || host(source.url ?? source.name) : t.live && t.source?.url ? host(t.source.url) : sourceLine(t);
  const summary = [where, length, spoken].filter(Boolean).join(' · ');
  const translatable = [{ id: '', value: 'As spoken' }, ...languageOptions(languages, { auto: false, filter: (l) => l.translation })];
  const nothing = <Muted>Nothing recorded yet.</Muted>;

  const tabs = [
    { id: 'transcript', title: 'Transcript' },
    { id: 'summary', title: 'Summary' },
    { id: 'voices', title: 'Spoken translations' },
    { id: 'share', title: 'Share' },
    { id: 'widgets', title: 'Widgets' },
    { id: 'widget', title: 'Site and CMS' },
    { id: 'export', title: 'Export' },
    { id: 'settings', title: 'Settings' },
  ];
  const tabTitle = tabs.find((x) => x.id === tab)?.title ?? '';

  const actions = archived ? (
    <>
      <Button priority="secondary" skin="destructive" onClick={() => act('purge')} disabled={Boolean(busy)}>
        Delete permanently
      </Button>
      <Button onClick={() => act('restore')} disabled={Boolean(busy)}>
        Restore
      </Button>
    </>
  ) : (
    <>
      <Button priority="secondary" onClick={() => act('archive')} disabled={Boolean(busy) || Boolean(live)}>
        Archive
      </Button>
      {copyToCms && recorded && !running && (
        <Button onClick={sync} disabled={Boolean(busy)}>
          {busy === 'sync' ? 'Copying…' : cms?.published ? 'Sync to CMS' : 'Copy to CMS'}
        </Button>
      )}
    </>
  );

  const subtitle = (
    <Box gap="SP2" verticalAlign="middle" style={{ flexWrap: 'wrap' }}>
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
      <span>{summary}</span>
    </Box>
  );

  const facts = (
    <Section title="Details">
      <Stack gap="SP4">
        <Layout gap="16px">
          <Cell span={12}>
            <Fact label="Source">
              <Text size="small" ellipsis>
                {sourceLine(t)}
              </Text>
            </Fact>
          </Cell>
          {source?.format ? (
            <Cell span={6}>
              <Fact label="Format">{source.format.toUpperCase()}</Fact>
            </Cell>
          ) : null}
          {source?.bytes ? (
            <Cell span={6}>
              <Fact label="Size">{bytes(source.bytes)}</Fact>
            </Cell>
          ) : null}
          <Cell span={6}>
            <Fact label="Length">{lengthOf(t)}</Fact>
          </Cell>
          <Cell span={6}>
            <Fact label="Spoken language">{spoken || 'Detected'}</Fact>
          </Cell>
          {cms?.file ? (
            <Cell span={12}>
              <Fact label="Media Manager file">
                <Text size="small" ellipsis>
                  {cms.file.name}
                </Text>
              </Fact>
            </Cell>
          ) : null}
        </Layout>
        <Fact label="Tags">
          <Tags t={t} onChange={load} resync={resync} />
        </Fact>
        <Fact label="Details">
          <MetadataFact t={t} onChange={load} resync={resync} />
        </Fact>
      </Stack>
    </Section>
  );

  let main: React.ReactNode = null;
  if (tab === 'transcript')
    main = (
      <Section
        title={correcting ? 'Correct the transcript' : 'Transcript'}
        suffix={
          recorded ? (
            <Box gap="SP2" verticalAlign="middle">
              {!correcting && (
                <Box width="200px">
                  <Dropdown size="small" options={translatable} selectedId={lang} onSelect={(o) => setLang(String(o.id))} popoverProps={{ appendTo: 'window' }} />
                </Box>
              )}
              {!running && !archived && (
                <Button priority={correcting ? 'primary' : 'secondary'} onClick={() => (setCorrecting(!correcting), setLang(''))}>
                  {correcting ? 'Done correcting' : 'Correct the transcript'}
                </Button>
              )}
            </Box>
          ) : undefined
        }
      >
        {recorded ? (
          <Stack gap="SP3">
            {lang && !correcting && <Muted>Reading it in another language is billed to your VocalStack workspace the first time.</Muted>}
            {correcting ? (
              <Corrections transcriptionId={t.id} playable={playable} video={video} resync={resync} />
            ) : (
              <TranscriptView key={`${t.id}:${t.job?.state}:${t.state}`} transcriptionId={t.id} lang={lang || undefined} playable={playable} video={video} resync={resync} />
            )}
          </Stack>
        ) : (
          nothing
        )}
      </Section>
    );
  else if (tab === 'summary') main = recorded ? <Summary id={t.id} resync={resync} /> : <Section title={tabTitle}>{nothing}</Section>;
  else if (tab === 'voices')
    main =
      recorded && !running ? (
        <Voices id={t.id} />
      ) : (
        <Section title={tabTitle}>
          <Muted>Spoken translations can be rendered once the transcription has finished.</Muted>
        </Section>
      );
  else if (tab === 'share') main = <ShareLinks parent="transcriptions" id={t.id} />;
  else if (tab === 'widgets') main = recorded ? <TxWidgets id={t.id} /> : <Section title={tabTitle}>{nothing}</Section>;
  else if (tab === 'widget') main = <Widget t={t} cms={cms} onSync={sync} onUnpublish={unpublish} copyToCms={copyToCms} busy={Boolean(busy)} />;
  else if (tab === 'export') main = recorded ? <Export t={t} running={running} /> : <Section title={tabTitle}>{nothing}</Section>;
  else if (tab === 'settings') main = <TxSettings t={t} onSaved={setT} />;

  return (
    <Screen
      title={<Title value={titleOf(t)} onSave={rename} />}
      subtitle={subtitle}
      crumbs={crumbs}
      back="/transcriptions"
      actions={actions}
      tabs={<Tabs items={tabs} activeId={tab} onClick={(i) => setTab(String(i.id))} size="small" showDivider={false} />}
    >
      <ErrorBox error={notice} onClose={() => setNotice('')} />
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
        <Card>
          <Card.Content>
            <Box direction="vertical" gap="SP2">
              <Text size="small">{chip.label}</Text>
              <LinearProgressBar value={chip.pct} />
            </Box>
          </Card.Content>
        </Card>
      )}
      {live && <LiveControls id={t.id} state={t.state} onChange={load} />}
      <Layout>
        <Cell span={8}>{main}</Cell>
        <Cell span={4}>{facts}</Cell>
      </Layout>
    </Screen>
  );
}
