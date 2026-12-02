import React, { useEffect, useRef, useState } from 'react';
import { element } from '../../../../site/element';
import { Frame, SAMPLE, Status, useEditor } from '../../../../site/Frame';
import Transcript, { type Line } from '../../../../site/Transcript';
import { api, ApiError, clock, message, siteConfig, sleep, type SiteConfig } from '../../../../site/core';
import { canCaptureTab, capture, capturedPage, microphones, requestStream, type Capturer } from '../../../../site/capture';
import Publisher from '../../../../site/publisher';
import ui from '../../../../site/ui.module.css';

type Props = { label?: string; title?: string; language?: string; speakers?: string; sources?: string; accent?: string };
type State = 'idle' | 'permission' | 'connecting' | 'warming' | 'recording' | 'reconnecting' | 'stopping' | 'done' | 'error';

const RETRIES = 7;
const RUNNING: State[] = ['warming', 'recording', 'reconnecting'];
const BUSY: State[] = ['permission', 'connecting', 'stopping'];

function lineOf(s: any): Line | null {
  const text = String(s?.text ?? '').trim();
  if (!s || s.status === 'dropped' || !text) return null;
  return { id: Number(s.sentenceId ?? s.id), start: Number(s.start ?? 0), end: Number(s.end ?? 0), speaker: Number(s.speaker ?? -1), text };
}

