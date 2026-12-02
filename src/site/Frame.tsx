import React, { createContext, useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { viewMode } from './core';
import ui from './ui.module.css';

export const ViewModeContext = createContext<'Editor' | 'Site' | null>(null);

export function useEditor(): boolean | null {
  const forced = useContext(ViewModeContext);
  const [mode, setMode] = useState<string | null>(null);
  useEffect(() => {
    if (forced) return;
    let on = true;
    viewMode().then((m) => on && setMode(m));
    return () => {
      on = false;
    };
  }, [forced]);
  const current = forced ?? mode;
  return current === null ? null : current === 'Editor';
}

export function Frame({ accent, plain, label, children }: { accent?: string; plain?: boolean; label: string; children: ReactNode }) {
  const style = (accent && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(accent.trim()) ? { '--vs-accent': accent.trim() } : {}) as CSSProperties;
  return (
    <section className={`${ui.root} ${plain ? ui.plain : ''}`} style={style} aria-label={label}>
      {children}
    </section>
  );
}

export function Status({ text, error }: { text: string; error?: boolean }) {
  return (
    <p className={`${ui.status} ${error ? ui.error : ''}`} role={error ? 'alert' : 'status'} aria-live="polite">
      {text}
    </p>
  );
}

export const SAMPLE = [
  { id: 1, start: 0, end: 4.2, speaker: 0, text: 'Welcome back, everyone. Today we look at how the project started.', words: undefined },
  { id: 2, start: 4.2, end: 8.6, speaker: 0, text: 'It began as a small idea at a kitchen table.' },
  { id: 3, start: 9.1, end: 13.4, speaker: 1, text: 'And it grew faster than any of us expected.' },
  { id: 4, start: 13.4, end: 17.9, speaker: 1, text: 'Within a year, people were using it every day.' },
];
