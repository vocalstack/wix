import { useEffect, useRef, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { Badge, Box, Button, Card, LinearProgressBar, Text } from '@wix/design-system';
import { capture, type Capturer } from '../lib/capture';
import { errorMessage, seg, vs } from '../lib/client';
import { clock } from '../lib/format';
import { Publisher, type LiveSentence } from '../lib/publisher';
import { ErrorBox, Muted, Stack } from '../ui';

const RETRIES = 7;

type State = 'warming' | 'recording' | 'reconnecting' | 'stopping' | 'done';

const LABELS: Record<State, string> = {
  warming: 'Getting ready… you can start speaking.',
  recording: 'Recording',
  reconnecting: 'Connection lost. Reconnecting…',
  stopping: 'Finishing the transcript…',
  done: 'Done',
};

function useLeaveWarning(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const { remove } = dashboard.onBeforeUnload((e) => e.preventDefault());
    return remove;
  }, [on]);
}

function Lines({ sentences, draft, empty }: { sentences: { sentenceId: number; text: string }[]; draft?: string; empty: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => end.current?.scrollIntoView({ block: 'nearest' }), [sentences.length, draft]);
  return (
    <Box direction="vertical" gap="SP2" maxHeight="360px" overflowY="auto" padding="SP3" border="1px solid" borderColor="D60" borderRadius="8px">
      {sentences.length === 0 && !draft && <Muted>{empty}</Muted>}
      {sentences.map((s) => (
        <Text key={s.sentenceId}>{s.text}</Text>
      ))}
      {draft && <Muted>{draft}</Muted>}
      <div ref={end} />
    </Box>
  );
}

