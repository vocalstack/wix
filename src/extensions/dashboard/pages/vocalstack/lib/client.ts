import { useEffect, useState } from 'react';
import { httpClient } from '@wix/essentials';
import { dashboard } from '@wix/dashboard';
import { api, ApiError, apiUrl } from '../../../../../shared/api';
import type { MetaMapping } from '../../../../../shared/metadata';

export { api, ApiError };

export const CONFIRM_MODAL = '5351baca-c8eb-4728-b68a-f89b253a637f';

type Q = Record<string, string | number | boolean | undefined | null>;

export function seg(id: string): string {
  return encodeURIComponent(id);
}

export function idem(): string {
  return `wix-${crypto.randomUUID()}`;
}

export class VsError extends ApiError {
  constructor(status: number, message: string, code: string, public details: Record<string, unknown> | null) {
    super(status, message, code);
  }
}

export async function vs<T = any>(path: string, init: { method?: string; query?: Q; body?: unknown; idempotent?: boolean; resync?: string } = {}): Promise<T> {
  const res = await httpClient.fetchWithAuth(apiUrl('owner/vs'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      method: init.method ?? 'GET',
      path,
      query: init.query,
      body: init.body,
      idempotencyKey: init.idempotent ? idem() : undefined,
      resync: init.resync,
    }),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new VsError(res.status, data?.error ?? `Request failed (${res.status}).`, data?.code ?? 'error', data?.details ?? null);
  return data as T;
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Something went wrong. Try again.';
}

export async function download(path: string, query: Q, fallbackName: string): Promise<void> {
  const res = await httpClient.fetchWithAuth(apiUrl('owner/vs'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'GET', path, query }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error ?? `The download failed (${res.status}).`, data?.code);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') ?? '';
  const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function confirm(title: string, message: string, confirmText: string, destructive = true): Promise<boolean> {
  try {
    const { modalClosed } = dashboard.openModal({ modalId: CONFIRM_MODAL, params: { title, message, confirm: confirmText, destructive } });
    const r = (await modalClosed) as { confirmed?: boolean } | undefined;
    return Boolean(r?.confirmed);
  } catch {
    toast('This could not be confirmed. Reload the page and try again.', 'error');
    return false;
  }
}

export function toast(message: string, type: 'success' | 'error' | 'standard' | 'warning' = 'success'): void {
  dashboard.showToast({ message, type, timeout: 'normal' });
}

export type Language = { code: string; name: string; native: string; flag?: string | null; transcription: boolean; translation: boolean; voice: boolean };
export type Tag = { id: string; name: string; color: string };

let languagesP: Promise<Language[]> | null = null;
let tagsP: Promise<Tag[]> | null = null;

export function loadLanguages(): Promise<Language[]> {
  languagesP ??= vs<{ languages: Language[] }>('languages')
    .then((r) => r?.languages ?? [])
    .catch(() => {
      languagesP = null;
      return [];
    });
  return languagesP;
}

export function loadTags(fresh = false): Promise<Tag[]> {
  if (fresh) tagsP = null;
  tagsP ??= vs<{ tags: Tag[] }>('tags')
    .then((r) => r?.tags ?? [])
    .catch(() => {
      tagsP = null;
      return [];
    });
  return tagsP;
}

function usePromise<T>(load: () => Promise<T>, initial: T, key = 0): T {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    let live = true;
    load().then((x) => live && setV(x));
    return () => {
      live = false;
    };
  }, [load, key]);
  return v;
}

export const useLanguages = () => usePromise(loadLanguages, [] as Language[]);
export const useTags = (key = 0) => usePromise(loadTags, [] as Tag[], key);

export function languageName(languages: Language[], code?: string | null): string {
  if (!code) return '';
  const base = code.split('-')[0];
  const l = languages.find((x) => x.code === code) ?? languages.find((x) => x.code === base);
  return l ? `${l.flag ? `${l.flag} ` : ''}${l.name}` : code.toUpperCase();
}

export function languageOptions(languages: Language[], opts: { auto?: boolean; filter?: (l: Language) => boolean } = {}): { id: string; value: string }[] {
  const list = languages
    .filter(opts.filter ?? ((l) => l.transcription !== false))
    .map((l) => ({ id: l.code, value: `${l.flag ? `${l.flag} ` : ''}${l.name}${l.native && l.native !== l.name ? ` (${l.native})` : ''}`, sort: l.name }))
    .sort((a, b) => a.sort.localeCompare(b.sort))
    .map(({ id, value }) => ({ id, value }));
  return opts.auto === false ? list : [{ id: '', value: 'Detect automatically' }, ...list];
}

export const SPEAKER_OPTIONS = [
  { id: 'auto', value: 'When needed' },
  { id: 'on', value: 'On' },
  { id: 'off', value: 'Off' },
];

export type Status = {
  connected: boolean;
  keyLost?: boolean;
  keySource?: 'connect' | 'pasted' | '';
  workspace?: { id: string; name: string; personal: boolean; iconUrl: string | null } | null;
  problem?: string;
  balance?: { credit: number | null; plan: string | null; canStart: boolean; canStartLive: boolean } | null;
  settings: SiteSettings;
  usageToday?: { day: string; recordSeconds: number; uploadSeconds: number; autoSeconds: number } | null;
};

export type Who = 'nobody' | 'members' | 'anyone';

export type SiteSettings = {
  autoTranscribe: boolean;
  autoMaxMinutesPerDay: number;
  language: string;
  speakers: 'auto' | 'on' | 'off';
  copyToCms: boolean;
  metadata: MetaMapping;
  limits: {
    record: { who: Who; maxMinutesPerDay: number; maxMinutesPerSession: number };
    upload: { who: Who; maxMinutesPerDay: number; maxFileMb: number };
    publicTags: string[];
  };
};
