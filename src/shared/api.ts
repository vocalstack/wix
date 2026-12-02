import { httpClient } from '@wix/essentials';

const origin = new URL(import.meta.url).origin;
const base = (import.meta.env.WIX_SERVER_BASE_PATH as string | undefined) || '/';

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'error') {
    super(message);
  }
}

export function apiUrl(path: string): string {
  return `${origin}${base}${path.replace(/^\/+/, '')}`;
}

export async function api<T = any>(path: string, init: { method?: string; body?: unknown; query?: Record<string, string | number | boolean | undefined | null> } = {}): Promise<T> {
  const u = new URL(apiUrl(path));
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  const res = await httpClient.fetchWithAuth(u.toString(), {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `Request failed (${res.status}).`, data?.code);
  return data as T;
}
