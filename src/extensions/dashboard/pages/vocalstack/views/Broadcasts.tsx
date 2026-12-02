import { useCallback, useEffect, useState } from 'react';
import { Badge, Box, Button, Card, Cell, Dropdown, FormField, Input, Layout, RadioGroup, Table, TableToolbar, Text, TextButton } from '@wix/design-system';
import { Add } from '@wix/wix-ui-icons-common/lazy';
import { errorMessage, languageName, languageOptions, SPEAKER_OPTIONS, useLanguages, vs, type SiteSettings } from '../lib/client';
import { bareUrl, slugify, when } from '../lib/format';
import { useNav } from '../nav';
import { Actions, ErrorBox, Muted, Screen, Section, Spinner, Stack } from '../ui';

export type Broadcast = {
  id: string;
  name: string;
  code: string;
  access: 'public' | 'private';
  shareUrl: string;
  lifecycle: string;
  createdAt: string;
  lastRecordedAt?: string | null;
  listenersNow?: number | null;
  transcriptionCount: number;
  settings?: { spokenLanguage?: string | null; speakerLabels?: 'auto' | 'on' | 'off' };
  currentTranscription?: { transcriptionId: string; state: string } | null;
  audioSources?: { id: string; name: string; url: string }[];
};

export const CODE_MIN = 6;

export function liveOf(b: Broadcast): { transcriptionId: string; state: string } | null {
  const c = b.currentTranscription;
  return c && ['live', 'paused', 'pending'].includes(c.state) ? c : null;
}

export type BroadcastValues = { name: string; code: string; codeTouched?: boolean; language: string; speakers: string; access: 'public' | 'private'; password: string };

export function BroadcastFields({ values, onChange, creating = false, suggestions = [] }: { values: BroadcastValues; onChange: (v: BroadcastValues) => void; creating?: boolean; suggestions?: string[] }) {
  const languages = useLanguages();
  const codeError = values.code && values.code.length < CODE_MIN ? 'At least 6 characters.' : '';
  return (
    <Stack gap="SP4">
      <FormField label="Name">
        <Input value={values.name} maxLength={120} onChange={(e) => onChange({ ...values, name: e.target.value, ...(creating && !values.codeTouched ? { code: slugify(e.target.value) } : {}) })} />
      </FormField>
      <FormField label="Link" status={codeError ? 'error' : undefined} statusMessage={codeError || `live.vocalstack.com/${values.code || '…'}${creating ? '' : ' · Old links keep working after a change.'}`}>
        <Input value={values.code} onChange={(e) => onChange({ ...values, code: slugify(e.target.value), codeTouched: true })} />
      </FormField>
      {suggestions.length > 0 && (
        <Box gap="SP2" verticalAlign="middle">
          <Muted>That link is taken. Try:</Muted>
          {suggestions.slice(0, 4).map((s) => (
            <TextButton key={s} size="small" onClick={() => onChange({ ...values, code: s, codeTouched: true })}>
              {s}
            </TextButton>
          ))}
        </Box>
      )}
      <Layout gap="16px">
        <Cell span={6}>
          <FormField label="Spoken language">
            <Dropdown options={languageOptions(languages)} selectedId={values.language} onSelect={(o) => onChange({ ...values, language: String(o.id) })} />
          </FormField>
        </Cell>
        <Cell span={6}>
          <FormField label="Speaker labels">
            <Dropdown options={SPEAKER_OPTIONS} selectedId={values.speakers} onSelect={(o) => onChange({ ...values, speakers: String(o.id) })} />
          </FormField>
        </Cell>
      </Layout>
      <FormField label="Who can follow it">
        <RadioGroup value={values.access} onChange={(v) => onChange({ ...values, access: v as 'public' | 'private' })}>
          <RadioGroup.Radio value="public">Anyone with the link</RadioGroup.Radio>
          <RadioGroup.Radio value="private">Only people with the password</RadioGroup.Radio>
        </RadioGroup>
      </FormField>
      {values.access === 'private' && (
        <FormField label="Password" statusMessage={creating ? 'At least four characters. Listeners type it once.' : 'Leave empty to keep the current password. A new one signs every listener out.'}>
          <Input type="password" autocomplete="new-password" value={values.password} onChange={(e) => onChange({ ...values, password: e.target.value })} />
        </FormField>
      )}
      {values.access === 'private' && <Muted>The VocalStack Player on your site can only show public broadcasts.</Muted>}
    </Stack>
  );
}

export function broadcastBody(v: BroadcastValues, creating = false): Record<string, unknown> {
  const body: Record<string, unknown> = {
    name: v.name.trim().slice(0, 120),
    code: v.code,
    access: v.access,
    settings: { spokenLanguage: v.language || null, speakerLabels: v.speakers },
  };
  if (v.access === 'private' && v.password) body.password = v.password;
  if (creating && !v.code) delete body.code;
  return body;
}

