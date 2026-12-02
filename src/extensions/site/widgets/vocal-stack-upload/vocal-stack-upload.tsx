import React, { useEffect, useId, useRef, useState } from 'react';
import { element } from '../../../../site/element';
import { Frame, SAMPLE, Status, useEditor } from '../../../../site/Frame';
import Transcript, { type Line } from '../../../../site/Transcript';
import { api, message, siteConfig, sleep, type SiteConfig } from '../../../../site/core';
import ui from '../../../../site/ui.module.css';

type Props = { label?: string; title?: string; language?: string; speakers?: string; accent?: string };
type Done = { url: string; video: boolean; sentences: Line[] };

const PHASES: Record<string, string> = { queued: 'Waiting in line…', fetching: 'Preparing the file…', cropping: 'Preparing the file…', transcribing: 'Transcribing…' };

function measure(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
    const done = (v: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(v) ? v : 0);
    };
    el.preload = 'metadata';
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(0);
    setTimeout(() => done(0), 8000);
    el.src = url;
  });
}

function put(url: string, file: File, onProgress: (pct: number) => void): Promise<any> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const u = new URL(url);
    if (!u.searchParams.has('filename')) u.searchParams.set('filename', file.name);
    xhr.open('PUT', u.toString());
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve(xhr.response) : reject(new Error('The upload failed. Try again.')));
    xhr.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
    xhr.send(file);
  });
}

function Upload(p: Props) {
  const editor = useEditor();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [progress, setProgress] = useState<{ pct: number | null; label: string } | null>(null);
  const [status, setStatus] = useState({ text: '', error: false });
  const [done, setDone] = useState<Done | null>(null);
  const [media, setMedia] = useState<HTMLMediaElement | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    if (editor === false) siteConfig().then(setConfig).catch(() => setConfig(null));
    return () => {
      alive.current = false;
    };
  }, [editor]);

  const finish = (text: string, error = false) => {
    setBusy(false);
    setProgress(null);
    if (input.current) input.current.value = '';
    setStatus({ text, error });
  };

  const upload = async (file: File) => {
    if (busy || editor || !config) return;
    const kind = (file.type || '').split('/')[0];
    if (file.type && kind !== 'audio' && kind !== 'video') return setStatus({ text: 'Choose an audio or video file.', error: true });
    if (file.size > config.upload.maxFileMb * 1048576) return setStatus({ text: `This file is too large. The limit is ${config.upload.maxFileMb} MB.`, error: true });
    setBusy(true);
    setDone(null);
    setStatus({ text: '', error: false });
    setProgress({ pct: 0, label: `Uploading ${file.name}…` });
    const body = { title: p.title || '', language: p.language || '', speakers: !p.speakers || p.speakers === 'site' ? '' : p.speakers };
    let session = '';
    try {
      const duration = await measure(file);
      const grant = await api<{ uploadUrl: string; ticket: string }>('public/upload/url', { body: { name: file.name, type: file.type || 'audio/mpeg', size: file.size, duration } });
      const answer = await put(grant.uploadUrl, file, (pct) => alive.current && setProgress({ pct, label: `Uploading… ${pct}%` }));
      const fileId = answer?.file?.id || answer?.file?._id || answer?.id;
      if (!fileId) throw new Error('The upload did not finish. Try again.');
      setProgress({ pct: null, label: 'Uploaded. Getting the file ready…' });
      for (let i = 0; i < 100 && alive.current; i++) {
        const r = await api<{ state: string; session?: string }>('public/upload/start', { body: { ticket: grant.ticket, fileId, ...body } });
        if (r.session) {
          session = r.session;
          break;
        }
        await sleep(3000);
      }
      if (!session) throw new Error('The file took too long to get ready. Try again later.');
    } catch (e) {
      finish(e instanceof TypeError ? message(e) : (e as Error)?.message || message(e), true);
      return;
    }
    setProgress({ pct: null, label: 'Transcribing…' });
    for (;;) {
      if (!alive.current) return;
      let d: { state: string; progress?: number; error?: string } & Partial<Done>;
      try {
        d = await api('public/upload/status', { query: { session } });
      } catch (e) {
        finish(message(e), true);
        return;
      }
      if (d.state === 'done') {
        setDone({ url: d.url ?? '', video: Boolean(d.video), sentences: d.sentences ?? [] });
        finish('Done. Here is the transcript.');
        return;
      }
      if (d.state === 'failed') {
        finish(d.error || 'The transcription failed.', true);
        return;
      }
      const pct = Math.round(d.progress ?? 0);
      const phase = PHASES[d.state] || PHASES.transcribing;
      setProgress({ pct: pct || null, label: pct ? `${phase} ${pct}%` : phase });
      await sleep(3000);
    }
  };

  const blocked = editor === false && config && (!config.connected || !config.upload.allowed);
  const why = !config ? '' : !config.connected ? 'Uploads are not set up on this site yet.' : config.upload.reason === 'login' ? 'Log in to upload.' : 'Uploads are turned off on this site.';
  const label = p.label || 'Upload audio or video';

  return (
    <Frame accent={p.accent} label="Upload and transcribe">
      {blocked ? (
        <Status text={why} />
      ) : (
        <>
          <div
            className={`${ui.drop} ${dragging ? ui.dragging : ''}`}
            onDragEnter={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const f = e.dataTransfer?.files?.[0];
              if (f) upload(f);
            }}
          >
            <input ref={input} id={inputId} className={ui.srOnly} type="file" accept="audio/*,video/*" disabled={busy || Boolean(editor) || !config} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            <label htmlFor={inputId} className={ui.button} aria-disabled={busy}>
              {label}
            </label>
            <span className={ui.muted}>{config ? `Or drop a file here. Up to ${config.upload.maxFileMb} MB.` : 'Or drop a file here.'}</span>
          </div>
          {progress && (
            <div className={ui.field}>
              <progress className={ui.progress} max={100} value={progress.pct ?? undefined} aria-label={progress.label} />
              <span className={ui.muted}>{progress.label}</span>
            </div>
          )}
          <Status text={status.text} error={status.error} />
          {done?.url && (done.video ? <video ref={setMedia} className={ui.media} src={done.url} controls preload="metadata" playsInline /> : <audio ref={setMedia} className={ui.media} src={done.url} controls preload="metadata" />)}
          <Transcript lines={editor ? SAMPLE : done?.sentences ?? []} media={media} speakers={p.speakers !== 'off'} />
        </>
      )}
    </Frame>
  );
}

export default element(Upload, ['label', 'title', 'language', 'speakers', 'accent']);
