import React, { type FC } from 'react';
import { ColorProp, Shell, TextProp, TranscriptionProp } from '../../../../site/panel';

const Panel: FC = () => (
  <Shell widget="download" help="Visitors download the transcript as text, subtitles (SRT, WebVTT) or PDF.">
    <TranscriptionProp />
    <TextProp name="label" label="Title" placeholder="Download the transcript" />
    <TextProp name="formats" label="Formats" placeholder="txt,srt,vtt,pdf" info="Any of txt, srt, vtt and pdf, separated by commas. Leave empty for all four." />
    <ColorProp name="accent" label="Accent color" />
  </Shell>
);

export default Panel;
