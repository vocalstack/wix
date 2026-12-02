import React, { type FC } from 'react';
import { ColorProp, Shell, TextProp, TranscriptionProp } from '../../../../site/panel';

const Panel: FC = () => (
  <Shell widget="clip" help="The quote is what was said between the start and the end. Play plays just that part.">
    <TranscriptionProp />
    <TextProp name="start" label="Starts at" placeholder="1:30" info="Minutes and seconds, such as 1:30, or hours too, such as 1:02:03." />
    <TextProp name="end" label="Ends at" placeholder="2:05" />
    <TextProp name="quote" label="Quote" placeholder="What was said there" info="Leave empty to show the transcript of that part." />
    <ColorProp name="accent" label="Accent color" />
  </Shell>
);

export default Panel;
