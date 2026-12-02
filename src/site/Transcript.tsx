import React, { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { clock } from './core';
import { everyFrame, reducedMotion, wordIndexAt } from './media';
import ui from './ui.module.css';

export type Line = { id: number; start: number; end: number; speaker: number; text: string; words?: [number, number, string][] };

type Props = {
  lines: Line[];
  draft?: string;
  timestamps?: boolean;
  speakers?: boolean;
  names?: Record<string, string>;
  live?: boolean;
  media?: HTMLMediaElement | null;
  spokenId?: number | null;
  onPick?: ((id: number) => void) | null;
  label?: string;
  className?: string;
};

const PAUSE = 2.5;

type Node = { el: HTMLElement; start: number; end: number; words: { el: HTMLElement; start: number }[]; starts: number[] };

function keepInView(box: HTMLElement, el: HTMLElement): void {
  if (box.scrollHeight <= box.clientHeight + 2) return;
  const top = el.offsetTop - box.offsetTop;
  const bottom = top + el.offsetHeight;
  if (top < box.scrollTop || bottom > box.scrollTop + box.clientHeight) {
    const to = Math.max(0, top - box.clientHeight / 3);
    if (reducedMotion()) box.scrollTop = to;
    else box.scrollTo({ top: to, behavior: 'smooth' });
  }
}

export default function Transcript({ lines, draft = '', timestamps = true, speakers = true, names = {}, live = false, media = null, spokenId = null, onPick = null, label = 'Transcript', className = '' }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const nodes = useRef<Node[] | null>(null);
  const current = useRef<{ s: Node | null; w: HTMLElement | null }>({ s: null, w: null });
  const pick = useRef(onPick);
  pick.current = onPick;

  const paragraphs = useMemo(() => {
    const sorted = [...lines].sort((a, b) => a.start - b.start);
    const labelled = speakers && new Set(sorted.filter((s) => s.speaker >= 0).map((s) => s.speaker)).size > 1;
    const out: { key: string; speaker: string; start: number; lines: Line[] }[] = [];
    let prev: Line | null = null;
    for (const s of sorted) {
      if (!prev || s.speaker !== prev.speaker || s.start - prev.end > PAUSE) {
        const named = labelled && s.speaker >= 0 && (!prev || s.speaker !== prev.speaker);
        out.push({ key: `${s.id}`, speaker: named ? names[String(s.speaker)] || `Speaker ${s.speaker + 1}` : '', start: s.start, lines: [] });
      }
      out[out.length - 1].lines.push(s);
      prev = s;
    }
    return out;
  }, [lines, speakers, names]);

  const light = (s: Node | null, w: HTMLElement | null) => {
    const cur = current.current;
    if (cur.s !== s) {
      cur.s?.el.removeAttribute('data-current');
      s?.el.setAttribute('data-current', '');
      if (s && box.current) keepInView(box.current, s.el);
      cur.s = s;
    }
    if (cur.w !== w) {
      cur.w?.removeAttribute('data-current');
      w?.setAttribute('data-current', '');
      cur.w = w;
    }
  };

  const highlight = (time: number) => {
    if (!box.current) return;
    nodes.current ??= [...box.current.querySelectorAll<HTMLElement>('[data-sentence]')].map((el) => {
      const words = [...el.querySelectorAll<HTMLElement>('[data-word]')].map((w) => ({ el: w, start: Number(w.dataset.start) }));
      return { el, start: Number(el.dataset.start), end: Number(el.dataset.end), words, starts: words.map((w) => w.start) };
    });
    const cur = current.current.s;
    const next = cur && time >= cur.start && time < cur.end ? cur : nodes.current.find((n) => time >= n.start && time < n.end) ?? null;
    const word = next?.words.length ? next.words[wordIndexAt(next.starts, time)]?.el ?? null : null;
    light(next, word);
  };

  useLayoutEffect(() => {
    nodes.current = null;
    current.current = { s: null, w: null };
    const el = box.current;
    if (!el) return;
    if (onPick) {
      if (spokenId !== null) {
        const s = el.querySelector<HTMLElement>(`[data-sentence][data-id="${spokenId}"]`);
        light(s ? { el: s, start: 0, end: 0, words: [], starts: [] } : null, null);
      }
    } else if (media && (media.currentTime > 0 || !media.paused)) {
      highlight(media.currentTime);
    }
    if (live && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTop = el.scrollHeight;
  });

  useEffect(() => {
    if (!media || onPick) return;
    return everyFrame(media, highlight);
  }, [media, onPick]);

  const click = (event: React.MouseEvent) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-start]');
    if (!target || !box.current?.contains(target)) return;
    if (pick.current) {
      const s = target.closest<HTMLElement>('[data-sentence]') ?? target.parentElement?.querySelector<HTMLElement>('[data-sentence]');
      if (s) pick.current(Number(s.dataset.id));
      return;
    }
    if (!media) return;
    media.currentTime = Number(target.dataset.start);
    media.play?.().catch(() => undefined);
  };

  const linked = Boolean(media || onPick);
  if (!lines.length && !draft) return null;
  return (
    <div ref={box} className={`${ui.transcript} ${linked ? ui.linked : ''} ${className}`} onClick={click} role="region" aria-label={label} tabIndex={0}>
      {paragraphs.map((p) => (
        <p key={p.key} className={ui.paragraph}>
          {p.speaker && <span className={ui.speaker}>{p.speaker}</span>}
          {timestamps && (
            <button type="button" className={ui.time} data-start={p.start} disabled={!linked} aria-label={`Play from ${clock(p.start)}`}>
              {clock(p.start)}
            </button>
          )}
          {p.lines.map((s) => (
            <React.Fragment key={s.id}>
              <span className={ui.sentence} data-sentence="" data-id={s.id} data-start={s.start} data-end={s.end}>
                {s.words?.length
                  ? s.words.map((w, i) => (
                      <React.Fragment key={i}>
                        {i > 0 && ' '}
                        <span className={ui.word} data-word="" data-start={w[0]}>
                          {w[2]}
                        </span>
                      </React.Fragment>
                    ))
                  : s.text}
              </span>{' '}
            </React.Fragment>
          ))}
        </p>
      ))}
      {draft && <p className={ui.draft}>{draft}</p>}
    </div>
  );
}
