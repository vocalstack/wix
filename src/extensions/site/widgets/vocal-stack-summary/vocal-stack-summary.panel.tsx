import React, { type FC } from 'react';
import { ColorProp, Shell, TextProp, ToggleProp, TranscriptionProp } from '../../../../site/panel';

const Panel: FC = () => (
  <Shell widget="summary" help="The title and summary VocalStack wrote for the transcription, as show notes. A transcription made without a summary shows none.">
    <TranscriptionProp />
    <TextProp name="heading" label="Label above" placeholder="Show notes" />
    <ToggleProp name="title" label="Show the title" />
    <ColorProp name="accent" label="Accent color" />
  </Shell>
);

export default Panel;
