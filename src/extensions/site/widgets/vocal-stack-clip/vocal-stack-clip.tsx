import React, { useEffect, useRef, useState } from 'react';
import { element } from '../../../../site/element';
import { Frame, Status, useEditor } from '../../../../site/Frame';
import { api, clock, message, seconds } from '../../../../site/core';
import ui from '../../../../site/ui.module.css';

type Props = { transcription?: string; start?: string; end?: string; quote?: string; accent?: string };
type Clip = { title: string; audioUrl: string; start: number; end: number; text: string };

function ClipWidget(p: Props) {
  const editor = useEditor();
  const [clip, setClip] = useState<Clip | null>(null);
  const [status, setStatus] = useState({ text: '', error: false });
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const id = (p.transcription ?? '').trim();
  const start = seconds(p.start) ?? 0;
  const end = seconds(p.end);
  const ready = Boolean(id) && end !== null && end > start;

  useEffect(() => {
    if (editor !== false || !ready) return;
    let on = true;
    setClip(null);
    api<Clip>('public/clip', { query: { transcription: id, start, end: end ?? undefined } })
      .then((c) => on && setClip(c))
      .catch((e) => on && setStatus({ text: message(e), error: true }));
    return () => {
      on = false;
    };
  }, [editor, id, start, end]);

  const toggle = () => {
    const a = audio.current;
    if (!a || !clip) return;
    if (!a.paused) {
      a.pause();
      return;
    }
    setStatus({ text: '', error: false });
    if (!a.getAttribute('src')) a.src = `${clip.audioUrl}#t=${clip.start},${clip.end}`;
    try {
      if (a.currentTime < clip.start || a.currentTime >= clip.end - 0.05) a.currentTime = clip.start;
    } catch {}
    a.play().catch(() => setPlaying(false));
  };

  const text = p.quote?.trim() || (editor ? 'It began as a small idea at a kitchen table, and it grew faster than any of us expected.' : clip?.text ?? '');
  return (
    <Frame accent={p.accent} label="Audio clip">
      {editor && !ready && <Status text="Choose a transcript and set where the clip starts and ends in Settings." />}
      {editor === false && !ready ? <Status text="This clip is not set up yet." /> : null}
      {text && <blockquote className={ui.quote}>{text}</blockquote>}
      <div className={ui.row}>
        <button type="button" className={ui.button} disabled={!editor && !clip} aria-pressed={playing} onClick={toggle}>
          {playing ? 'Stop' : 'Play'}
        </button>
        <span className={ui.muted}>
          {[clip?.title, ready ? `${clock(start)}–${clock(end ?? 0)}` : ''].filter(Boolean).join(' · ')}
        </span>
      </div>
      <Status text={status.text} error={status.error} />
      <audio
        ref={audio}
        preload="none"
        hidden
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => {
          if (clip && e.currentTarget.currentTime >= clip.end) e.currentTarget.pause();
        }}
        onError={() => {
          if (audio.current?.getAttribute('src')) {
            setPlaying(false);
            setStatus({ text: 'The audio could not be played.', error: true });
          }
        }}
      />
    </Frame>
  );
}

export default element(ClipWidget, ['transcription', 'start', 'end', 'quote', 'accent']);
