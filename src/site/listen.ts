import { useEffect, useMemo, useRef, useState } from 'react';
import { sleep, message, type Lang } from './core';
import VoiceQueue, { type QueueState } from './voice-queue';
import type { Line } from './Transcript';

export type Translation = {
  lang: string;
  transcriptionId: string;
  voice: boolean;
  clips: { parts?: Record<string, number>; rev?: Record<string, string> };
  pending: boolean;
  sentences: (Line & { original: string; translated: boolean })[];
};

type Options = {
  api: string;
  auth: Record<string, string>;
  media: HTMLMediaElement | null;
  lines: Line[];
  langs: Lang[];
  translate: (lang: string) => Promise<Translation>;
};

export function useListen({ api, auth, media, lines, langs, translate }: Options) {
  const [lang, setLang] = useState('');
  const [shown, setShown] = useState<Line[] | null>(null);
  const [voiced, setVoiced] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [spokenId, setSpokenId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  const live = useRef({ media, lines });
  live.current = { media, lines };

  const queue = useMemo(
    () =>
      new VoiceQueue({
        sentence: (id) => setSpokenId(id),
        state: (s: QueueState) => {
          setPlaying(s === 'playing' || s === 'waiting');
          if (s === 'ended') setNote('The end.');
        },
      }),
    [],
  );
  useEffect(() => () => queue.destroy(), [queue]);

  const name = (code: string) => langs.find((l) => l.code === code)?.native || code.toUpperCase();

  const lineAt = (list: Line[]): number | null => {
    const m = live.current.media;
    if (!m || !list.length || (m.paused && m.currentTime === 0)) return null;
    const t = m.currentTime;
    const hit = list.find((s) => t >= s.start && t < s.end) || [...list].reverse().find((s) => s.start <= t);
    return hit ? hit.id : null;
  };

  const original = () => {
    const spoken = queue.current;
    const was = queue.playing;
    queue.stop();
    setVoiced(false);
    setShown(null);
    setNote('');
    setError(false);
    const m = live.current.media;
    const s = live.current.lines.find((x) => x.id === spoken);
    if (m && s) {
      m.currentTime = s.start;
      if (was) m.play().catch(() => undefined);
    }
  };

  const choose = async (code: string) => {
    const mine = ++asked.current;
    setLang(code);
    if (!code) {
      original();
      return;
    }
    const m = live.current.media;
    const wasPlaying = Boolean(m && !m.paused);
    setError(false);
    setNote(`Translating into ${name(code)}…`);
    setBusy(true);
    let data: Translation;
    try {
      data = await translate(code);
      for (let i = 0; data.pending && i < 3 && mine === asked.current; i++) {
        setShown(data.sentences);
        await sleep(2500);
        data = await translate(code);
      }
    } catch (e) {
      if (mine === asked.current) {
        setNote(message(e));
        setError(true);
        setLang('');
        setShown(null);
      }
      return;
    } finally {
      if (mine === asked.current) setBusy(false);
    }
    if (mine !== asked.current) return;
    const from = lineAt(live.current.lines);
    setShown(data.sentences);
    if (!data.voice) {
      queue.stop();
      setVoiced(false);
      setNote(`Reading in ${name(code)}. There is no voice for it yet, so you hear the original.`);
    } else {
      queue.load({ api, transcriptionId: data.transcriptionId, lang: code, sentences: data.sentences, clips: data.clips, auth });
      m?.pause();
      setVoiced(true);
      setNote(`Listening in ${name(code)}. Press Play, or choose a line to start there.`);
      if (wasPlaying) queue.playFrom(from);
    }
    if (data.pending) setNote((n) => `${n} Some lines are still being translated.`);
  };

  return {
    lang,
    choose,
    busy,
    lines: shown ?? lines,
    voiced,
    playing,
    spokenId: voiced ? spokenId : null,
    onPick: voiced ? (id: number) => queue.playFrom(id) : null,
    toggle: () => (queue.playing ? queue.pause() : queue.resume()),
    note,
    error,
    reset: () => {
      asked.current++;
      queue.stop();
      setLang('');
      setShown(null);
      setVoiced(false);
      setNote('');
    },
  };
}