function permissionMessage(e: any, kind: string): string {
  if (e?.name === 'NoTabAudio') return 'That share had no sound. Share a browser tab and tick “Share tab audio”.';
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError') return kind === 'tab' ? 'Sharing was cancelled.' : 'Microphone access is blocked. Allow it from the address bar, then try again.';
  if (e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError') return 'No microphone was found.';
  if (!window.isSecureContext) return 'Recording needs a secure (https) page.';
  return 'The audio could not be started.';
}

function Record(p: Props) {
  const editor = useEditor();
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [state, setStateRaw] = useState<State>('idle');
  const [status, setStatus] = useState({ text: '', error: false });
  const [lines, setLines] = useState<Map<number, Line>>(new Map());
  const [draft, setDraft] = useState('');
  const [announce, setAnnounce] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [kind, setKind] = useState<'mic' | 'tab'>('mic');
  const [mics, setMics] = useState<{ id: string; label: string }[]>([]);
  const [mic, setMic] = useState('');
  const c = useRef({ state: 'idle' as State, session: '', max: 0, started: 0, stopping: false, publisher: null as Publisher | null, capturer: null as Capturer | null, tick: 0 as any, announced: new Set<number>() });

  const size = useRef(0);
  size.current = lines.size;
  const sources = p.sources === 'tab' ? ['tab'] : p.sources === 'both' ? ['mic', 'tab'] : ['mic'];
  const tabOk = canCaptureTab();
  const label = p.label || 'Record';

  const set = (s: State, text?: string) => {
    c.current.state = s;
    setStateRaw(s);
    if (text !== undefined) setStatus({ text, error: s === 'error' });
  };

  useEffect(() => {
    if (editor !== false) return;
    siteConfig().then(setConfig).catch(() => setConfig(null));
    try {
      setMic(window.localStorage.getItem('vocalstack-mic') || '');
    } catch {}
    if (sources[0] === 'tab' && tabOk) setKind('tab');
    return () => {
      const x = c.current;
      x.capturer?.stop();
      x.publisher?.close();
      clearInterval(x.tick);
      if (x.session && RUNNING.includes(x.state)) api('public/record/stop', { body: { session: x.session } }).catch(() => undefined);
    };
  }, [editor]);

  const upsert = (s: any) => {
    const l = lineOf(s);
    const id = Number(s?.sentenceId ?? s?.id);
    setLines((m) => {
      const n = new Map(m);
      if (l) n.set(l.id, l);
      else n.delete(id);
      return n;
    });
    if (l && s.status === 'closed' && !c.current.announced.has(l.id)) {
      c.current.announced.add(l.id);
      setAnnounce(l.text);
    }
  };

  const showDevices = async () => {
    try {
      const list = await microphones();
      setMics(list.length > 1 ? list : []);
    } catch {}
  };

  const stopServer = () => {
    if (c.current.session) api('public/record/stop', { body: { session: c.current.session } }).catch(() => undefined);
  };

  const fail = (text: string) => {
    const x = c.current;
    x.stopping = true;
    x.capturer?.stop();
    x.capturer = null;
    x.publisher?.close();
    clearInterval(x.tick);
    stopServer();
    set('error', text);
  };

  const final = async (): Promise<number> => {
    let n = 0;
    for (let i = 0; i < 6; i++) {
      try {
        const d = await api<{ state: string; sentences: Line[] }>('public/record/status', { query: { session: c.current.session } });
        if (d.sentences?.length) {
          n = d.sentences.length;
          setLines(new Map(d.sentences.map((s) => [s.id, s])));
        }
        if (d.state === 'finalized') break;
      } catch {
        break;
      }
      await sleep(2000);
    }
    return n;
  };

  const stop = async (why?: string) => {
    const x = c.current;
    if (x.stopping) return;
    x.stopping = true;
    set('stopping', why ? `${why} Finishing the transcript…` : 'Finishing the transcript…');
    x.capturer?.stop();
    x.capturer = null;
    await x.publisher?.finish(15000);
    clearInterval(x.tick);
    try {
      await api('public/record/stop', { body: { session: x.session } });
    } catch {}
    const n = Math.max(await final(), size.current);
    setDraft('');
    set('done', n ? 'Done. Here is the transcript.' : 'Done. Nothing was heard.');
  };

  const reconnect = async () => {
    set('reconnecting', 'Connection lost. Reconnecting…');
    for (let attempt = 0; attempt < RETRIES && c.current.state === 'reconnecting'; attempt++) {
      await sleep(Math.min(15000, 1000 * 2 ** attempt));
      try {
        const g = await api<{ streamUrl: string }>('public/record/reconnect', { body: { session: c.current.session } });
        if (g.streamUrl && c.current.state === 'reconnecting') {
          c.current.publisher?.connect(g.streamUrl);
          set('warming', 'Reconnected. Catching up…');
          return;
        }
      } catch (e) {
        if (e instanceof ApiError && e.status < 500 && e.status !== 409) break;
      }
    }
    if (c.current.state === 'reconnecting') fail('The connection was lost. What was recorded so far is kept.');
  };

  const start = async () => {
    const x = c.current;
    Object.assign(x, { session: '', max: 0, stopping: false, publisher: null, capturer: null, announced: new Set<number>() });
    setLines(new Map());
    setDraft('');
    setElapsed(0);
    set('permission', kind === 'tab' ? 'Choose the tab to record, and tick “Share tab audio”.' : 'Allow the microphone when your browser asks.');
    let stream: MediaStream;
    try {
      stream = await requestStream(kind, kind === 'mic' && mics.length ? mic : '');
    } catch (e) {
      set('error', permissionMessage(e, kind));
      return;
    }
    if (kind === 'mic') showDevices();
    set('connecting', 'Connecting…');
    let opened: { session: string; streamUrl: string; maxSeconds: number };
    try {
      opened = await api('public/record/start', { body: { source: kind, page: kind === 'tab' ? capturedPage(stream) : null, title: p.title || '', language: p.language || '', speakers: !p.speakers || p.speakers === 'site' ? '' : p.speakers } });
    } catch (e) {
      stream.getTracks().forEach((t) => t.stop());
      set('error', message(e));
      return;
    }
    x.session = opened.session;
    x.max = opened.maxSeconds;
    x.started = performance.now();
    x.tick = setInterval(() => {
      const el = (performance.now() - x.started) / 1000;
      setElapsed(el);
      if (x.max && el >= x.max + 2 && !x.stopping) stop('The time limit was reached.');
    }, 500);
    x.publisher = new Publisher({
      loading: () => {
        if (x.state === 'warming') setStatus({ text: 'Getting ready… you can start speaking.', error: false });
      },
      ready: () => {
        if (!x.stopping) set('recording', 'Recording. The transcript appears below as you speak.');
      },
      sentence: upsert,
      draft: setDraft,
      done: (reason) => {
        if (reason === 'max_duration' && !x.stopping) stop('The time limit was reached.');
      },
      error: (f) => fail(f.code === 'conflict' ? 'This recording was taken over on another device.' : f.message || 'The recording failed.'),
      dropped: () => {
        if (!x.stopping && (x.state === 'warming' || x.state === 'recording')) reconnect();
      },
    });
    try {
      x.capturer = await capture(stream, {
        chunk: (s) => x.publisher?.send(s),
        level: (l) => setLevel(Math.min(1, l * 1.6)),
        ended: () => {
          if (!x.stopping) stop('Sharing stopped.');
        },
      });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      clearInterval(x.tick);
      stopServer();
      set('error', 'This browser can’t record audio here.');
      return;
    }
    set('warming', 'Getting ready… you can start speaking.');
    x.publisher.connect(opened.streamUrl);
  };

  const running = RUNNING.includes(state);
  const busy = BUSY.includes(state);
  const blocked = editor === false && config && (!config.connected || !config.record.allowed);
  const why = !config ? '' : !config.connected ? 'Recording is not set up on this site yet.' : config.record.reason === 'login' ? 'Log in to record.' : 'Recording is turned off on this site.';
  const sorted = [...lines.values()];

  return (
    <Frame accent={p.accent} label="Record and transcribe">
      {blocked ? (
        <Status text={why} />
      ) : (
        <>
          <div className={ui.row}>
            <button
              type="button"
              className={ui.button}
              disabled={busy || (editor === false && !config)}
              aria-pressed={running}
              onClick={() => (editor ? undefined : running ? stop() : start())}
            >
              {running || state === 'stopping' ? 'Stop' : label}
            </button>
            {sources.length > 1 && (
              <label className={ui.row}>
                <span className={ui.srOnly}>Record from</span>
                <select className={ui.select} value={kind} disabled={running || busy} onChange={(e) => setKind(e.target.value as 'mic' | 'tab')}>
                  <option value="mic">Microphone</option>
                  <option value="tab" disabled={!tabOk}>
                    {tabOk ? 'A browser tab' : 'A browser tab (Chrome or Edge on a computer)'}
                  </option>
                </select>
              </label>
            )}
            {kind === 'mic' && mics.length > 1 && (
              <label className={ui.row}>
                <span className={ui.srOnly}>Microphone</span>
                <select
                  className={ui.select}
                  value={mic}
                  disabled={running || busy}
                  onChange={(e) => {
                    setMic(e.target.value);
                    try {
                      window.localStorage.setItem('vocalstack-mic', e.target.value);
                    } catch {}
                  }}
                >
                  {mics.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {running && (
              <span className={ui.meter} aria-hidden="true">
                <span style={{ transform: `scaleX(${level})` }} />
              </span>
            )}
            {(running || state === 'stopping') && (
              <span className={ui.muted} aria-label="Recording time">
                {c.current.max ? `${clock(elapsed)} / ${clock(c.current.max)}` : clock(elapsed)}
              </span>
            )}
          </div>
          {editor && <Status text="Visitors allowed in the VocalStack dashboard page can record here. The transcript appears as they speak." />}
          <Status text={status.text} error={status.error} />
          <Transcript lines={editor ? SAMPLE : sorted} draft={draft} live timestamps={false} speakers={p.speakers !== 'off'} label="Live transcript" />
          <p className={ui.srOnly} aria-live="polite">
            {announce}
          </p>
        </>
      )}
    </Frame>
  );
}

export default element(Record, ['label', 'title', 'language', 'speakers', 'sources', 'accent']);
