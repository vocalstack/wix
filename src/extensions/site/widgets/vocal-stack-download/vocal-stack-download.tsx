import React, { useState } from 'react';
import { httpClient } from '@wix/essentials';
import { element } from '../../../../site/element';
import { Frame, Status, useEditor } from '../../../../site/Frame';
import { list } from '../../../../site/core';
import { apiUrl } from '../../../../shared/api';
import ui from '../../../../site/ui.module.css';

type Props = { transcription?: string; formats?: string; label?: string; accent?: string };

const NAMES: Record<string, string> = { txt: 'Text', srt: 'SRT', vtt: 'WebVTT', pdf: 'PDF' };

function Download(p: Props) {
  const editor = useEditor();
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState({ text: '', error: false });
  const id = (p.transcription ?? '').trim();
  const formats = list(p.formats).filter((f) => NAMES[f]);
  const shown = formats.length ? formats : Object.keys(NAMES);

  const get = async (format: string) => {
    if (editor || busy) return;
    setBusy(format);
    setStatus({ text: 'Preparing the file…', error: false });
    try {
      const u = new URL(apiUrl('public/download'));
      u.searchParams.set('transcription', id);
      u.searchParams.set('format', format);
      const res = await httpClient.fetchWithAuth(u.toString());
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.error || 'This download is not available right now.');
      }
      const blob = await res.blob();
      const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] || `transcript.${format}`;
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = name;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 30000);
      setStatus({ text: '', error: false });
    } catch (e) {
      setStatus({ text: e instanceof TypeError ? 'The connection failed. Try again.' : (e as Error).message, error: true });
    } finally {
      setBusy('');
    }
  };

  return (
    <Frame accent={p.accent} label="Download the transcript">
      <p className={ui.title}>{p.label || 'Download the transcript'}</p>
      {editor && !id && <Status text="Choose a transcript in Settings." />}
      {editor === false && !id ? (
        <Status text="This download is not set up yet." />
      ) : (
        <div className={ui.row}>
          {shown.map((f) => (
            <button key={f} type="button" className={`${ui.button} ${ui.ghost}`} disabled={Boolean(busy)} aria-busy={busy === f} onClick={() => get(f)}>
              {NAMES[f]}
            </button>
          ))}
        </div>
      )}
      <Status text={status.text} error={status.error} />
    </Frame>
  );
}

export default element(Download, ['transcription', 'formats', 'label', 'accent']);
