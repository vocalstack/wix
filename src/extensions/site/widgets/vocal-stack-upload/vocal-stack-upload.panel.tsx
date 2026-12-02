import React, { type FC } from 'react';
import { ChoiceProp, ColorProp, Shell, SPEAKER_OPTIONS, TextProp } from '../../../../site/panel';

const Panel: FC = () => (
  <Shell widget="upload" help="Files go into the site’s Media Manager (VocalStack uploads) and are transcribed. Who may upload, the size limit and the minutes a day are set on the VocalStack dashboard page under Widgets.">
    <TextProp name="label" label="Button text" placeholder="Upload audio or video" />
    <TextProp name="title" label="Transcription name" placeholder="The file’s name" info="The name each upload gets in VocalStack. Leave empty to use the file’s name." />
    <TextProp name="language" label="Spoken language" placeholder="Detect it" info="A language code, such as en or es. Leave empty to detect it." />
    <ChoiceProp name="speakers" label="Speaker labels" fallback="site" options={SPEAKER_OPTIONS} />
    <ColorProp name="accent" label="Accent color" />
  </Shell>
);

export default Panel;
