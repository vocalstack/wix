import React from 'react';
import { element } from '../../../../site/element';
import { Frame, SAMPLE, Status, useEditor } from '../../../../site/Frame';
import { BroadcastPlayer, TranscriptionPlayer, type Show } from '../../../../site/Player';
import Transcript from '../../../../site/Transcript';
import { flag, list, shareCode } from '../../../../site/core';
import ui from '../../../../site/ui.module.css';

type Props = { source?: string; transcription?: string; code?: string; transcript?: string; timestamps?: string; speakers?: string; languages?: string; accent?: string };

function Player(p: Props) {
  const editor = useEditor();
  const show: Show = { transcript: flag(p.transcript, true), timestamps: flag(p.timestamps, true), speakers: flag(p.speakers, true), languages: list(p.languages) };
  const broadcast = p.source === 'broadcast';
  const code = shareCode(p.code);
  const id = (p.transcription ?? '').trim();
  const ready = broadcast ? Boolean(code) : Boolean(id);
  return (
    <Frame accent={p.accent} label="Audio player with transcript">
      {editor === null ? null : editor ? (
        <>
          {broadcast ? <span className={ui.badge}>Live</span> : <audio className={ui.media} controls aria-label="Audio preview" />}
          {!ready && <Status text={broadcast ? 'Paste a broadcast’s share link in Settings.' : 'Choose a transcript in Settings.'} />}
          {show.transcript && <Transcript lines={SAMPLE} timestamps={show.timestamps} speakers={show.speakers} />}
        </>
      ) : !ready ? (
        <Status text="This player is not set up yet." />
      ) : broadcast ? (
        <BroadcastPlayer code={code} show={show} />
      ) : (
        <TranscriptionPlayer id={id} show={show} />
      )}
    </Frame>
  );
}

export default element(Player, ['source', 'transcription', 'code', 'transcript', 'timestamps', 'speakers', 'languages', 'accent']);
