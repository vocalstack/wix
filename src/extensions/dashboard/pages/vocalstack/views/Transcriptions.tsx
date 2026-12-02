import { useCallback, useEffect, useState } from 'react';
import { Badge, Box, Button, Card, Dropdown, Search, Table, Text, TextButton } from '@wix/design-system';
import { errorMessage, languageName, useLanguages, useTags, vs } from '../lib/client';
import { isRecording, lengthOf, RUNNING, sourceLine, statusOf, titleOf, when, type Tx } from '../lib/format';
import { useNav } from '../nav';
import { ErrorBox, Muted, Spinner, Stack, StatusBadge } from '../ui';

const LIFECYCLE = [
  { id: 'active', value: 'Active' },
  { id: 'archived', value: 'Archived' },
];

const KINDS = [
  { id: '', value: 'All kinds' },
  { id: 'file', value: 'Files' },
  { id: 'link', value: 'Links' },
  { id: 'live', value: 'Live' },
];

export default function Transcriptions() {
  const { go } = useNav();
  const languages = useLanguages();
  const tags = useTags();
  const [items, setItems] = useState<Tx[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [lifecycle, setLifecycle] = useState('active');
  const [kind, setKind] = useState('');
  const [tag, setTag] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(
    async (next: string | null = null) => {
      setError('');
      try {
        const r = await vs<{ transcriptions: Tx[]; nextCursor?: string | null }>('transcriptions', { query: { limit: 25, cursor: next, q: q.trim(), lifecycle, kind, tag } });
        setItems((prev) => (next ? [...(prev ?? []), ...(r.transcriptions ?? [])] : r.transcriptions ?? []));
        setCursor(r.nextCursor ?? null);
      } catch (e) {
        setError(errorMessage(e));
        setItems((x) => x ?? []);
      }
    },
    [q, lifecycle, kind, tag],
  );

  useEffect(() => {
    const t = setTimeout(() => {
      setItems(null);
      void load();
    }, 300);
    return () => clearTimeout(t);
  }, [load]);

  const running = (items ?? []).some((t) => RUNNING.includes(t.job?.state ?? '') || isRecording(t));
  useEffect(() => {
    if (!running || cursor) return;
    const timer = setInterval(() => void load(), 8000);
    return () => clearInterval(timer);
  }, [running, cursor, load]);

  const columns = [
    {
      title: 'Transcription',
      render: (t: Tx) => (
        <Box direction="vertical">
          <Box gap="SP2" verticalAlign="middle">
            <Text ellipsis>{titleOf(t)}</Text>
            <StatusBadge chip={statusOf(t)} />
          </Box>
          <Muted>{sourceLine(t)}</Muted>
        </Box>
      ),
    },
    {
      title: 'Tags',
      width: '180px',
      render: (t: Tx) => (
        <Box gap="SP1" style={{ flexWrap: 'wrap' }}>
          {(t.tags ?? []).map((x) => (
            <Badge key={x.id} size="tiny" skin="neutral" uppercase={false}>
              {x.name}
            </Badge>
          ))}
        </Box>
      ),
    },
    { title: 'Length', width: '90px', render: (t: Tx) => <Text size="small">{lengthOf(t)}</Text> },
    { title: 'Language', width: '140px', render: (t: Tx) => <Muted>{languageName(languages, t.settings?.spokenLanguage ?? t.spokenLanguage) || 'Detected'}</Muted> },
    { title: 'Date', width: '150px', render: (t: Tx) => <Muted>{when(t.live ? t.startedAt ?? t.createdAt : t.job?.createdAt ?? t.createdAt)}</Muted> },
  ];

  return (
    <Stack>
      <Box gap="SP3" verticalAlign="middle" style={{ flexWrap: 'wrap' }}>
        <Box width="300px">
          <Search value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ('')} placeholder="Search by name, link or details" />
        </Box>
        <Box width="140px">
          <Dropdown options={LIFECYCLE} selectedId={lifecycle} onSelect={(o) => setLifecycle(String(o.id))} />
        </Box>
        <Box width="140px">
          <Dropdown options={KINDS} selectedId={kind} onSelect={(o) => setKind(String(o.id))} />
        </Box>
        <Box width="160px">
          <Dropdown options={[{ id: '', value: 'All tags' }, ...tags.map((t) => ({ id: t.id, value: t.name }))]} selectedId={tag} onSelect={(o) => setTag(String(o.id))} />
        </Box>
        <Box marginLeft="auto">
          <Button onClick={() => go('/transcriptions/new')}>New transcription</Button>
        </Box>
      </Box>
      <ErrorBox error={error} onClose={() => setError('')} />
      {items === null ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Card>
          <Card.Content>
            <Stack gap="SP2">
              <Text>{q || kind || tag ? 'Nothing matches.' : lifecycle === 'archived' ? 'No archived transcriptions.' : 'No transcriptions yet.'}</Text>
              <Muted>Transcribe a file on the Media tab, or start one from a link or live audio with New transcription.</Muted>
            </Stack>
          </Card.Content>
        </Card>
      ) : (
        <Card hideOverflow>
          <Table data={items} columns={columns} onRowClick={(t: Tx) => go(`/transcriptions/${t.id}`)} rowVerticalPadding="medium">
            <Table.Content />
          </Table>
        </Card>
      )}
      {cursor && (
        <Box align="center">
          <TextButton onClick={() => load(cursor)}>Load more</TextButton>
        </Box>
      )}
    </Stack>
  );
}
