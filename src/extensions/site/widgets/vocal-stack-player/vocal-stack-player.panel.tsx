import React, { type FC } from 'react';
import { ChoiceProp, ColorProp, Note, Shell, TextProp, ToggleProp, TranscriptionProp, useProp } from '../../../../site/panel';

const Panel: FC = () => {
  const [source] = useProp('source', 'transcription');
  return (
    <Shell widget="player" help="Listeners can pick another language from the languages set on the VocalStack dashboard page. Translations and spoken lines are billed to the site’s VocalStack account.">
      <ChoiceProp
        name="source"
        label="Play"
        fallback="transcription"
        options={[
          { id: 'transcription', value: 'A transcript' },
          { id: 'broadcast', value: 'A live broadcast' },
        ]}
      />
      {source === 'broadcast' ? (
        <>
          <TextProp name="code" label="Broadcast share link" placeholder="Share link or code" info="Make a share link for the broadcast in VocalStack, then paste it here. Only public share links work." />
          <Note>Visitors read the live transcript as it is spoken and can listen live.</Note>
        </>
      ) : (
        <TranscriptionProp />
      )}
      <ToggleProp name="transcript" label="Show the transcript" />
      <ToggleProp name="timestamps" label="Show times" />
      <ToggleProp name="speakers" label="Show speakers" />
      <ToggleProp name="details" label="Show public details" />
      <TextProp name="languages" label="Languages offered" placeholder="All the site offers" info="Language codes separated by commas, such as es,fr. Leave empty to offer every language the site offers." />
      <ColorProp name="accent" label="Accent color" />
    </Shell>
  );
};

export default Panel;
