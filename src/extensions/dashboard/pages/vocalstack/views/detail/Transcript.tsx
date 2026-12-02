import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, IconButton, Input, Text, TextButton } from '@wix/design-system';
import { Confirm, Edit, X } from '@wix/wix-ui-icons-common/lazy';
import { api, errorMessage, seg, vs } from '../../lib/client';
import { clock } from '../../lib/format';
import { ErrorBox, Muted, Spinner, Stack } from '../../ui';

export type Word = { start: number; end: number; text: string };
export type Segment = { seq: number; start: number; end: number; text: string; settled: boolean; corrected?: boolean; words?: Word[] };
export type Sentence = { sentenceId: number; start: number; end: number; text: string; speaker: number; seqs: number[]; status?: string; suppressed?: boolean; unclear?: boolean };
export type Appearance = { speaker: number; number?: number | null; name: string };
export type Snapshot = { sentences: Sentence[]; segments: Segment[]; speakers: Appearance[]; speakerLabels?: 'auto' | 'on' | 'off' | null; state: string };

export type MediaLinks = { audio: string; video: string; voice: string };

export function useMedia(transcriptionId: string, enabled: boolean): { links: MediaLinks | null; error: string } {
  const [links, setLinks] = useState<MediaLinks | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setLinks(null);
    setError('');
    if (!enabled) return;
    let live = true;
    api<MediaLinks>('owner/player', { query: { transcriptionId } }).then(
      (r) => live && setLinks(r),
      (e) => live && setError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [transcriptionId, enabled]);
  return { links, error };
}

export const Player = forwardRef<HTMLMediaElement, { src: string; video?: boolean; onTime?: (t: number) => void }>(function Player({ src, video, onTime }, ref) {
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const follow = (el: HTMLMediaElement) => {
    cancelAnimationFrame(frame.current);
    const loop = () => {
      onTime?.(el.currentTime);
      if (!el.paused && !el.ended) frame.current = requestAnimationFrame(loop);
    };
    loop();
  };
  const common = {
    controls: true,
    preload: 'metadata' as const,
    src,
    onPlay: (e: React.SyntheticEvent<HTMLMediaElement>) => follow(e.currentTarget),
    onSeeked: (e: React.SyntheticEvent<HTMLMediaElement>) => onTime?.(e.currentTarget.currentTime),
    onTimeUpdate: (e: React.SyntheticEvent<HTMLMediaElement>) => onTime?.(e.currentTarget.currentTime),
  };
  if (video) return <video ref={ref as React.Ref<HTMLVideoElement>} {...common} style={{ width: '100%', maxHeight: 360, borderRadius: 8, background: 'var(--wds-color-black, #000)' }} />;
  return <audio ref={ref as React.Ref<HTMLAudioElement>} {...common} style={{ width: '100%' }} />;
});

export function wordsOf(snap: Snapshot | null): Record<number, Word[]> {
  const bySeq = new Map((snap?.segments ?? []).map((g) => [g.seq, g.words ?? []]));
  const squash = (t: string) => t.replace(/\s+/g, ' ').trim();
  const out: Record<number, Word[]> = {};
  for (const s of snap?.sentences ?? []) {
    const words = (s.seqs ?? [])
      .flatMap((q) => bySeq.get(q) ?? [])
      .filter((w) => String(w.text ?? '').trim() && (w.start + w.end) / 2 >= s.start && (w.start + w.end) / 2 <= s.end)
      .map((w) => ({ start: w.start, end: w.end, text: String(w.text).trim() }));
    if (words.length && squash(words.map((w) => w.text).join(' ')) === squash(s.text)) out[s.sentenceId] = words;
  }
  return out;
}

function groups(sentences: Sentence[]): Sentence[][] {
  const out: Sentence[][] = [];
  let prev: Sentence | null = null;
  for (const s of sentences) {
    if (!prev || s.speaker !== prev.speaker || s.start - prev.end > 2.5) out.push([]);
    out[out.length - 1].push(s);
    prev = s;
  }
  return out;
}

