import React, { useEffect, useState } from 'react';
import { element } from '../../../../site/element';
import { Frame, Status, useEditor } from '../../../../site/Frame';
import { api, flag, message } from '../../../../site/core';
import ui from '../../../../site/ui.module.css';

type Props = { transcription?: string; title?: string; heading?: string; accent?: string };
type Summary = { ready: boolean; title: string; paragraphs: string[] };

const SAMPLE: Summary = {
  ready: true,
  title: 'How the project started',
  paragraphs: ['The hosts look back at the first year: a small idea at a kitchen table that grew into something people use every day.', 'They talk about what surprised them, and what they would do differently.'],
};

function SummaryWidget(p: Props) {
  const editor = useEditor();
  const [data, setData] = useState<Summary | null>(null);
  const [status, setStatus] = useState({ text: '', error: false });
  const id = (p.transcription ?? '').trim();

  useEffect(() => {
    if (editor !== false || !id) return;
    let on = true;
    setStatus({ text: 'Loading…', error: false });
    api<Summary>('public/summary', { query: { transcription: id } })
      .then((d) => {
        if (!on) return;
        setData(d);
        setStatus({ text: d.ready ? '' : 'The summary is not ready yet.', error: false });
      })
      .catch((e) => on && setStatus({ text: message(e), error: true }));
    return () => {
      on = false;
    };
  }, [editor, id]);

  const d = editor ? SAMPLE : data;
  return (
    <Frame accent={p.accent} label="Summary">
      {editor && !id && <Status text="Choose a transcript in Settings." />}
      {!editor && !id ? <Status text="This summary is not set up yet." /> : <Status text={status.text} error={status.error} />}
      {d?.ready && (
        <div className={`${ui.scroll} ${ui.summary}`}>
          {p.heading && <p className={ui.muted}>{p.heading}</p>}
          {flag(p.title, true) && d.title && <h2 className={ui.title}>{d.title}</h2>}
          {d.paragraphs.map((t, i) => (
            <p key={i}>{t}</p>
          ))}
        </div>
      )}
    </Frame>
  );
}

export default element(SummaryWidget, ['transcription', 'title', 'heading', 'accent']);
