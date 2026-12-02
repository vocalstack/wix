import { voiceFormat } from './core';

const AHEAD = 2;
const SKIP_AFTER_MS = 1200;

export type Clip = { id: number; src: string };
export type QueueState = 'playing' | 'waiting' | 'paused' | 'ended';

export type Reading = {
  api: string;
  transcriptionId: string;
  lang: string;
  sentences: { id: number }[];
  clips?: { parts?: Record<string, number>; rev?: Record<string, string> };
  auth: Record<string, string>;
};

export default class VoiceQueue {
  el: HTMLAudioElement;
  items: Clip[] = [];
  index = -1;
  finite = true;
  playingNow = false;
  starved = false;
  warm = new Map<string, HTMLAudioElement>();

  constructor(private on: { sentence?: (id: number | null) => void; state?: (s: QueueState) => void } = {}) {
    this.el = new window.Audio();
    this.el.preload = 'auto';
    this.el.addEventListener('ended', () => this.next());
    this.el.addEventListener('playing', () => this.on.state?.('playing'));
    this.el.addEventListener('waiting', () => this.on.state?.('waiting'));
    this.el.addEventListener('error', () => {
      if (this.playingNow && this.el.getAttribute('src')) setTimeout(() => this.next(), SKIP_AFTER_MS);
    });
  }

  load({ api, transcriptionId, lang, sentences, clips = {}, auth }: Reading): void {
    this.stop();
    this.finite = true;
    const format = voiceFormat();
    this.items = sentences.flatMap((s) => {
      const parts = Math.max(1, Number(clips.parts?.[s.id] ?? 1) || 1);
      return Array.from({ length: parts }, (_, part) => {
        const q = new URLSearchParams({ lang, format, ...auth });
        if (part > 0) q.set('part', String(part));
        if (clips.rev?.[s.id]) q.set('v', clips.rev[s.id]);
        return { id: s.id, src: `${api}/v1/transcriptions/${encodeURIComponent(transcriptionId)}/voice/${s.id}?${q}` };
      });
    });
  }

  live(): void {
    this.stop();
    this.finite = false;
    this.items = [];
  }

  push(clip: Clip): void {
    this.items.push(clip);
    if (this.playingNow && this.starved) {
      this.starved = false;
      this.go(this.index + 1);
    }
  }

  playFrom(id: number | null = null): void {
    const at = id === null ? 0 : this.items.findIndex((i) => i.id === id);
    this.playingNow = true;
    this.go(Math.max(0, at));
  }

  resume(): void {
    if (this.index < 0) {
      if (!this.finite && !this.items.length) {
        this.playingNow = true;
        this.starved = true;
        this.on.state?.('waiting');
        return;
      }
      this.playFrom();
      return;
    }
    this.playingNow = true;
    this.el.play().catch(() => undefined);
    this.on.state?.('playing');
  }

  pause(): void {
    this.playingNow = false;
    this.el.pause();
    this.on.state?.('paused');
  }

  get playing(): boolean {
    return this.playingNow;
  }

  get current(): number | null {
    return this.items[this.index]?.id ?? null;
  }

  stop(): void {
    this.playingNow = false;
    this.starved = false;
    this.el.pause();
    this.el.removeAttribute('src');
    this.index = -1;
    this.warm.clear();
    this.on.sentence?.(null);
  }

  next(): void {
    if (!this.playingNow) return;
    if (this.index + 1 >= this.items.length) {
      if (this.finite) {
        this.playingNow = false;
        this.on.sentence?.(null);
        this.on.state?.('ended');
      } else {
        this.starved = true;
      }
      return;
    }
    this.go(this.index + 1);
  }

  go(index: number): void {
    const item = this.items[index];
    if (!item) return;
    const previous = this.items[this.index]?.id;
    this.index = index;
    this.el.src = item.src;
    this.el.play().catch(() => undefined);
    if (item.id !== previous) this.on.sentence?.(item.id);
    this.on.state?.('waiting');
    for (let i = index + 1; i <= index + AHEAD && i < this.items.length; i++) {
      const src = this.items[i].src;
      if (!this.warm.has(src)) {
        const ahead = new window.Audio();
        ahead.preload = 'auto';
        ahead.src = src;
        this.warm.set(src, ahead);
      }
    }
    if (this.warm.size > 12) [...this.warm.keys()].slice(0, this.warm.size - 12).forEach((k) => this.warm.delete(k));
  }

  destroy(): void {
    this.stop();
    this.items = [];
  }
}