export function LiveRecorder({ stream, transcriptionId, streamUrl, onFinished, pausable = false }: { stream: MediaStream; transcriptionId: string; streamUrl: string; onFinished: () => void; pausable?: boolean }) {
  const [state, setState] = useState<State>('warming');
  const [sentences, setSentences] = useState<LiveSentence[]>([]);
  const [draft, setDraft] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState('');
  const [paused, setPaused] = useState(false);
  const [pausing, setPausing] = useState(false);
  const publisher = useRef<Publisher | null>(null);
  const capturer = useRef<Capturer | null>(null);
  const stateRef = useRef<State>(state);
  stateRef.current = state;
  const pausedRef = useRef(false);
  useLeaveWarning(state !== 'done');

  const stop = async () => {
    if (['stopping', 'done'].includes(stateRef.current)) return;
    setState('stopping');
    capturer.current?.stop();
    capturer.current = null;
    stream.getTracks().forEach((t) => t.stop());
    try {
      await publisher.current?.finish();
    } catch (e) {
      setError(errorMessage(e));
    }
    setDraft('');
    setState('done');
    onFinished();
  };

  useEffect(() => {
    const started = performance.now();
    const tick = setInterval(() => setElapsed((performance.now() - started) / 1000), 500);
    const reconnect = async () => {
      setState('reconnecting');
      for (let attempt = 0; attempt < RETRIES; attempt++) {
        await new Promise((r) => setTimeout(r, Math.min(15000, 1000 * 2 ** attempt)));
        if (stateRef.current !== 'reconnecting') return;
        try {
          const grant = await vs<{ streamUrl?: string }>(`transcriptions/${seg(transcriptionId)}/publish-token`, { method: 'POST', body: { takeover: true } });
          if (grant.streamUrl) {
            publisher.current?.connect(grant.streamUrl);
            setState('warming');
            return;
          }
        } catch {
          continue;
        }
      }
      setError('The connection was lost. What was recorded so far is kept.');
      setState('done');
    };
    const pub = new Publisher({
      ready: () => setState((s) => (s === 'stopping' ? s : 'recording')),
      sentence: (s) =>
        setSentences((list) => {
          const rest = list.filter((x) => x.sentenceId !== s.sentenceId);
          return s.status === 'dropped' ? rest : [...rest, s].sort((a, b) => a.start - b.start);
        }),
      draft: setDraft,
      done: (reason) => {
        if (reason === 'max_duration') setError('The recording reached its time limit.');
      },
      error: (frame) => setError(frame.message || 'The recording failed.'),
      dropped: () => {
        if (['warming', 'recording'].includes(stateRef.current)) void reconnect();
      },
    });
    publisher.current = pub;
    capture(stream, {
      chunk: (samples) => {
        if (!pausedRef.current) pub.send(samples);
      },
      level: (l) => setLevel(Math.min(1, l * 1.6)),
      ended: () => void stop(),
    }).then(
      (c) => {
        capturer.current = c;
        pub.connect(streamUrl);
      },
      () => {
        setError('This browser can’t record audio here.');
        setState('done');
      },
    );
    return () => {
      clearInterval(tick);
      capturer.current?.stop();
      capturer.current = null;
      stream.getTracks().forEach((t) => t.stop());
      pub.close();
    };
  }, []);

  const togglePause = async () => {
    setPausing(true);
    try {
      const next = !pausedRef.current;
      await vs(`transcriptions/${seg(transcriptionId)}/${next ? 'pause' : 'resume'}`, { method: 'POST' });
      pausedRef.current = next;
      setPaused(next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPausing(false);
    }
  };

  return (
    <Stack gap="SP3">
      <Box gap="SP3" verticalAlign="middle">
        <Badge size="small" skin={state === 'recording' && !paused ? 'danger' : 'neutral'} uppercase={false}>
          {paused && state === 'recording' ? 'Paused' : LABELS[state]}
        </Badge>
        <Text size="small">{clock(elapsed)}</Text>
        <Box width="120px">
          <LinearProgressBar value={Math.round(level * 100)} />
        </Box>
        <Box marginLeft="auto" gap="SP2">
          {pausable && (
            <Button priority="secondary" onClick={togglePause} disabled={pausing || !['recording', 'warming'].includes(state)}>
              {paused ? 'Resume' : 'Pause'}
            </Button>
          )}
          <Button skin="destructive" onClick={() => void stop()} disabled={['stopping', 'done'].includes(state)}>
            {state === 'stopping' ? 'Stopping…' : 'Stop'}
          </Button>
        </Box>
      </Box>
      <ErrorBox error={error} />
      <Lines sentences={sentences} draft={draft} empty="The transcript appears here as you speak." />
    </Stack>
  );
}

export function PulledStream({ transcriptionId, onFinished }: { transcriptionId: string; onFinished: () => void }) {
  const [t, setT] = useState<{ state: string; ingest?: { state: string } | null } | null>(null);
  const [sentences, setSentences] = useState<{ sentenceId: number; text: string; status?: string }[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const started = useRef(Date.now());
  const [, tick] = useState(0);
  useLeaveWarning(false);

  useEffect(() => {
    let live = true;
    const poll = async () => {
      try {
        const [r, tr] = await Promise.all([vs(`transcriptions/${seg(transcriptionId)}`), vs(`transcriptions/${seg(transcriptionId)}/transcript`)]);
        if (!live) return;
        setT(r);
        setSentences((tr?.sentences ?? []).filter((s: { status?: string; text?: string }) => s.status !== 'dropped' && s.text?.trim()));
        if (['ended', 'finalized'].includes(r?.state)) onFinished();
      } catch {
        return;
      }
    };
    void poll();
    const timer = setInterval(poll, 2500);
    const clockTimer = setInterval(() => tick((n) => n + 1), 1000);
    return () => {
      live = false;
      clearInterval(timer);
      clearInterval(clockTimer);
    };
  }, [transcriptionId]);

  const act = async (what: 'pause' | 'resume' | 'stop') => {
    setBusy(what);
    setError('');
    try {
      if (what === 'stop') {
        if (t?.state === 'live') await vs(`transcriptions/${seg(transcriptionId)}/pause`, { method: 'POST' });
        await vs(`transcriptions/${seg(transcriptionId)}/stop`, { method: 'POST', body: { reason: 'Stopped from the Wix dashboard' } });
        onFinished();
        return;
      }
      setT(await vs(`transcriptions/${seg(transcriptionId)}/${what}`, { method: 'POST' }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const labels: Record<string, string> = {
    connecting: 'Connecting to the stream…',
    streaming: 'Recording the stream',
    reconnecting: 'The stream dropped. Reconnecting…',
    stopped: 'The stream stopped',
    failed: 'The stream could not be reached',
  };
  const paused = t?.state === 'paused';
  const ingest = t?.ingest?.state ?? '';
  return (
    <Stack gap="SP3">
      <Box gap="SP3" verticalAlign="middle">
        <Badge size="small" skin={!paused && ingest === 'streaming' ? 'danger' : 'neutral'} uppercase={false}>
          {paused ? 'Paused' : labels[ingest] ?? 'Starting…'}
        </Badge>
        <Text size="small">{clock((Date.now() - started.current) / 1000)}</Text>
        <Box marginLeft="auto" gap="SP2">
          <Button priority="secondary" onClick={() => act(paused ? 'resume' : 'pause')} disabled={Boolean(busy)}>
            {paused ? 'Resume' : 'Pause'}
          </Button>
          <Button skin="destructive" onClick={() => act('stop')} disabled={Boolean(busy)}>
            {busy === 'stop' ? 'Stopping…' : 'Stop'}
          </Button>
        </Box>
      </Box>
      <ErrorBox error={error} />
      <Lines sentences={sentences} empty="The transcript appears here as the stream is heard." />
    </Stack>
  );
}

export function LiveCard({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <Card>
      <Card.Header title={title} />
      <Card.Divider />
      <Card.Content>{children}</Card.Content>
    </Card>
  );
}
