import { useCallback, useEffect, useRef, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { Badge, Box, Button, Card, Dropdown, LinearProgressBar, Search, Table, TableToolbar, Text, TextButton } from '@wix/design-system';
import { Add } from '@wix/wix-ui-icons-common/lazy';
import { api, confirm, errorMessage, toast } from '../lib/client';
import { bytes, clock, when } from '../lib/format';
import { useNav } from '../nav';
import { ErrorBox, Hint, Muted, Screen, Spinner } from '../ui';

type Job = { fileId: string; transcriptionId?: string; state: string; pct?: number; error?: string; published?: boolean };
type MediaFile = {
  id: string;
  name: string;
  mediaType: 'audio' | 'video';
  url: string;
  bytes: number | null;
  durationS: number | null;
  updatedAt: string | null;
  job: Job | null;
  published: boolean;
};

const PENDING = ['starting', 'queued', 'fetching', 'cropping', 'transcribing'];
const POLL_MS = 5000;

const TYPES = [
  { id: 'all', value: 'Audio and video' },
  { id: 'audio', value: 'Audio' },
  { id: 'video', value: 'Video' },
];

function JobCell({ f }: { f: MediaFile }) {
  const j = f.job;
  if (!j) return <Muted>Not transcribed</Muted>;
  if (j.state === 'done')
    return (
      <Box gap="SP1" verticalAlign="middle">
        <Badge size="small" skin="success" uppercase={false}>
          Transcribed
        </Badge>
        {f.published && (
          <Badge size="small" skin="neutral" uppercase={false}>
            In CMS
          </Badge>
        )}
      </Box>
    );
  if (j.state === 'failed')
    return (
      <Hint content={j.error || 'The transcription failed.'}>
        <Badge size="small" skin="danger" uppercase={false}>
          Failed
        </Badge>
      </Hint>
    );
  if (j.state === 'stopped')
    return (
      <Badge size="small" skin="neutral" uppercase={false}>
        Stopped
      </Badge>
    );
  if (j.state === 'transcribing')
    return (
      <Box direction="vertical" width="140px" gap="SP1">
        <Text size="tiny">Transcribing {Math.round(j.pct ?? 0)}%</Text>
        <LinearProgressBar value={Math.round(j.pct ?? 0)} />
      </Box>
    );
  return (
    <Badge size="small" skin="standard" uppercase={false}>
      {j.state === 'fetching' ? 'Fetching' : j.state === 'starting' ? 'Starting' : 'Queued'}
    </Badge>
  );
}

export default function Media() {
  const { go } = useNav();
  const [files, setFiles] = useState<MediaFile[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('all');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const filesRef = useRef<MediaFile[] | null>(null);
  filesRef.current = files;

  const load = useCallback(
    async (next: string | null = null) => {
      setError('');
      try {
        const r = await api<{ files: MediaFile[]; nextCursor: string | null }>('owner/media/list', { query: { cursor: next, search: search.trim(), type: type === 'all' ? '' : type } });
        setFiles((prev) => (next ? [...(prev ?? []), ...r.files] : r.files));
        setCursor(r.nextCursor);
      } catch (e) {
        setError(errorMessage(e));
        setFiles((f) => f ?? []);
      }
    },
    [search, type]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      setFiles(null);
      void load();
    }, 300);
    return () => clearTimeout(t);
  }, [load]);

  const merge = (jobs: Job[]) =>
    setFiles((list) =>
      (list ?? []).map((f) => {
        const j = jobs.find((x) => x.fileId === f.id);
        return j ? { ...f, job: j, published: Boolean(j.published) } : f;
      })
    );

  const pending = (files ?? []).some((f) => f.job && PENDING.includes(f.job.state));
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(async () => {
      const ids = (filesRef.current ?? []).filter((f) => f.job && PENDING.includes(f.job.state)).map((f) => f.id);
      if (!ids.length) return;
      try {
        const r = await api<{ jobs: Job[] }>('owner/media/refresh', { body: { fileIds: ids } });
        merge(r.jobs);
        if (r.jobs.some((j) => j.state === 'done')) toast('A transcription finished.');
      } catch {
        return;
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [pending]);

  const transcribe = async (f: MediaFile) => {
    if (f.job?.state === 'done') {
      const ok = await confirm('Transcribe again?', `${f.name} already has a transcript. A new transcription is billed again.`, 'Transcribe again', false);
      if (!ok) return;
    }
    setBusy(f.id);
    setError('');
    try {
      const r = await api<{ job: Job }>('owner/media/transcribe', { body: { fileId: f.id } });
      merge([r.job]);
    } catch (e) {
      setError(`${f.name}: ${errorMessage(e)}`);
    } finally {
      setBusy('');
    }
  };

  const stop = async (f: MediaFile) => {
    setBusy(f.id);
    try {
      const r = await api<{ job: Job }>('owner/media/stop', { body: { fileId: f.id } });
      merge([r.job]);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const pick = async () => {
    try {
      const r = await dashboard.openMediaManager({ multiSelect: true });
      const chosen = (r?.items ?? []).filter((i) => i.mediaType === 'AUDIO' || i.mediaType === 'VIDEO');
      if (!r?.items?.length) return;
      if (!chosen.length) {
        setError('Pick audio or video files to transcribe.');
        return;
      }
      setBusy('pick');
      for (const item of chosen) {
        if (!item._id) continue;
        await api('owner/media/transcribe', { body: { fileId: item._id } }).catch((e) => setError(`${item.displayName ?? 'A file'}: ${errorMessage(e)}`));
      }
      toast(chosen.length === 1 ? 'Transcription started.' : `${chosen.length} transcriptions started.`);
      setFiles(null);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const columns = [
    {
      title: 'File',
      render: (f: MediaFile) => (
        <Box direction="vertical" gap="SP1" minWidth={0}>
          <Text weight="normal" ellipsis>
            {f.name}
          </Text>
          <Muted>{[f.mediaType === 'video' ? 'Video' : 'Audio', f.durationS ? clock(f.durationS) : null, f.bytes ? bytes(f.bytes) : null].filter(Boolean).join(' · ')}</Muted>
        </Box>
      ),
    },
    { title: 'Updated', width: '160px', render: (f: MediaFile) => <Muted>{when(f.updatedAt)}</Muted> },
    { title: 'Transcript', width: '200px', render: (f: MediaFile) => <JobCell f={f} /> },
    {
      title: '',
      width: '230px',
      align: 'end' as const,
      render: (f: MediaFile) => {
        const j = f.job;
        const running = Boolean(j && PENDING.includes(j.state));
        return (
          <Box gap="SP2" align="right" verticalAlign="middle">
            {j?.transcriptionId && (j.state === 'done' || running) && (
              <Button size="small" priority="secondary" onClick={() => go(`/transcriptions/${j.transcriptionId}`)}>
                Open
              </Button>
            )}
            {running ? (
              <Button size="small" priority="secondary" skin="destructive" disabled={busy === f.id} onClick={() => stop(f)}>
                Stop
              </Button>
            ) : (
              <Button size="small" priority={j?.state === 'done' ? 'secondary' : 'primary'} disabled={Boolean(busy)} onClick={() => transcribe(f)}>
                {busy === f.id ? 'Starting…' : j?.state === 'done' ? 'Transcribe again' : j ? 'Try again' : 'Transcribe'}
              </Button>
            )}
          </Box>
        );
      },
    },
  ];

  return (
    <Screen
      actions={
        <Button prefixIcon={<Add />} onClick={pick} disabled={Boolean(busy)}>
          {busy === 'pick' ? 'Starting…' : 'Choose files to transcribe'}
        </Button>
      }
    >
      <ErrorBox error={error} onClose={() => setError('')} />
      <Card hideOverflow>
        <Table data={files ?? []} columns={columns} rowVerticalPadding="medium">
          <TableToolbar>
            <TableToolbar.ItemGroup position="start">
              <TableToolbar.Item>
                <Box width="170px">
                  <Dropdown size="small" border="round" options={TYPES} selectedId={type} onSelect={(o) => setType(String(o.id))} popoverProps={{ appendTo: 'window' }} />
                </Box>
              </TableToolbar.Item>
              <TableToolbar.Item>
                <TableToolbar.Label>New transcriptions use the spoken language and speaker labels set in Settings.</TableToolbar.Label>
              </TableToolbar.Item>
            </TableToolbar.ItemGroup>
            <TableToolbar.ItemGroup position="end">
              <TableToolbar.Item>
                <Box width="260px">
                  <Search size="small" value={search} onChange={(e) => setSearch(e.target.value)} onClear={() => setSearch('')} placeholder="Search the Media Manager" />
                </Box>
              </TableToolbar.Item>
            </TableToolbar.ItemGroup>
          </TableToolbar>
          {files === null ? (
            <Spinner />
          ) : files.length === 0 ? (
            <Table.EmptyState title={search ? 'No audio or video matches your search' : 'No audio or video in the Media Manager yet'} subtitle={search ? 'Try another search.' : 'Upload audio or video to the Media Manager, then transcribe it here.'}>
              {search ? (
                <TextButton onClick={() => setSearch('')}>Clear search</TextButton>
              ) : (
                <TextButton prefixIcon={<Add />} onClick={pick} disabled={Boolean(busy)}>
                  Choose files to transcribe
                </TextButton>
              )}
            </Table.EmptyState>
          ) : (
            <Table.Content />
          )}
        </Table>
        {cursor && (
          <>
            <Card.Divider />
            <Box align="center" padding="SP3">
              <TextButton onClick={() => load(cursor)}>Load more</TextButton>
            </Box>
          </>
        )}
      </Card>
    </Screen>
  );
}
