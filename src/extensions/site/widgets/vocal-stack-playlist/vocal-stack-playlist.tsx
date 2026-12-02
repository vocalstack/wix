import React, { useEffect, useState } from 'react';
import { element } from '../../../../site/element';
import { Frame, Status, useEditor } from '../../../../site/Frame';
import { TranscriptionPlayer } from '../../../../site/Player';
import { api, clock, flag, message } from '../../../../site/core';
import ui from '../../../../site/ui.module.css';

type Props = { tag?: string; limit?: string; transcript?: string; timestamps?: string; speakers?: string; accent?: string };
type Item = { id: string; title: string; duration: number; date: string };

const SAMPLE: Item[] = [
  { id: 'a', title: 'Episode 3: Starting out', duration: 1834, date: '' },
  { id: 'b', title: 'Episode 2: The first year', duration: 2410, date: '' },
  { id: 'c', title: 'Episode 1: Hello', duration: 905, date: '' },
];

function Playlist(p: Props) {
  const editor = useEditor();
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState({ text: '', error: false });
  const [open, setOpen] = useState<{ id: string; play: boolean } | null>(null);
  const tag = (p.tag ?? '').trim();
  const show = { transcript: flag(p.transcript, true), timestamps: flag(p.timestamps, true), speakers: flag(p.speakers, true), languages: [] };

  useEffect(() => {
    if (editor !== false || !tag) return;
    let on = true;
    setStatus({ text: 'Loading…', error: false });
    api<{ items: Item[] }>('public/playlist', { query: { tag, limit: p.limit || undefined } })
      .then((r) => {
        if (!on) return;
        setItems(r.items);
        setStatus({ text: r.items.length ? '' : 'Nothing here yet.', error: false });
        if (r.items[0]) setOpen({ id: r.items[0].id, play: false });
      })
      .catch((e) => on && setStatus({ text: message(e), error: true }));
    return () => {
      on = false;
    };
  }, [editor, tag, p.limit]);

  const list = editor ? SAMPLE : items;
  const date = (d: string) => {
    const t = d ? new Date(d) : null;
    return t && !Number.isNaN(t.getTime()) ? t.toLocaleDateString() : '';
  };
  return (
    <Frame accent={p.accent} label="Playlist">
      {editor && !tag && <Status text="Choose a tag in Settings." />}
      {!editor && !tag ? <Status text="This playlist is not set up yet." /> : <Status text={status.text} error={status.error} />}
      {open && !editor && (
        <div className={ui.stage}>
          <TranscriptionPlayer key={open.id} id={open.id} start={open.play ? 0 : undefined} show={show} />
        </div>
      )}
      {list.length > 0 && (
        <ul className={ui.list} aria-label="Playlist">
          {list.map((it) => (
            <li key={it.id}>
              <button type="button" className={ui.item} aria-current={open?.id === it.id} onClick={() => !editor && setOpen({ id: it.id, play: true })}>
                <span>{it.title || 'Untitled'}</span>
                <span className={ui.muted}>{[date(it.date), it.duration ? clock(it.duration) : ''].filter(Boolean).join(' · ')}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Frame>
  );
}

export default element(Playlist, ['tag', 'limit', 'transcript', 'timestamps', 'speakers', 'accent']);
