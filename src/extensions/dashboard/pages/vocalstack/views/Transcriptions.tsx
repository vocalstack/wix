import { useCallback, useEffect, useState } from 'react';
import { Badge, Box, Button, Card, Dropdown, Input, Search, Table, TableToolbar, Text, TextButton } from '@wix/design-system';
import { Add } from '@wix/wix-ui-icons-common/lazy';
import { errorMessage, languageName, useLanguages, useTags, vs } from '../lib/client';
import { isRecording, lengthOf, RUNNING, sourceLine, statusOf, titleOf, when, type Tx } from '../lib/format';
import { useNav } from '../nav';
import { ErrorBox, Muted, Screen, Spinner, StatusBadge } from '../ui';
import { useFields } from './detail/MetadataInputs';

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
  const { fields } = useFields();
  const [metaKey, setMetaKey] = useState('');
  const [metaValue, setMetaValue] = useState('');
  const metaField = (fields ?? []).find((f) => f.key === metaKey) ?? null;
  const metaQuery = metaKey && metaValue.trim() ? { [`metadata[${metaKey}]`]: metaValue.trim() } : {};
  const [error, setError] = useState('');

  const load = useCallback(
    async (next: string | null = null) => {
      setError('');
      try {
        const r = await vs<{ transcriptions: Tx[]; nextCursor?: string | null }>('transcriptions', { query: { limit: 25, cursor: next, q: q.trim(), lifecycle, kind, tag, ...metaQuery } });
        setItems((prev) => (next ? [...(prev ?? []), ...(r.transcriptions ?? [])] : r.transcriptions ?? []));
        setCursor(r.nextCursor ?? null);
      } catch (e) {
        setError(errorMessage(e));
        setItems((x) => x ?? []);
      }
    },
    [q, lifecycle, kind, tag, metaKey, metaValue]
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
        <Box direction="vertical" gap="SP1" minWidth={0}>
          <Box gap="SP2" verticalAlign="middle" minWidth={0}>
            <Text weight="normal" ellipsis>
              {titleOf(t)}
            </Text>
            <StatusBadge chip={statusOf(t)} />
          </Box>
          <Text size="small" secondary ellipsis>
            {sourceLine(t)}
          </Text>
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

  const filtered = Boolean(q || kind || tag || (metaKey && metaValue.trim()));
  const toolbar = (
    <TableToolbar>
      <TableToolbar.ItemGroup position="start">
        <TableToolbar.Item>
          <Box width="130px">
            <Dropdown size="small" border="round" options={LIFECYCLE} selectedId={lifecycle} onSelect={(o) => setLifecycle(String(o.id))} popoverProps={{ appendTo: 'window' }} />
          </Box>
        </TableToolbar.Item>
        <TableToolbar.Item>
          <Box width="130px">
            <Dropdown size="small" border="round" options={KINDS} selectedId={kind} onSelect={(o) => setKind(String(o.id))} popoverProps={{ appendTo: 'window' }} />
          </Box>
        </TableToolbar.Item>
        <TableToolbar.Item>
          <Box width="150px">
            <Dropdown size="small" border="round" options={[{ id: '', value: 'All tags' }, ...tags.map((t) => ({ id: t.id, value: t.name }))]} selectedId={tag} onSelect={(o) => setTag(String(o.id))} popoverProps={{ appendTo: 'window' }} />
          </Box>
        </TableToolbar.Item>
        {(fields?.length ?? 0) > 0 && (
          <TableToolbar.Item>
            <Box width="150px">
              <Dropdown
                size="small"
                border="round"
                options={[{ id: '', value: 'Any metadata' }, ...(fields ?? []).map((f) => ({ id: f.key, value: f.label }))]}
                selectedId={metaKey}
                onSelect={(o) => {
                  setMetaKey(String(o.id));
                  setMetaValue('');
                }}
                popoverProps={{ appendTo: 'window' }}
              />
            </Box>
          </TableToolbar.Item>
        )}
        {metaField && (
          <TableToolbar.Item>
            <Box width="160px">
              {metaField.type === 'choice' || metaField.type === 'multi_choice' ? (
                <Dropdown size="small" border="round" placeholder="Choice" options={(metaField.options ?? []).map((o) => ({ id: o, value: o }))} selectedId={metaValue} onSelect={(o) => setMetaValue(String(o.id))} popoverProps={{ appendTo: 'window' }} />
              ) : metaField.type === 'boolean' ? (
                <Dropdown size="small" border="round" placeholder="Yes or no" options={[{ id: 'true', value: 'Yes' }, { id: 'false', value: 'No' }]} selectedId={metaValue} onSelect={(o) => setMetaValue(String(o.id))} popoverProps={{ appendTo: 'window' }} />
              ) : (
                <Input size="small" border="round" value={metaValue} onChange={(e) => setMetaValue(e.target.value)} placeholder={metaField.type === 'date' || metaField.type === 'datetime' ? 'Such as 2026-03' : 'Equals'} clearButton onClear={() => setMetaValue('')} />
              )}
            </Box>
          </TableToolbar.Item>
        )}
      </TableToolbar.ItemGroup>
      <TableToolbar.ItemGroup position="end">
        <TableToolbar.Item>
          <Box width="260px">
            <Search size="small" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ('')} placeholder="Search names, links and metadata" />
          </Box>
        </TableToolbar.Item>
      </TableToolbar.ItemGroup>
    </TableToolbar>
  );

  return (
    <Screen
      actions={
        <Button prefixIcon={<Add />} onClick={() => go('/transcriptions/new')}>
          New transcription
        </Button>
      }
    >
      <ErrorBox error={error} onClose={() => setError('')} />
      <Card hideOverflow>
        <Table data={items ?? []} columns={columns} onRowClick={(t: Tx) => go(`/transcriptions/${t.id}`)} rowVerticalPadding="medium">
          {toolbar}
          {items === null ? (
            <Spinner />
          ) : items.length === 0 ? (
            <Table.EmptyState
              title={filtered ? 'Nothing matches' : lifecycle === 'archived' ? 'No archived transcriptions' : 'No transcriptions yet'}
              subtitle={filtered ? 'Try another search or filter.' : 'Transcribe a file on the Media tab, or start one from a link or live audio with New transcription.'}
            >
              {filtered ? (
                <TextButton
                  onClick={() => {
                    setQ('');
                    setKind('');
                    setTag('');
                    setMetaKey('');
                    setMetaValue('');
                  }}
                >
                  Clear filters
                </TextButton>
              ) : lifecycle === 'active' ? (
                <TextButton prefixIcon={<Add />} onClick={() => go('/transcriptions/new')}>
                  New transcription
                </TextButton>
              ) : null}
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
