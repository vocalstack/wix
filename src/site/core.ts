import { window as wixWindow } from '@wix/site-window';
import { api, ApiError } from '../shared/api';

export { api, ApiError };

export type Lang = { code: string; name: string; native: string; voice: boolean };

export type SiteConfig = {
  api: string;
  socket: string;
  connected: boolean;
  listen: Lang[];
  record: { allowed: boolean; reason: string; maxMinutes: number };
  upload: { allowed: boolean; reason: string; maxFileMb: number };
};

let configPromise: Promise<SiteConfig> | null = null;

export function siteConfig(): Promise<SiteConfig> {
  configPromise ??= api<SiteConfig>('public/config').catch((e) => {
    configPromise = null;
    throw e;
  });
  return configPromise;
}

let modePromise: Promise<string> | null = null;

export function viewMode(): Promise<string> {
  modePromise ??= wixWindow.viewMode().then(String).catch(() => 'Site');
  return modePromise;
}

export function message(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof TypeError) return 'The connection failed. Check your internet connection and try again.';
  return 'Something went wrong. Try again.';
}

export async function vsGet<T = any>(base: string, path: string, query: Record<string, string | number | undefined> = {}): Promise<T> {
  const u = new URL(base + path);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') u.searchParams.set(k, String(v));
  const res = await fetch(u.toString(), { headers: { Accept: 'application/json' } });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, typeof data?.message === 'string' ? data.message : `VocalStack answered ${res.status}.`, typeof data?.code === 'string' ? data.code : 'error');
  return data as T;
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const pad = (n: number) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}` : `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function voiceFormat(): 'caf' | 'ogg' {
  try {
    return document.createElement('audio').canPlayType('audio/x-caf; codecs=opus') === 'probably' ? 'caf' : 'ogg';
  } catch {
    return 'ogg';
  }
}

export function flag(v: string | undefined | null, fallback: boolean): boolean {
  if (v === undefined || v === null || v === '') return fallback;
  return v !== 'false' && v !== '0' && v !== 'off';
}

export function seconds(v: string | undefined | null): number | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  return parts.reduce((a, p) => a * 60 + p, 0);
}

export function shareCode(v: string | undefined | null): string {
  const s = (v ?? '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    const parts = u.pathname.split('/').filter(Boolean);
    return u.searchParams.get('code') || u.searchParams.get('shareCode') || parts[parts.length - 1] || '';
  } catch {
    return /^[A-Za-z0-9_-]{2,64}$/.test(s) ? s : '';
  }
}

export function list(v: string | undefined | null): string[] {
  return (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
}
