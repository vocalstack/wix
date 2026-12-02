import React, { useEffect, useMemo, useRef, useState } from 'react';
import { api, message, siteConfig, vsGet, voiceFormat, type Lang, type SiteConfig } from './core';
import Transcript, { type Line } from './Transcript';
import { useListen, type Translation } from './listen';
import { Status } from './Frame';
import { reconnecting, type Socket } from './socket';
import LiveAudio, { liveAudioSupported } from './live-audio';
import VoiceQueue from './voice-queue';
import ui from './ui.module.css';
import { transcriptionTitle } from '../shared/widgets';

export type Show = { transcript: boolean; timestamps: boolean; speakers: boolean; languages: string[]; details?: boolean };

type PlayerData = {
  transcriptionId: string;
  title: string;
  audioUrl: string;
  mediaUrl: string;
  video: boolean;
  mediaToken: string;
  labelled: boolean;
  names?: Record<string, string>;
  sentences: Line[];
  details?: { key: string; label: string; type: string; value: string }[];
};

function narrow(all: Lang[], wanted: string[]): Lang[] {
  return wanted.length ? all.filter((l) => wanted.includes(l.code)) : all;
}

function LanguagePicker({ langs, value, disabled, onChange }: { langs: Lang[]; value: string; disabled?: boolean; onChange: (v: string) => void }) {
  if (!langs.length) return null;
  return (
    <label className={ui.row}>
      <span className={ui.muted}>Language</span>
      <select className={ui.select} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        <option value="">Original</option>
        {langs.map((l) => (
          <option key={l.code} value={l.code}>
            {l.native}
          </option>
        ))}
      </select>
    </label>
  );
}

