import React, { type FC } from 'react';
import { ChoiceProp, ColorProp, Shell, TagProp, TextProp, ToggleProp } from '../../../../site/panel';

const Panel: FC = () => (
  <Shell widget="search" help="Visitors search what was said in the transcriptions with this tag, and play a result from the line that was found.">
    <TagProp />
    <TextProp name="placeholder" label="Search box text" placeholder="Search what was said" />
    <ChoiceProp
      name="limit"
      label="Results"
      fallback="10"
      options={['5', '10', '20'].map((n) => ({ id: n, value: `Up to ${n}` }))}
    />
    <ToggleProp name="timestamps" label="Show times" />
    <ToggleProp name="speakers" label="Show speakers" />
    <ColorProp name="accent" label="Accent color" />
  </Shell>
);

export default Panel;
