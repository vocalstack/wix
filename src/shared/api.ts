import { httpClient } from '@wix/essentials';

const origin = new URL(import.meta.url).origin;
const base = (import.meta.env.WIX_SERVER_BASE_PATH as string | undefined) || '/';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'error') {
    super(message);
  }
}

let authorization: (() => Promise<string>) | null = null;

export function setAuthorization(fn: () => Promise<string>): void {
  authorization = fn;
}

export async function authFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!authorization) return httpClient.fetchWithAuth(url, init);
  const headers = new Headers(init.headers);
  headers.set('Authorization', await authorization());
  return fetch(url, { ...init, headers });
}

let preview = false;

export function setPreview(on: boolean): void {
  preview = on;
}

export function apiUrl(path: string): string {
  const clean = path.replace(/^\/+/, '');
  const url = `${origin}${base}${clean}`;
  return preview && clean.startsWith('public/') ? `${url}${url.includes('?') ? '&' : '?'}preview=1` : url;
}

export async function api<T = any>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined | null> } = {}): Promise<T> {
  const u = new URL(apiUrl(path));
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  const res = await authFetch(u.toString(), {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status}).`, data?.code);
  return data as T;
}