export function NewBroadcast({ defaults }: { defaults: SiteSettings }) {
  const { go } = useNav();
  const [values, setValues] = useState<BroadcastValues>({ name: '', code: '', language: defaults.language, speakers: defaults.speakers, access: 'public', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const invalid = !values.name.trim() || (values.code && values.code.length < CODE_MIN) || (values.access === 'private' && values.password.length < 4);
  const create = async () => {
    setBusy(true);
    setError('');
    setSuggestions([]);
    try {
      const b = await vs<Broadcast>('broadcasts', { method: 'POST', idempotent: true, body: broadcastBody(values, true) });
      go(`/broadcasts/${b.id}`, true);
    } catch (e) {
      setSuggestions(((e as { details?: { suggestions?: string[] } }).details?.suggestions ?? []) as string[]);
      setError(errorMessage(e));
      setBusy(false);
    }
  };
  const actions = (
    <>
      <Button priority="secondary" onClick={() => go('/broadcasts')}>
        Cancel
      </Button>
      <Button onClick={create} disabled={Boolean(invalid) || busy}>
        {busy ? 'Creating…' : 'Create broadcast'}
      </Button>
    </>
  );
  return (
    <Screen title="New broadcast" crumbs={[{ label: 'Broadcasts', to: '/broadcasts' }, { label: 'New broadcast' }]} back="/broadcasts" actions={actions}>
      <Layout>
        <Cell span={8}>
          <Section title="Broadcast details" subtitle="A broadcast is one public link. Listeners open it, or the VocalStack Player on your site, to read and hear the transcript live in their language.">
            <Stack gap="SP4">
              <BroadcastFields values={values} onChange={setValues} creating suggestions={suggestions} />
              <ErrorBox error={error} onClose={() => setError('')} />
              <Actions>
                <TextButton skin="dark" onClick={() => go('/broadcasts')}>
                  Cancel
                </TextButton>
                <Button onClick={create} disabled={Boolean(invalid) || busy}>
                  {busy ? 'Creating…' : 'Create broadcast'}
                </Button>
              </Actions>
            </Stack>
          </Section>
        </Cell>
      </Layout>
    </Screen>
  );
}

export default function Broadcasts() {
  const { go } = useNav();
  const languages = useLanguages();
  const [items, setItems] = useState<Broadcast[] | null>(null);
  const [lifecycle, setLifecycle] = useState('active');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      const r = await vs<{ broadcasts: Broadcast[] }>('broadcasts', { query: { lifecycle } });
      setItems(r.broadcasts ?? []);
    } catch (e) {
      setError(errorMessage(e));
      setItems([]);
    }
  }, [lifecycle]);
  useEffect(() => {
    setItems(null);
    void load();
  }, [load]);
  const anyLive = (items ?? []).some((b) => liveOf(b));
  useEffect(() => {
    if (!anyLive) return;
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [anyLive, load]);

  const columns = [
    {
      title: 'Broadcast',
      render: (b: Broadcast) => {
        const live = liveOf(b);
        return (
          <Box direction="vertical" gap="SP1" minWidth={0}>
            <Box gap="SP2" verticalAlign="middle">
              <Text ellipsis>{b.name}</Text>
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
            </Box>
            <Muted>{bareUrl(b.shareUrl)}</Muted>
          </Box>
        );
      },
    },
    { title: 'Language', width: '160px', render: (b: Broadcast) => <Muted>{languageName(languages, b.settings?.spokenLanguage) || 'Detected'}</Muted> },
    { title: 'Listening now', width: '120px', render: (b: Broadcast) => <Muted>{liveOf(b) ? String(b.listenersNow ?? 0) : '—'}</Muted> },
    { title: 'Last recorded', width: '160px', render: (b: Broadcast) => <Muted>{b.lastRecordedAt ? when(b.lastRecordedAt) : 'Never'}</Muted> },
  ];

  return (
    <Screen
      actions={
        <Button prefixIcon={<Add />} onClick={() => go('/broadcasts/new')}>
          New broadcast
        </Button>
      }
    >
      <ErrorBox error={error} onClose={() => setError('')} />
      <Card hideOverflow>
        <Table data={items ?? []} columns={columns} onRowClick={(b: Broadcast) => go(`/broadcasts/${b.id}`)} rowVerticalPadding="medium">
          <TableToolbar>
            <TableToolbar.ItemGroup position="start">
              <TableToolbar.Item>
                <Box width="130px">
                  <Dropdown
                    size="small"
                    border="round"
                    options={[
                      { id: 'active', value: 'Active' },
                      { id: 'archived', value: 'Archived' },
                    ]}
                    selectedId={lifecycle}
                    onSelect={(o) => setLifecycle(String(o.id))}
                    popoverProps={{ appendTo: 'window' }}
                  />
                </Box>
              </TableToolbar.Item>
            </TableToolbar.ItemGroup>
          </TableToolbar>
          {items === null ? (
            <Spinner />
          ) : items.length === 0 ? (
            <Table.EmptyState
              title={lifecycle === 'archived' ? 'No archived broadcasts' : 'No broadcasts yet'}
              subtitle="A broadcast lets listeners follow a live transcript, translated into their language, on its own page or in the VocalStack Player on your site."
            >
              {lifecycle === 'active' ? (
                <TextButton prefixIcon={<Add />} onClick={() => go('/broadcasts/new')}>
                  New broadcast
                </TextButton>
              ) : null}
            </Table.EmptyState>
          ) : (
            <Table.Content />
          )}
        </Table>
      </Card>
    </Screen>
  );
}
