import { useEffect, useMemo, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { Avatar, Box, Button, Card, Cell, Checkbox, Dropdown, FormField, Heading, Layout, NumberInput, Text, TextButton, ToggleSwitch } from '@wix/design-system';
import { api, confirm, errorMessage, languageOptions, SPEAKER_OPTIONS, toast, useLanguages, useTags, type SiteSettings, type Status, type Who } from '../lib/client';
import { startConnect } from '../lib/connect';
import { useNav } from '../nav';
import { Actions, ErrorBox, Muted, Note, Screen, Section, Stack } from '../ui';

const WHO: { id: Who; value: string }[] = [
  { id: 'nobody', value: 'Nobody' },
  { id: 'members', value: 'Signed-in site members' },
  { id: 'anyone', value: 'Any visitor' },
];

function money(n: number | null | undefined): string {
  if (typeof n !== 'number') return '—';
  return n.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
}

function minutes(s: number | undefined): string {
  const m = Math.round((s ?? 0) / 60);
  return `${m} min`;
}

export default function Settings({ status, onChange }: { status: Status; onChange: () => void }) {
  const { pageId } = useNav();
  const languages = useLanguages();
  const tags = useTags();
  const [values, setValues] = useState<SiteSettings>(status.settings);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const dirty = useMemo(() => JSON.stringify(values) !== JSON.stringify(status.settings), [values, status.settings]);

  useEffect(() => setValues(status.settings), [status.settings]);

  useEffect(() => {
    const { remove } = dashboard.onBeforeUnload((e) => {
      if (dirty) e.preventDefault();
    });
    return remove;
  }, [dirty]);

  const set = <K extends keyof SiteSettings>(k: K, v: SiteSettings[K]) => setValues((x) => ({ ...x, [k]: v }));
  const setLimit = <K extends 'record' | 'upload'>(k: K, patch: Partial<SiteSettings['limits'][K]>) => setValues((x) => ({ ...x, limits: { ...x.limits, [k]: { ...x.limits[k], ...patch } } }));

  const save = async () => {
    setBusy('save');
    setError('');
    try {
      await api('settings', { method: 'PUT', body: values });
      toast('Settings saved.');
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const change = async () => {
    setBusy('change');
    setError('');
    try {
      await startConnect(pageId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const disconnect = async () => {
    const ok = await confirm('Disconnect VocalStack?', 'The site stops transcribing and the widgets stop working until you connect again. Your transcriptions stay in VocalStack.', 'Disconnect');
    if (!ok) return;
    setBusy('disconnect');
    try {
      await api('key', { method: 'DELETE' });
      toast('VocalStack is disconnected.');
      onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const ws = status.workspace;
  const wsName = ws ? ws.name || (ws.personal ? 'Personal workspace' : 'Workspace') : 'Unknown workspace';
  const togglePublic = (name: string, on: boolean) => setValues((x) => ({ ...x, limits: { ...x.limits, publicTags: on ? [...x.limits.publicTags, name] : x.limits.publicTags.filter((t) => t !== name) } }));

  const saveButtons = (
    <>
      {dirty && (
        <Button priority="secondary" onClick={() => setValues(status.settings)} disabled={Boolean(busy)}>
          Discard changes
        </Button>
      )}
      <Button onClick={save} disabled={!dirty || Boolean(busy)}>
        {busy === 'save' ? 'Saving…' : 'Save settings'}
      </Button>
    </>
  );

  const toggle = (checked: boolean, onChange: (v: boolean) => void, title: string, text: string) => (
    <Box gap="SP3" verticalAlign="top">
      <Box paddingTop="SP1">
        <ToggleSwitch checked={checked} onChange={(e) => onChange(e.target.checked)} />
      </Box>
      <Box direction="vertical" gap="SP1">
        <Text weight="normal">{title}</Text>
        <Muted>{text}</Muted>
      </Box>
    </Box>
  );

  const limits = (k: 'record' | 'upload') => {
    const l = values.limits[k];
    const used = k === 'record' ? status.usageToday?.recordSeconds : status.usageToday?.uploadSeconds;
    return (
      <Stack gap="SP3">
        <Text weight="bold">{k === 'record' ? 'Record' : 'Upload'}</Text>
        <Layout gap="16px">
          <Cell span={4}>
            <FormField label={k === 'record' ? 'Who can record' : 'Who can upload'}>
              <Dropdown options={WHO} selectedId={l.who} onSelect={(o) => setLimit(k, { who: o.id as Who })} />
            </FormField>
          </Cell>
          <Cell span={4}>
            <FormField label="Minutes a day, whole site">
              <NumberInput min={0} max={10000} value={l.maxMinutesPerDay} onChange={(v) => setLimit(k, { maxMinutesPerDay: Number(v) || 0 })} />
            </FormField>
          </Cell>
          <Cell span={4}>
            {k === 'record' ? (
              <FormField label="Minutes per recording">
                <NumberInput min={1} max={600} value={values.limits.record.maxMinutesPerSession} onChange={(v) => setLimit('record', { maxMinutesPerSession: Number(v) || 1 })} />
              </FormField>
            ) : (
              <FormField label="Largest file (MB)">
                <NumberInput min={1} max={2000} value={values.limits.upload.maxFileMb} onChange={(v) => setLimit('upload', { maxFileMb: Number(v) || 1 })} />
              </FormField>
            )}
          </Cell>
        </Layout>
        <Muted>
          Used today: {minutes(used)} of {l.maxMinutesPerDay} min
        </Muted>
      </Stack>
    );
  };

  return (
    <Screen actions={saveButtons}>
      <ErrorBox error={error} onClose={() => setError('')} />
      <Layout>
        <Cell span={8}>
          <Stack gap="SP6">
            <Section title="Transcription" subtitle="How the site’s audio and video is transcribed.">
              <Stack gap="SP5">
                {toggle(values.autoTranscribe, (v) => set('autoTranscribe', v), 'Transcribe new uploads', 'Audio and video added to the Media Manager is transcribed as soon as Wix has it ready. Files visitors send through forms are left alone.')}
                {values.autoTranscribe && (
                  <Layout gap="16px">
                    <Cell span={6}>
                      <FormField label="Minutes a day, new uploads" statusMessage={`Used today: ${minutes(status.usageToday?.autoSeconds)} of ${values.autoMaxMinutesPerDay} min. Files past this wait for you to transcribe them from the Media tab.`}>
                        <NumberInput min={0} max={10000} value={values.autoMaxMinutesPerDay} onChange={(v) => set('autoMaxMinutesPerDay', Number(v) || 0)} />
                      </FormField>
                    </Cell>
                  </Layout>
                )}
                <Layout gap="16px">
                  <Cell span={6}>
                    <FormField label="Spoken language">
                      <Dropdown options={languageOptions(languages)} selectedId={values.language} onSelect={(o) => set('language', String(o.id))} />
                    </FormField>
                  </Cell>
                  <Cell span={6}>
                    <FormField label="Speaker labels">
                      <Dropdown options={SPEAKER_OPTIONS} selectedId={values.speakers} onSelect={(o) => set('speakers', o.id as SiteSettings['speakers'])} />
                    </FormField>
                  </Cell>
                </Layout>
                <Card.Divider />
                {toggle(values.copyToCms, (v) => set('copyToCms', v), 'Copy transcripts to the CMS', 'Finished transcripts of your media are saved in the Transcripts collection, so you can show them with datasets and dynamic pages.')}
              </Stack>
            </Section>

            <Section title="Widgets" subtitle="Who may use the Record and Upload widgets on your site, and how much.">
              <Stack gap="SP5">
                {limits('record')}
                <Card.Divider />
                {limits('upload')}
                <Card.Divider />
                <Stack gap="SP3">
                  <Box direction="vertical" gap="SP1">
                    <Text weight="bold">Tags the Search and Playlist widgets may show</Text>
                    <Muted>Only transcriptions with one of these tags can appear on your site.</Muted>
                  </Box>
                  {tags.length === 0 ? (
                    <Muted>No tags yet. Add tags to transcriptions on the Transcriptions tab.</Muted>
                  ) : (
                    <Box gap="SP5" style={{ flexWrap: 'wrap' }}>
                      {tags.map((t) => (
                        <Checkbox key={t.id} checked={values.limits.publicTags.includes(t.name)} onChange={(e) => togglePublic(t.name, e.target.checked)}>
                          {t.name}
                        </Checkbox>
                      ))}
                    </Box>
                  )}
                  {values.limits.publicTags
                    .filter((n) => !tags.some((t) => t.name === n))
                    .map((n) => (
                      <Box key={n} gap="SP2" verticalAlign="middle">
                        <Muted>{n} (no longer in VocalStack)</Muted>
                        <TextButton size="tiny" onClick={() => togglePublic(n, false)}>
                          Remove
                        </TextButton>
                      </Box>
                    ))}
                </Stack>
              </Stack>
            </Section>

            <Actions>{saveButtons}</Actions>
          </Stack>
        </Cell>

        <Cell span={4}>
          <Section title="Connection">
            <Stack gap="SP4">
              {status.problem && (
                <Note appearance="warning" title="VocalStack did not answer as expected">
                  {status.problem}
                </Note>
              )}
              <Box gap="SP3" verticalAlign="middle">
                <Avatar size="size36" name={wsName} imgProps={ws?.iconUrl ? { src: ws.iconUrl, alt: '' } : undefined} />
                <Box direction="vertical" minWidth={0}>
                  <Text weight="normal" ellipsis>
                    {wsName}
                  </Text>
                  <Muted>{status.keySource === 'pasted' ? 'Connected with a pasted API key' : 'Connected with VocalStack'}</Muted>
                </Box>
              </Box>
              <Card.Divider />
              <Box direction="vertical" gap="SP1">
                <Muted>Credit</Muted>
                <Heading size="medium">{money(status.balance?.credit)}</Heading>
              </Box>
              <Card.Divider />
              <Box gap="SP2" style={{ flexWrap: 'wrap' }}>
                <Button priority="secondary" onClick={change} disabled={Boolean(busy)}>
                  {status.problem ? 'Reconnect' : 'Change workspace'}
                </Button>
                <Button priority="secondary" skin="destructive" onClick={disconnect} disabled={Boolean(busy)}>
                  Disconnect
                </Button>
              </Box>
            </Stack>
          </Section>
        </Cell>
      </Layout>
    </Screen>
  );
}
