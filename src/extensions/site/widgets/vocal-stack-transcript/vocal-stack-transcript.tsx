import React from 'react';
import { element } from '../../../../site/element';
import { Frame, SAMPLE, Status, useEditor } from '../../../../site/Frame';
import { TranscriptionPlayer } from '../../../../site/Player';
import Transcript from '../../../../site/Transcript';
import { flag } from '../../../../site/core';
import ui from '../../../../site/ui.module.css';

type Props = { transcription?: string; player?: string; timestamps?: string; speakers?: string; accent?: string };

function TranscriptWidget(p: Props) {
  const editor = useEditor();
  const id = (p.transcription ?? '').trim();
  const player = flag(p.player, true);
  const show = { transcript: true, timestamps: flag(p.timestamps, true), speakers: flag(p.speakers, true), languages: [] };
  return (
    <Frame accent={p.accent} label="Transcript">
      {editor === null ? null : editor ? (
        <>
          {player && <audio className={ui.media} controls aria-label="Audio preview" />}
          {!id && <Status text="Choose a transcript in Settings." />}
          <Transcript lines={SAMPLE} timestamps={show.timestamps} speakers={show.speakers} />
        </>
      ) : !id ? (
        <Status text="This transcript is not set up yet." />
      ) : (
        <TranscriptionPlayer id={id} show={show} controls={player} title={false} />
      )}
    </Frame>
  );
}

export default element(TranscriptWidget, ['transcription', 'player', 'timestamps', 'speakers', 'accent']);
