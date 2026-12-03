import { useEffect, useMemo, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { Box, Button, Card, Cell, FormField, Input, Layout, Text } from '@wix/design-system';
import { api, confirm, errorMessage, toast, type Status } from '../lib/client';
import { useNav } from '../nav';
import { ErrorBox, Muted, Section, Screen, Spinner, Stack } from '../ui';
import { fieldShown, type Setup, type WidgetSpec } from '../../../../../shared/widgets';
import Fields, { loadTranscriptions } from './widgets/Fields';
import Preview, { SAMPLE_ONLY, useDebounced } from './widgets/Preview';
import Visibility from './widgets/Visibility';
import { editorUrl, openEditor, useSetups } from './widgets/lib';

type Values = Record<string, string>;

function blank(spec: WidgetSpec): Values {
  return Object.fromEntries(spec.fields.map((f) => [f.name, '']));
}

export function PlaceSteps({ spec, setupName }: { spec: WidgetSpec; setupName?: string }) {
  const steps = [
    setupName ? `Your setup is saved as “${setupName}”.` : 'Save this setup below the options.',
    'Open the Editor, click Add Elements (+), then App Widgets → VocalStack, and drag “VocalStack ' + spec.name + '” onto the page.',
    'Select the widget, click Settings, and choose ' + (setupName ? `“${setupName}”` : 'your setup') + ' under Saved setup. Every option is copied onto the widget.',
    'Publish the site.',
  ];
  return (
    <Stack gap="SP3">
      {steps.map((s, i) => (
        <Box key={i} gap="SP3" verticalAlign="top">
          <Box width="24px" height="24px" align="center" verticalAlign="middle" borderRadius="50%" backgroundColor="B50" flexShrink={0}>
            <Text size="tiny" weight="bold">
              {i + 1}
            </Text>
          </Box>
          <Text size="small">{s}</Text>
        </Box>
      ))}
      <Muted>The widget keeps its options if you later change or delete the setup here. To bring a change over, choose the setup again in the widget’s Settings.</Muted>
    </Stack>
  );
}

export default function WidgetEditor({ spec, setupId, transcriptionId = '', status, onStatus }: { spec: WidgetSpec; setupId: string; transcriptionId?: string; status: Status; onStatus: () => void }) {
  const { go } = useNav();
  const { setups } = useSetups();
  const [values, setValues] = useState<Values | null>(null);
  const [saved, setSaved] = useState<Setup | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [nameError, setNameError] = useState('');
  const base = useMemo(() => (saved ? JSON.stringify({ ...saved.props, name: saved.name }) : ''), [saved]);
  const dirty = values !== null && JSON.stringify({ ...values, name: name.trim() }) !== base;

  useEffect(() => {
    if (setups === null || (saved && saved.id === setupId)) return;
    const found = setupId ? setups.find((s) => s.id === setupId && s.widget === spec.id) ?? null : null;
    if (setupId && !found) setError('This setup was deleted. Your changes are saved as a new setup.');
    setSaved(found);
    if (found) {
      setValues({ ...blank(spec), ...found.props });
      setName(found.name);
      return;
    }
    const start = blank(spec);
    setValues(start);
    setName('');
    if (spec.need === 'transcription' && transcriptionId) {
      setValues((v) => (v && !v.transcription ? { ...v, transcription: transcriptionId } : v));
    } else if (spec.need === 'transcription') {
      loadTranscriptions().then((list) => list[0] && setValues((v) => (v && !v.transcription ? { ...v, transcription: list[0].id } : v)));
    } else if (spec.need === 'tag' && status.settings.limits.publicTags[0]) {
      setValues((v) => (v && !v.tag ? { ...v, tag: status.settings.limits.publicTags[0] } : v));
    }
  }, [setups === null, setupId, spec.id]);

  useEffect(() => {
    const { remove } = dashboard.onBeforeUnload((e) => {
      if (dirty && saved) e.preventDefault();
    });
    return remove;
  }, [dirty, saved]);

  const shown = useDebounced(values ?? blank(spec));

  const save = async (asNew: boolean) => {
    if (!values) return;
    const n = name.trim();
    if (!n) {
      setNameError('Give the setup a name, so you can find it in the Editor.');
      return;
    }
    setNameError('');
    setBusy(asNew ? 'new' : 'save');
    setError('');
    try {
      const props = Object.fromEntries(spec.fields.map((f) => [f.name, fieldShown(f, values) || f.name === 'source' ? values[f.name] ?? '' : '']));
      const s = await api<Setup>('owner/setups', { body: { id: asNew ? undefined : saved?.id, widget: spec.id, name: n, props } });
      setSaved(s);
      setValues({ ...blank(spec), ...s.props });
      setName(s.name);
      toast(`Saved as “${s.name}”. Choose it in the widget’s Settings in the Editor.`);
      if (s.id !== setupId) go(`/widgets/${spec.id}?setup=${encodeURIComponent(s.id)}`, true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const remove = async () => {
    if (!saved) return;
    const ok = await confirm('Delete this setup?', `“${saved.name}” is removed from the list in the Editor. Widgets that already use it keep their options.`, 'Delete');
    if (!ok) return;
    setBusy('delete');
    try {
      await api('owner/setups', { method: 'DELETE', query: { id: saved.id } });
      toast('Setup deleted.');
      go('/widgets');
    } catch (e) {
      setError(errorMessage(e));
      setBusy('');
    }
  };

  const hasEditor = Boolean(editorUrl());
  const actions = (
    <>
      {hasEditor && (
        <Button priority="secondary" onClick={() => openEditor()}>
          Open the Editor
        </Button>
      )}
      <Button onClick={() => save(false)} disabled={Boolean(busy) || !values || (saved !== null && !dirty)}>
        {busy === 'save' ? 'Saving…' : saved ? (dirty ? 'Save changes' : 'Saved') : 'Save setup'}
      </Button>
    </>
  );

  const set = (k: string, v: string) => setValues((x) => ({ ...(x ?? blank(spec)), [k]: v }));
  const sample = SAMPLE_ONLY.includes(spec.id);

  return (
    <Screen title={saved ? saved.name : `VocalStack ${spec.name}`} subtitle={spec.purpose} crumbs={[{ label: 'Widgets', to: '/widgets' }, { label: saved ? saved.name : spec.name }]} actions={actions}>
      <ErrorBox error={error} onClose={() => setError('')} />
      {values === null ? (
        <Spinner />
      ) : (
        <Layout>
          <Cell span={4}>
            <Stack gap="SP6">
              <Section title="Options" subtitle="The same options as the widget’s Settings in the Editor.">
                <Fields spec={spec} values={values} onChange={set} publicTags={status.settings.limits.publicTags} />
              </Section>
              <Section title="Save as a setup" subtitle="Saved setups appear in the widget’s Settings in the Editor, ready to apply in one click.">
                <Stack gap="SP3">
                  <FormField label="Setup name" status={nameError ? 'error' : undefined} statusMessage={nameError}>
                    <Input value={name} placeholder={`${spec.name} for the home page`} maxLength={80} onChange={(e) => setName(e.target.value)} />
                  </FormField>
                  <Box gap="SP2" style={{ flexWrap: 'wrap' }}>
                    <Button size="small" onClick={() => save(false)} disabled={Boolean(busy) || (saved !== null && !dirty)}>
                      {busy === 'save' ? 'Saving…' : saved ? 'Save changes' : 'Save setup'}
                    </Button>
                    {saved && (
                      <Button size="small" priority="secondary" onClick={() => save(true)} disabled={Boolean(busy)}>
                        {busy === 'new' ? 'Saving…' : 'Save as a new setup'}
                      </Button>
                    )}
                    {saved && (
                      <Button size="small" priority="secondary" skin="destructive" onClick={remove} disabled={Boolean(busy)}>
                        Delete
                      </Button>
                    )}
                  </Box>
                </Stack>
              </Section>
            </Stack>
          </Cell>
          <Cell span={8}>
            <Stack gap="SP6">
              <Visibility spec={spec} values={shown} status={status} onStatus={onStatus} />
              <Card>
                <Card.Header title="Preview" subtitle={sample ? 'Sample lines: recording and uploading only work on your published site.' : 'Your own data, as the widget shows it on your site.'} />
                <Card.Divider />
                <Card.Content>
                  <Preview widget={spec.id} values={shown} height={spec.height} />
                </Card.Content>
              </Card>
              <Section title="Put it on your site">
                <PlaceSteps spec={spec} setupName={saved?.name} />
              </Section>
            </Stack>
          </Cell>
        </Layout>
      )}
    </Screen>
  );
}
