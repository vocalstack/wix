import { useState } from 'react';
import { Badge, Box, Button, Card, Cell, Heading, Layout, Table, Text, TextButton } from '@wix/design-system';
import { api, confirm, errorMessage, toast, type Status } from '../lib/client';
import { when } from '../lib/format';
import { useNav } from '../nav';
import { ErrorBox, Muted, Screen, Section, Spinner, Stack } from '../ui';
import { WIDGETS, widgetSpec, type Setup, type WidgetSpec } from '../../../../../shared/widgets';
import Preview from './widgets/Preview';
import { editorUrl, openEditor, thumbnail, useSetups } from './widgets/lib';

type Need = { text: string; skin: 'neutral' | 'warning' | 'success' };

function needOf(spec: WidgetSpec, status: Status): Need {
  const l = status.settings.limits;
  switch (spec.need) {
    case 'tag':
      return l.publicTags.length ? { text: `Needs a tag · ${l.publicTags.length} shown on the site`, skin: 'neutral' } : { text: 'Needs a tag the site shows · none yet', skin: 'warning' };
    case 'record':
    case 'upload': {
      const who = l[spec.need].who;
      const verb = spec.need === 'record' ? 'recording' : 'uploading';
      return who === 'nobody' ? { text: `Visitors ${verb}: off in Settings`, skin: 'warning' } : { text: who === 'members' ? 'Signed-in members only' : 'Any visitor', skin: 'success' };
    }
    default:
      return { text: spec.id === 'player' ? 'Needs a transcription or a broadcast' : 'Needs a transcription', skin: 'neutral' };
  }
}

function Visual({ spec }: { spec: WidgetSpec }) {
  const [failed, setFailed] = useState(false);
  const src = thumbnail(spec.id);
  return (
    <Box height="208px" overflow="hidden" align="center" verticalAlign="middle" backgroundColor="D80" style={{ position: 'relative', boxSizing: 'border-box', padding: '24px 24px 16px' }}>
      {!failed && src ? (
        <img src={src} alt="" onError={() => setFailed(true)} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
      ) : (
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', transform: 'scale(0.5)', transformOrigin: 'top left', width: '200%' }} aria-hidden>
          <Preview widget={spec.id} values={{}} height={336} sample />
        </div>
      )}
    </Box>
  );
}

function WidgetCard({ spec, status, count, onOpen }: { spec: WidgetSpec; status: Status; count: number; onOpen: () => void }) {
  const need = needOf(spec, status);
  return (
    <Card stretchVertically hideOverflow>
      <div role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen()} style={{ cursor: 'pointer' }}>
        <Visual spec={spec} />
      </div>
      <Card.Content>
        <Stack gap="SP3">
          <Box direction="vertical" gap="SP1">
            <Heading size="small">{spec.name}</Heading>
            <Text size="small" secondary>
              {spec.purpose}
            </Text>
          </Box>
          <Box gap="SP2" style={{ flexWrap: 'wrap' }}>
            <Badge size="small" skin={need.skin} uppercase={false}>
              {need.text}
            </Badge>
            {count > 0 && (
              <Badge size="small" skin="general" uppercase={false}>
                {count === 1 ? '1 saved setup' : `${count} saved setups`}
              </Badge>
            )}
          </Box>
          <Box>
            <Button size="small" onClick={onOpen}>
              Configure
            </Button>
          </Box>
        </Stack>
      </Card.Content>
    </Card>
  );
}

export default function Widgets({ status }: { status: Status }) {
  const { go } = useNav();
  const { setups, error: loadError, reload } = useSetups();
  const [error, setError] = useState('');
  const hasEditor = Boolean(editorUrl());

  const remove = async (s: Setup) => {
    const ok = await confirm('Delete this setup?', `“${s.name}” is removed from the list in the Editor. Widgets that already use it keep their options.`, 'Delete');
    if (!ok) return;
    try {
      await api('owner/setups', { method: 'DELETE', query: { id: s.id } });
      toast('Setup deleted.');
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const open = (s: Setup) => go(`/widgets/${s.widget}?setup=${encodeURIComponent(s.id)}`);

  return (
    <Screen
      actions={
        hasEditor ? (
          <Button priority="secondary" onClick={() => openEditor()}>
            Open the Editor
          </Button>
        ) : undefined
      }
    >
      <ErrorBox error={error || loadError} onClose={() => setError('')} />
      <Section title="Put VocalStack on your site" subtitle="Configure a widget here with a live preview, save it as a setup, then apply it to the widget in the Editor.">
        <Muted>In the Editor: Add Elements (+) → App Widgets → VocalStack, drag a widget onto the page, then select it and choose your setup under Settings → Saved setup.</Muted>
      </Section>
      <Layout>
        {WIDGETS.map((w) => (
          <Cell key={w.id} span={4}>
            <WidgetCard spec={w} status={status} count={(setups ?? []).filter((s) => s.widget === w.id).length} onOpen={() => go(`/widgets/${w.id}`)} />
          </Cell>
        ))}
      </Layout>
      <Card hideOverflow>
        <Card.Header title="Saved setups" subtitle="Ready to apply in the widget’s Settings in the Editor." />
        <Card.Divider />
        {setups === null ? (
          <Spinner />
        ) : setups.length === 0 ? (
          <Card.Content>
            <Muted>No saved setups yet. Configure a widget above and save it.</Muted>
          </Card.Content>
        ) : (
          <Table
            data={setups}
            onRowClick={(s: Setup) => open(s)}
            rowVerticalPadding="medium"
            columns={[
              { title: 'Name', render: (s: Setup) => <Text weight="normal">{s.name}</Text> },
              { title: 'Widget', width: '200px', render: (s: Setup) => <Muted>{widgetSpec(s.widget)?.name ?? s.widget}</Muted> },
              { title: 'Saved', width: '170px', render: (s: Setup) => <Muted>{when(s.updatedAt)}</Muted> },
              {
                title: '',
                width: '160px',
                align: 'end',
                render: (s: Setup) => (
                  <Box gap="SP3" align="right" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
                    <TextButton size="small" onClick={() => open(s)}>
                      Edit
                    </TextButton>
                    <TextButton size="small" skin="destructive" onClick={() => remove(s)}>
                      Delete
                    </TextButton>
                  </Box>
                ),
              },
            ]}
          >
            <Table.Content />
          </Table>
        )}
      </Card>
    </Screen>
  );
}
