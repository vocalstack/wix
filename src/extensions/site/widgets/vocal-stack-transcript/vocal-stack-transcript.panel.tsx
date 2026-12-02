import React, { type FC } from 'react';
import { ColorProp, Shell, ToggleProp, TranscriptionProp } from '../../../../site/panel';

const Panel: FC = () => (
  <Shell widget="transcript" help="Click a line to hear it from there.">
    <TranscriptionProp />
    <ToggleProp name="player" label="Show the player" />
    <ToggleProp name="timestamps" label="Show times" />
    <ToggleProp name="speakers" label="Show speakers" />
    <ColorProp name="accent" label="Accent color" />
  </Shell>
);

export default Panel;