function SpeakerName({ appearance, index, onRename }: { appearance?: Appearance; index: number; onRename?: (a: Appearance, name: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(appearance?.name ?? '');
  const [busy, setBusy] = useState(false);
  const label = appearance?.name || `Speaker ${appearance?.number ?? index + 1}`;
  if (!editing || !onRename || !appearance) {
    return (
      <Box gap="SP1" verticalAlign="middle">
        <Text size="small" weight="bold">
          {label}
        </Text>
        {onRename && appearance && (
          <IconButton size="tiny" priority="tertiary" ariaLabel="Name this speaker" onClick={() => (setValue(appearance.name ?? ''), setEditing(true))}>
            <Edit />
          </IconButton>
        )}
      </Box>
    );
  }
  const save = async () => {
    setBusy(true);
    try {
      await onRename(appearance, value.trim());
      setEditing(false);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box gap="SP1" verticalAlign="middle">
      <Box width="180px">
        <Input size="small" value={value} autoFocus onChange={(e) => setValue(e.target.value)} onEnterPressed={save} onEscapePressed={() => setEditing(false)} placeholder={`Speaker ${appearance.number ?? index + 1}`} />
      </Box>
      <IconButton size="tiny" ariaLabel="Save the name" disabled={busy} onClick={save}>
        <Confirm />
      </IconButton>
      <IconButton size="tiny" priority="tertiary" ariaLabel="Cancel" onClick={() => setEditing(false)}>
        <X />
      </IconButton>
    </Box>
  );
}

function wordAt(words: Word[], t: number): number {
  for (let i = words.length - 1; i >= 0; i--) if (t >= words[i].start) return i;
  return -1;
}

export function TranscriptView({ transcriptionId, lang, playable, video, canName = true, resync }: { transcriptionId: string; lang?: string; playable: boolean; video?: boolean; canName?: boolean; resync?: boolean }) {
  const media = useRef<HTMLMediaElement>(null);
  const [time, setTime] = useState(0);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [translated, setTranslated] = useState<Record<string, string> | null>(null);
  const [error, setError] = useState('');
  const { links, error: mediaError } = useMedia(transcriptionId, playable);
  const current = useRef<HTMLSpanElement>(null);

  const load = useCallback(async () => {
    setError('');
    try {
      setSnap(await vs<Snapshot>(`transcriptions/${seg(transcriptionId)}/transcript`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [transcriptionId]);

  useEffect(() => {
    setSnap(null);
    void load();
  }, [load]);

  useEffect(() => {
    setTranslated(null);
    if (!lang) return;
    let live = true;
    vs<{ translations: Record<string, string> }>(`transcriptions/${seg(transcriptionId)}/translation`, { query: { lang } }).then(
      (r) => live && setTranslated(r?.translations ?? {}),
      (e) => live && setError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [transcriptionId, lang]);

  const sentences = useMemo(() => (snap?.sentences ?? []).filter((s) => s.status !== 'dropped' && !s.suppressed && String(s.text ?? '').trim()), [snap]);
  const words = useMemo(() => (lang ? {} : wordsOf(snap)), [snap, lang]);
  const byIdx = useMemo(() => new Map((snap?.speakers ?? []).map((a) => [a.speaker, a])), [snap]);
  const speakerCount = new Set(sentences.map((s) => s.speaker)).size;
  const labels = snap?.speakerLabels ?? 'auto';
  const labelled = labels === 'on' || (labels !== 'off' && speakerCount > 1);
  const activeId = sentences.find((s) => time >= s.start && time < s.end)?.sentenceId;

  useEffect(() => {
    current.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, [activeId]);

  const seek = (t: number) => {
    const el = media.current;
    if (!el) return;
    el.currentTime = t;
    void el.play?.().catch(() => undefined);
  };

  const rename = async (a: Appearance, name: string) => {
    try {
      await vs(`transcriptions/${seg(transcriptionId)}/appearances/${a.number ?? a.speaker + 1}`, { method: 'PUT', body: { name: name || null }, resync: resync ? transcriptionId : undefined });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Stack gap="SP3">
      {playable && links && <Player ref={media} src={video ? links.video : links.audio} video={video} onTime={setTime} />}
      {playable && !links && !mediaError && <Spinner />}
      {mediaError && <Muted>{mediaError}</Muted>}
      <ErrorBox error={error} onClose={() => setError('')} />
      {!snap && !error && <Spinner />}
      {snap && sentences.length === 0 && <Muted>No transcript yet.</Muted>}
      {lang && translated === null && sentences.length > 0 && <Muted>Translating…</Muted>}
      <Box direction="vertical" gap="SP4" maxHeight="560px" overflowY="auto">
        {groups(sentences).map((g) => {
          const first = g[0];
          return (
            <Box key={first.sentenceId} direction="vertical" gap="SP1">
              <Box gap="SP2" verticalAlign="middle">
                <TextButton size="tiny" skin="dark" onClick={() => seek(first.start)} disabled={!links}>
                  {clock(first.start)}
                </TextButton>
                {labelled && first.speaker >= 0 && <SpeakerName appearance={byIdx.get(first.speaker)} index={first.speaker} onRename={canName && !lang ? rename : undefined} />}
              </Box>
              <Text>
                {g.map((s) => {
                  const active = s.sentenceId === activeId;
                  const ws = words[s.sentenceId];
                  const wi = active && ws ? wordAt(ws, time) : -1;
                  const text = lang ? translated?.[String(s.sentenceId)] ?? s.text : s.text;
                  return (
                    <span
                      key={s.sentenceId}
                      ref={active ? current : undefined}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => seek(Number((e.target as HTMLElement).dataset?.start ?? s.start))}
                      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), seek(s.start))}
                      style={{ cursor: links ? 'pointer' : 'default', background: active ? 'var(--wds-color-fill-standard-selected, #e7f0ff)' : undefined, borderRadius: 4 }}
                    >
                      {ws && !lang
                        ? ws.map((w, i) => (
                            <span key={i} data-start={w.start} style={i === wi ? { textDecoration: 'underline', textDecorationThickness: 2 } : undefined}>
                              {w.text}{' '}
                            </span>
                          ))
                        : `${text} `}
                    </span>
                  );
                })}
              </Text>
            </Box>
          );
        })}
      </Box>
    </Stack>
  );
}
