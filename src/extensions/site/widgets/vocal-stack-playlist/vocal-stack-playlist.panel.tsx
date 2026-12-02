import React, { type FC } from 'react';
import { ChoiceProp, ColorProp, Shell, TagProp, TextProp, ToggleProp } from '../../../../site/panel';

const Panel: FC = () => (
  <Shell widget="playlist" help="The finished transcriptions with this tag, newest first. One plays at a time.">
    <TagProp />
    <TextProp name="filter" label="Only where" placeholder="series=Advent" info="Keep only the transcriptions whose VocalStack field has this value: the field’s key, =, the value. Leave empty for all." />
    <ChoiceProp
      name="limit"
      label="Items"
      fallback="20"
      options={['5', '10', '20', '50'].map((n) => ({ id: n, value: `Up to ${n}` }))}
    />
    <ToggleProp name="details" label="Show public details" />
    <ToggleProp name="transcript" label="Show the transcript" />
    <ToggleProp name="timestamps" label="Show times" />
    <ToggleProp name="speakers" label="Show speakers" />
    <ColorProp name="accent" label="Accent color" />
  </Shell>
);

export default Panel;
