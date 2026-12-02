import { useEffect, useMemo, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { Avatar, Box, Button, Card, Checkbox, Dropdown, FormField, Heading, NumberInput, Text, TextButton, ToggleSwitch } from '@wix/design-system';
import { api, confirm, errorMessage, languageOptions, SPEAKER_OPTIONS, toast, useLanguages, useTags, type SiteSettings, type Status, type Who } from '../lib/client';
import { startConnect } from '../lib/connect';
import { useNav } from '../nav';
import { ErrorBox, Muted, Note, Stack } from '../ui';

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
  const setLimit = <K extends 'record' | 'upload'>(k: K, patch: Partial<SiteSettings['limits'][K]>) =>
    setValues((x) => ({ ...x, limits: { ...x.limits, [k]: { ...x.limits[k], ...patch } } }));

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
  const togglePublic = (name: string, on: boolean) =>
    setValues((x) => ({ ...x, limits: { ...x.limits, publicTags: on ? [...x.limits.publicTags, name] : x.limits.publicTags.filter((t) => t !== name) } }));

  return (
    <Stack>
      <ErrorBox error={error} onClose={() => setError('')} />
      <Card>
        <Card.Header title="Connection" />
        <Card.Divider />
        <Card.Content>
          <Stack gap="SP3">
            {status.problem && (
              <Note appearance="warning" title="VocalStack did not answer as expected">
                {status.problem}
              </Note>
            )}
            <Box gap="SP3" verticalAlign="middle">
              <Avatar size="size36" name={wsName} imgProps={ws?.iconUrl ? { src: ws.iconUrl, alt: '' } : undefined} />
              <Box direction="vertical">
                <Text weight="bold">{wsName}</Text>
                <Muted>{status.keySource === 'pasted' ? 'Connected with a pasted API key' : 'Connected with VocalStack'}</Muted>
              </Box>
            </Box>
            <Box direction="vertical">
              <Text size="small">Credit</Text>
              <Heading size="small">{money(status.balance?.credit)}</Heading>
            </Box>
            <Box gap="SP2">
              <Button priority="secondary" onClick={change} disabled={Boolean(busy)}>
                {status.problem ? 'Reconnect' : 'Change workspace'}
              </Button>
              <Button priority="secondary" skin="destructive" onClick={disconnect} disabled={Boolean(busy)}>
                Disconnect
              </Button>
            </Box>
          </Stack>
        </Card.Content>
      </Card>

      <Card>
        <Card.Header title="Transcription" />
        <Card.Divider />
        <Card.Content>
          <Stack gap="SP4">
            <Box gap="SP3" verticalAlign="middle">
              <ToggleSwitch checked={values.autoTranscribe} onChange={(e) => set('autoTranscribe', e.target.checked)} />
              <Box direction="vertical">
                <Text>Transcribe new uploads</Text>
                <Muted>Audio and video added to the Media Manager is transcribed as soon as Wix has it ready. Files visitors send through forms are left alone.</Muted>
              </Box>
            </Box>
            {values.autoTranscribe && (
              <Stack gap="SP2">
                <Box width="220px">
                  <FormField label="Minutes a day, new uploads">
                    <NumberInput min={0} max={10000} value={values.autoMaxMinutesPerDay} onChange={(v) => set('autoMaxMinutesPerDay', Number(v) || 0)} />
                  </FormField>
                </Box>
                <Muted>Used today: {minutes(status.usageToday?.autoSeconds)} of {values.autoMaxMinutesPerDay} min. Files past this wait for you to transcribe them from the Media tab.</Muted>
              </Stack>
            )}
            <Box gap="SP4">
              <Box width="280px">
                <FormField label="Spoken language">
                  <Dropdown options={languageOptions(languages)} selectedId={values.language} onSelect={(o) => set('language', String(o.id))} />
                </FormField>
              </Box>
              <Box width="200px">
                <FormField label="Speaker labels">
                  <Dropdown options={SPEAKER_OPTIONS} selectedId={values.speakers} onSelect={(o) => set('speakers', o.id as SiteSettings['speakers'])} />
                </FormField>
              </Box>
            </Box>
            <Box gap="SP3" verticalAlign="middle">
              <ToggleSwitch checked={values.copyToCms} onChange={(e) => set('copyToCms', e.target.checked)} />
              <Box direction="vertical">
                <Text>Copy transcripts to the CMS</Text>
                <Muted>Finished transcripts of your media are saved in the Transcripts collection, so you can show them with datasets and dynamic pages.</Muted>
              </Box>
            </Box>
          </Stack>
        </Card.Content>
      </Card>

      <Card>
        <Card.Header title="Widgets" subtitle="Who may use the Record and Upload widgets on your site, and how much." />
        <Card.Divider />
        <Card.Content>
          <Stack gap="SP5">
            <Stack gap="SP2">
              <Text weight="bold">Record</Text>
              <Box gap="SP4" style={{ flexWrap: 'wrap' }}>
                <Box width="240px">
                  <FormField label="Who can record">
                    <Dropdown options={WHO} selectedId={values.limits.record.who} onSelect={(o) => setLimit('record', { who: o.id as Who })} />
                  </FormField>
                </Box>
                <Box width="180px">
                  <FormField label="Minutes a day, whole site">
                    <NumberInput min={0} max={10000} value={values.limits.record.maxMinutesPerDay} onChange={(v) => setLimit('record', { maxMinutesPerDay: Number(v) || 0 })} />
                  </FormField>
                </Box>
                <Box width="180px">
                  <FormField label="Minutes per recording">
                    <NumberInput min={1} max={600} value={values.limits.record.maxMinutesPerSession} onChange={(v) => setLimit('record', { maxMinutesPerSession: Number(v) || 1 })} />
                  </FormField>
                </Box>
              </Box>
              <Muted>Used today: {minutes(status.usageToday?.recordSeconds)} of {values.limits.record.maxMinutesPerDay} min</Muted>
            </Stack>
            <Stack gap="SP2">
              <Text weight="bold">Upload</Text>
              <Box gap="SP4" style={{ flexWrap: 'wrap' }}>
                <Box width="240px">
                  <FormField label="Who can upload">
                    <Dropdown options={WHO} selectedId={values.limits.upload.who} onSelect={(o) => setLimit('upload', { who: o.id as Who })} />
                  </FormField>
                </Box>
                <Box width="180px">
                  <FormField label="Minutes a day, whole site">
                    <NumberInput min={0} max={10000} value={values.limits.upload.maxMinutesPerDay} onChange={(v) => setLimit('upload', { maxMinutesPerDay: Number(v) || 0 })} />
                  </FormField>
                </Box>
                <Box width="180px">
                  <FormField label="Largest file (MB)">
                    <NumberInput min={1} max={2000} value={values.limits.upload.maxFileMb} onChange={(v) => setLimit('upload', { maxFileMb: Number(v) || 1 })} />
                  </FormField>
                </Box>
              </Box>
              <Muted>Used today: {minutes(status.usageToday?.uploadSeconds)} of {values.limits.upload.maxMinutesPerDay} min</Muted>
            </Stack>
            <Stack gap="SP2">
              <Text weight="bold">Tags the Search and Playlist widgets may show</Text>
              <Muted>Only transcriptions with one of these tags can appear on your site.</Muted>
              {tags.length === 0 ? (
                <Muted>No tags yet. Add tags to transcriptions on the Transcriptions tab.</Muted>
              ) : (
                <Box gap="SP4" style={{ flexWrap: 'wrap' }}>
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
        </Card.Content>
      </Card>

      <Box gap="SP2">
        <Button onClick={save} disabled={!dirty || Boolean(busy)}>
          {busy === 'save' ? 'Saving…' : 'Save settings'}
        </Button>
        {dirty && (
          <TextButton onClick={() => setValues(status.settings)} disabled={Boolean(busy)}>
            Discard changes
          </TextButton>
        )}
      </Box>
    </Stack>
  );
}