export function TranscriptionPlayer({ id, start, show, autoplay, controls = true, title = true }: { id: string; start?: number; show: Show; autoplay?: boolean; controls?: boolean; title?: boolean }) {
  const [data, setData] = useState<PlayerData | null>(null);
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [problem, setProblem] = useState('');
  const [media, setMedia] = useState<HTMLMediaElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    let on = true;
    setData(null);
    setProblem('');
    setFallback(false);
    Promise.all([api<PlayerData>('public/player', { query: { transcription: id } }), siteConfig().catch(() => null)])
      .then(([d, c]) => {
        if (!on) return;
        setData(d);
        setConfig(c);
      })
      .catch((e) => on && setProblem(message(e)));
    return () => {
      on = false;
    };
  }, [id]);

  useEffect(() => {
    if (!media || start === undefined || !Number.isFinite(start)) return;
    const go = () => {
      media.currentTime = start;
      if (autoplay !== false) media.play().catch(() => undefined);
    };
    if (media.readyState >= 1) go();
    else media.addEventListener('loadedmetadata', go, { once: true });
    return () => media.removeEventListener('loadedmetadata', go);
  }, [media, start, data]);

  const langs = useMemo(() => narrow(config?.listen ?? [], show.languages), [config, show.languages]);
  const listen = useListen({
    api: config?.api ?? '',
    auth: data?.mediaToken ? { media: data.mediaToken } : {},
    media,
    lines: data?.sentences ?? [],
    langs,
    translate: (lang) => api<Translation>('public/translation', { query: { transcription: id, lang } }),
  });

  if (problem) return <Status text={problem} error />;
  if (!data) return <Status text="Loading…" />;
  const useFile = Boolean(data.mediaUrl) && !fallback;
  const src = useFile ? data.mediaUrl : data.audioUrl;
  const hideAudio = !controls || (listen.voiced && !(useFile && data.video));
  const mediaProps = {
    ref: setMedia,
    className: ui.media,
    src,
    controls: true,
    preload: 'metadata' as const,
    hidden: hideAudio,
    onError: () => (useFile ? setFallback(true) : undefined),
  };

  return (
    <>
      {title && data.title && <p className={ui.title}>{data.title}</p>}
      {show.details !== false && (data.details?.length ?? 0) > 0 && (
        <dl className={ui.details}>
          {data.details!.map((d) => (
            <div key={d.key}>
              <dt>{d.label}</dt>
              <dd>{d.type === 'link' || d.key === 'externalUrl' ? /^https?:\/\//.test(d.value) ? <a href={d.value} target="_blank" rel="noopener noreferrer">{d.value}</a> : d.value : d.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {useFile && data.video ? <video {...mediaProps} playsInline /> : <audio {...mediaProps} />}
      {(langs.length > 0 || listen.voiced) && (
        <div className={ui.row}>
          <LanguagePicker langs={langs} value={listen.lang} disabled={listen.busy} onChange={listen.choose} />
          {listen.voiced && (
            <button type="button" className={ui.button} aria-pressed={listen.playing} onClick={listen.toggle}>
              {listen.playing ? 'Pause' : 'Play'}
            </button>
          )}
        </div>
      )}
      <Status text={listen.note} error={listen.error} />
      {show.transcript && (
        <Transcript
          lines={listen.lines}
          timestamps={show.timestamps}
          speakers={show.speakers && data.labelled}
          names={data.names}
          media={controls ? media : null}
          onPick={listen.onPick}
          spokenId={listen.spokenId}
        />
      )}
    </>
  );
}

type Share = { broadcastId?: string | null; transcriptionId?: string | null; transcription?: any; allowTranslate?: boolean; allowDownload?: boolean; name?: string };
type Raw = Line & { seqs?: number[]; translations?: Record<string, string>; status?: string };

function toLines(snap: any, lang = ''): Raw[] {
  const out: Raw[] = [];
  for (const s of snap?.sentences ?? []) {
    const text = String(s?.text ?? '').trim();
    if (s?.status === 'dropped' || s?.suppressed || !text) continue;
    out.push({ id: Number(s.sentenceId), start: Number(s.start ?? 0), end: Number(s.end ?? 0), speaker: Number(s.speaker ?? -1), text, seqs: (s.seqs ?? []).map(Number), translations: lang && s.translations?.[lang] ? { [lang]: String(s.translations[lang]) } : undefined });
  }
  return out;
}

function namesOf(snap: any): Record<string, string> {
  const out: Record<string, string> = {};
  for (const a of snap?.speakers ?? []) if (a && a.name && Number.isFinite(Number(a.speaker))) out[String(a.speaker)] = String(a.name);
  return out;
}

export function BroadcastPlayer({ code, show }: { code: string; show: Show }) {
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [share, setShare] = useState<Share | null>(null);
  const [status, setStatus] = useState({ text: 'Loading…', error: false });
  const [isLive, setIsLive] = useState(false);
  const [lastId, setLastId] = useState('');
  const [lastLines, setLastLines] = useState<Line[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [liveLines, setLiveLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState('');
  const [media, setMedia] = useState<HTMLMediaElement | null>(null);
  const [hearing, setHearing] = useState(false);
  const [liveLang, setLiveLang] = useState('');
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const ctl = useRef({ listener: null as Socket | null, events: null as Socket | null, audio: null as LiveAudio | null, raw: new Map<number, Raw>(), seg: new Map<number, Record<string, string>>(), lang: '', liveId: '' });

  const queue = useMemo(() => new VoiceQueue({ state: (s) => setVoicePlaying(s === 'playing' || s === 'waiting') }), []);

  const langs = useMemo(() => (share?.allowTranslate === false ? [] : narrow(config?.listen ?? [], show.languages)), [config, share, show.languages]);
  const base = config?.api ?? '';
  const auth = { shareCode: code };

  const listen = useListen({
    api: base,
    auth,
    media,
    lines: lastLines,
    langs,
    translate: async (lang) => {
      const snap = await vsGet(base, `/v1/transcriptions/${encodeURIComponent(lastId)}/transcript`, { shareCode: code, lang });
      const voice = Boolean(langs.find((l) => l.code === lang)?.voice);
      let clips = {};
      if (voice) {
        const rows = await vsGet<any[]>(base, `/v1/transcriptions/${encodeURIComponent(lastId)}/voice`, { shareCode: code, lang }).catch(() => []);
        const row = (Array.isArray(rows) ? rows : []).find((r) => r?.lang === lang && (r.voiceKey === '' || (r.chosenFor ?? []).length));
        if (row) clips = { parts: row.clipParts ?? {}, rev: row.clipRev ?? {} };
      }
      const sentences = toLines(snap, lang).map((s) => {
        const t = s.translations?.[lang];
        return { ...s, original: s.text, text: t ?? s.text, translated: Boolean(t) };
      });
      return { lang, transcriptionId: lastId, voice, clips, pending: Boolean(snap?.translationPending), sentences };
    },
  });

  const shownLine = (s: Raw): Line => {
    const lang = ctl.current.lang;
    if (!lang) return s;
    const own = s.translations?.[lang];
    if (own) return { ...s, text: own, words: undefined };
    const parts = (s.seqs ?? []).map((q) => ctl.current.seg.get(q)?.[lang]);
    return parts.length && parts.every(Boolean) ? { ...s, text: parts.join(' '), words: undefined } : s;
  };
  const renderLive = () => setLiveLines([...ctl.current.raw.values()].map(shownLine));

  useEffect(() => {
    let on = true;
    const c = ctl.current;

    const backlog = async (id: string) => {
      try {
        const snap = await vsGet(base, `/v1/transcriptions/${encodeURIComponent(id)}/transcript`, { shareCode: code, lang: c.lang || undefined });
        if (!on || c.liveId !== id) return;
        for (const s of toLines(snap, c.lang)) c.raw.set(s.id, { ...c.raw.get(s.id), ...s });
        setNames(namesOf(snap));
        renderLive();
      } catch {}
    };

    const goLive = (id: string) => {
      if (c.liveId === id && c.listener) return;
      c.liveId = id;
      c.raw.clear();
      c.seg.clear();
      c.listener?.close();
      c.audio?.stop();
      c.audio = null;
      setHearing(false);
      setIsLive(true);
      setLiveLines([]);
      setDraft('');
      listen.reset();
      setStatus({ text: 'Live now. The transcript follows as it is spoken.', error: false });
      const url = () => `${config!.socket}/v1/transcriptions/${encodeURIComponent(id)}/subscribe?role=listener&shareCode=${encodeURIComponent(code)}${c.lang ? `&lang=${encodeURIComponent(c.lang)}` : ''}`;
      const sock = reconnecting(url, {
        message: (f) => {
          switch (f.type) {
            case 'subscribe.ready':
            case 'subscribe.gap':
              backlog(id);
              if (c.audio) sock.send({ type: 'subscribe.update', audio: true });
              break;
            case 'transcript.sentence': {
              const s = f.sentence;
              const text = String(s?.text ?? '').trim();
              if (s?.status === 'dropped' || !text) c.raw.delete(Number(s?.sentenceId));
              else c.raw.set(Number(s.sentenceId), { id: Number(s.sentenceId), start: Number(s.start ?? 0), end: Number(s.end ?? 0), speaker: Number(s.speaker ?? -1), text, seqs: (s.seqs ?? []).map(Number), translations: s.translations ?? undefined });
              renderLive();
              break;
            }
            case 'transcript.draft':
              setDraft((f.segments ?? []).map((x: any) => x.text).join(' '));
              break;
            case 'transcript.translated':
              c.seg.set(Number(f.seq), { ...c.seg.get(Number(f.seq)), ...(f.translations ?? {}) });
              renderLive();
              break;
            case 'transcript.voice':
              if (f.lang === c.lang && (f.url || f.oggUrl || f.cafUrl)) {
                const fmt = voiceFormat();
                const direct = fmt === 'caf' ? f.cafUrl : f.oggUrl;
                const src = direct || `${base}${f.url}${String(f.url).includes('?') ? '&' : '?'}format=${fmt}&shareCode=${encodeURIComponent(code)}`;
                queue.push({ id: Number(f.sentenceId), src });
              }
              break;
            case 'recording.state':
              if (f.state === 'ended' || f.state === 'finalized') {
                setDraft('');
                setStatus({ text: 'The broadcast has ended.', error: false });
                c.audio?.stop();
                c.audio = null;
                setHearing(false);
              }
              break;
          }
        },
        binary: (d) => c.audio?.push(d),
        failed: () => setStatus({ text: 'This broadcast can’t be followed here any more.', error: true }),
      });
      c.listener = sock;
    };

    (async () => {
      if (!config) return;
      let sh: Share;
      try {
        sh = await vsGet<Share>(base, `/v1/shares/${encodeURIComponent(code)}`);
      } catch (e) {
        if (on) setStatus({ text: (e as any)?.status === 404 ? 'This broadcast is not available. Check its share link.' : message(e), error: true });
        return;
      }
      if (!on) return;
      setShare(sh);
      const t = sh.transcription;
      const tid = String(t?.id ?? sh.transcriptionId ?? '');
      if (tid && ['live', 'paused', 'pending'].includes(String(t?.state))) {
        goLive(tid);
      } else if (tid) {
        setIsLive(false);
        setLastId(tid);
        const named = transcriptionTitle(t);
        setStatus({ text: named ? `Last broadcast: ${named}` : 'Not live right now. Here is the last broadcast.', error: false });
        vsGet(base, `/v1/transcriptions/${encodeURIComponent(tid)}/transcript`, { shareCode: code })
          .then((snap) => {
            if (!on) return;
            setLastLines(toLines(snap));
            setNames(namesOf(snap));
          })
          .catch(() => undefined);
      } else {
        setStatus({ text: 'Not live right now. The transcript appears here when the broadcast starts.', error: false });
      }
      if (sh.broadcastId) {
        c.events = reconnecting(`${config.socket}/v1/broadcasts/${encodeURIComponent(sh.broadcastId)}/events?shareCode=${encodeURIComponent(code)}`, {
          message: (f) => {
            if (f.type === 'transcription.started' && f.transcriptionId) goLive(String(f.transcriptionId));
          },
        });
      }
    })();

    return () => {
      on = false;
      c.listener?.close();
      c.events?.close();
      c.audio?.stop();
      c.listener = c.events = null;
      c.audio = null;
      c.liveId = '';
      queue.destroy();
    };
  }, [config, code]);

  useEffect(() => {
    let on = true;
    siteConfig()
      .then((c) => on && setConfig(c))
      .catch((e) => on && setStatus({ text: message(e), error: true }));
    return () => {
      on = false;
    };
  }, []);

  const toggleHear = async () => {
    const c = ctl.current;
    if (c.audio) {
      c.audio.stop();
      c.audio = null;
      c.listener?.send({ type: 'subscribe.update', audio: false });
      setHearing(false);
      return;
    }
    queue.pause();
    const a = new LiveAudio();
    try {
      await a.start();
    } catch {
      setStatus({ text: 'This browser can’t play the live audio. The transcript still follows.', error: true });
      return;
    }
    c.audio = a;
    c.listener?.send({ type: 'subscribe.update', audio: true });
    setHearing(true);
  };

  const chooseLive = (lang: string) => {
    const c = ctl.current;
    c.lang = lang;
    setLiveLang(lang);
    c.listener?.send({ type: 'subscribe.update', lang: lang || null });
    renderLive();
    queue.stop();
    const l = langs.find((x) => x.code === lang);
    if (l?.voice) {
      queue.live();
      setVoiceNote(`Press Listen to hear it in ${l.native}.`);
    } else {
      setVoiceNote(lang ? `Reading in ${l?.native ?? lang}.` : '');
    }
  };

  const toggleVoice = () => {
    const c = ctl.current;
    if (queue.playing) {
      queue.pause();
      return;
    }
    if (c.audio) {
      c.audio.stop();
      c.audio = null;
      c.listener?.send({ type: 'subscribe.update', audio: false });
      setHearing(false);
    }
    queue.resume();
  };

  const liveVoiced = isLive && Boolean(langs.find((l) => l.code === liveLang)?.voice);
  const lastAudio = !isLive && lastId && share?.allowDownload !== false ? `${base}/v1/transcriptions/${encodeURIComponent(lastId)}/audio?kind=delivery&format=mp3&shareCode=${encodeURIComponent(code)}` : '';

  return (
    <>
      <div className={ui.row}>
        {isLive && <span className={ui.badge}>Live</span>}
        {share?.name && <span className={ui.title}>{share.name}</span>}
      </div>
      <Status text={status.text} error={status.error} />
      {lastAudio && <audio ref={setMedia} className={ui.media} src={lastAudio} controls preload="metadata" hidden={listen.voiced} />}
      <div className={ui.row}>
        {isLive && liveAudioSupported() && (
          <button type="button" className={`${ui.button} ${ui.ghost}`} aria-pressed={hearing} onClick={toggleHear}>
            {hearing ? 'Stop listening' : 'Listen live'}
          </button>
        )}
        {isLive ? (
          <LanguagePicker langs={langs} value={liveLang} onChange={chooseLive} />
        ) : (
          lastId && <LanguagePicker langs={langs} value={listen.lang} disabled={listen.busy} onChange={listen.choose} />
        )}
        {liveVoiced && (
          <button type="button" className={ui.button} aria-pressed={voicePlaying} onClick={toggleVoice}>
            {voicePlaying ? 'Pause' : 'Listen'}
          </button>
        )}
        {!isLive && listen.voiced && (
          <button type="button" className={ui.button} aria-pressed={listen.playing} onClick={listen.toggle}>
            {listen.playing ? 'Pause' : 'Play'}
          </button>
        )}
      </div>
      <Status text={isLive ? voiceNote : listen.note} error={!isLive && listen.error} />
      {show.transcript && (
        <Transcript
          lines={isLive ? liveLines : listen.lines}
          draft={isLive ? draft : ''}
          live={isLive}
          timestamps={show.timestamps}
          speakers={show.speakers}
          names={names}
          media={isLive ? null : media}
          onPick={isLive ? null : listen.onPick}
          spokenId={isLive ? null : listen.spokenId}
        />
      )}
    </>
  );
}
