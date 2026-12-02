import React, { type FC } from 'react';
import { ChoiceProp, ColorProp, Shell, SPEAKER_OPTIONS, TextProp } from '../../../../site/panel';

const Panel: FC = () => (
  <Shell widget="record" help="Who may record, and for how long, is set on the VocalStack dashboard page under Widgets. Recordings are saved in the site’s VocalStack workspace.">
    <TextProp name="label" label="Button text" placeholder="Record" />
    <ChoiceProp
      name="sources"
      label="Record from"
      fallback="mic"
      options={[
        { id: 'mic', value: 'Microphone' },
        { id: 'tab', value: 'A browser tab' },
        { id: 'both', value: 'Let the visitor choose' },
      ]}
    />
    <TextProp name="title" label="Recording name" placeholder="Website recording" info="The name each recording gets in VocalStack." />
    <TextProp name="language" label="Spoken language" placeholder="Detect it" info="A language code, such as en or es. Leave empty to detect it." />
    <ChoiceProp name="speakers" label="Speaker labels" fallback="site" options={SPEAKER_OPTIONS} />
    <ColorProp name="accent" label="Accent color" />
  </Shell>
);

export default Panel;
