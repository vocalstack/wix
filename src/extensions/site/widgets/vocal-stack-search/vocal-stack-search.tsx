import React, { useRef, useState } from 'react';
import { element } from '../../../../site/element';
import { Frame, Status, useEditor } from '../../../../site/Frame';
import { TranscriptionPlayer } from '../../../../site/Player';
import { api, clock, flag, message } from '../../../../site/core';
import ui from '../../../../site/ui.module.css';

type Props = { tag?: string; limit?: string; placeholder?: string; timestamps?: string; speakers?: string; accent?: string };
type Hit = { transcription: string; title: string; start: number; text: string; sentence: number };

const SAMPLE_HITS: Hit[] = [
  { transcription: 'a', title: 'Episode 12', start: 754, text: 'We talked about how the garden changed over the winter.', sentence: 1 },
  { transcription: 'b', title: 'Episode 9', start: 131, text: 'The garden was the first thing visitors noticed.', sentence: 2 },
];

function Search(p: Props) {
  const editor = useEditor();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [status, setStatus] = useState({ text: '', error: false });
  const [open, setOpen] = useState<{ hit: Hit; key: number } | null>(null);
  const asked = useRef(0);
  const tag = (p.tag ?? '').trim();
  const show = { transcript: true, timestamps: flag(p.timestamps, true), speakers: flag(p.speakers, true), languages: [] };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = q.trim();
    if (query.length < 2) {
      setStatus({ text: 'Type two or more characters.', error: false });
      return;
    }
    if (editor) return;
    const mine = ++asked.current;
    setStatus({ text: 'Searching…', error: false });
    try {
      const r = await api<{ hits: Hit[] }>('public/search', { query: { tag, q: query, limit: p.limit || undefined } });
      if (mine !== asked.current) return;
      setHits(r.hits);
      setStatus({ text: r.hits.length ? `${r.hits.length} ${r.hits.length === 1 ? 'result' : 'results'}. Choose one to hear it.` : 'Nothing was found.', error: false });
    } catch (err) {
      if (mine !== asked.current) return;
      setHits([]);
      setStatus({ text: message(err), error: true });
    }
  };

  const list = editor ? SAMPLE_HITS : hits;
  return (
    <Frame accent={p.accent} label="Search what was said">
      <form className={ui.row} role="search" onSubmit={submit}>
        <input className={ui.input} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={p.placeholder || 'Search what was said'} aria-label={p.placeholder || 'Search what was said'} maxLength={120} />
        <button type="submit" className={ui.button}>
          Search
        </button>
      </form>
      {editor && !tag && <Status text="Choose a tag in Settings." />}
      {!editor && !tag ? <Status text="This search is not set up yet." /> : <Status text={status.text} error={status.error} />}
      {list.length > 0 && (
        <ul className={ui.list} aria-label="Results">
          {list.map((h, i) => (
            <li key={`${h.transcription}-${h.sentence}-${i}`}>
              <button type="button" className={ui.item} aria-current={open?.key === i} onClick={() => !editor && setOpen({ hit: h, key: i })}>
                <span className={ui.muted}>{[h.title, clock(h.start)].filter(Boolean).join(' · ')}</span>
                <span>{h.text}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div className={ui.stage}>
          <TranscriptionPlayer key={`${open.hit.transcription}-${open.key}`} id={open.hit.transcription} start={open.hit.start} show={show} />
        </div>
      )}
    </Frame>
  );
}

export default element(Search, ['tag', 'limit', 'placeholder', 'timestamps', 'speakers', 'accent']);
