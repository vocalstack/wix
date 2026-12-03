import { useState } from 'react';
import { Box, Button, SegmentedToggle, Text } from '@wix/design-system';
import { useNav } from '../../nav';
import { Section, Stack } from '../../ui';
import { WIDGETS, type WidgetId } from '../../../../../../shared/widgets';
import Preview from '../widgets/Preview';

const FOR_ONE = WIDGETS.filter((w) => w.need === 'transcription');

export function TxWidgets({ id }: { id: string }) {
  const { go } = useNav();
  const [widget, setWidget] = useState<WidgetId>(FOR_ONE[0].id);
  const spec = FOR_ONE.find((w) => w.id === widget) ?? FOR_ONE[0];
  return (
    <Section
      title="Widgets"
      subtitle="This transcription as each widget shows it on your site."
      suffix={
        <Button size="small" onClick={() => go(`/widgets/${spec.id}?transcription=${encodeURIComponent(id)}`)}>
          Set up the {spec.name.toLowerCase()}
        </Button>
      }
    >
      <Stack gap="SP4">
        <Box>
          <SegmentedToggle selected={widget} onClick={(_, v) => setWidget(v as WidgetId)}>
            {FOR_ONE.map((w) => (
              <SegmentedToggle.Button key={w.id} value={w.id}>
                {w.id === 'download' ? 'Download' : w.name}
              </SegmentedToggle.Button>
            ))}
          </SegmentedToggle>
        </Box>
        <Text size="small" secondary>
          {spec.purpose}
        </Text>
        <Preview widget={spec.id} values={{ source: 'transcription', transcription: id }} height={spec.height} />
      </Stack>
    </Section>
  );
}
