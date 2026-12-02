import { API_URL } from './config';
import { HttpError } from './http';

export type Query = Record<string, string | number | boolean | undefined | null>;

export async function vsRequest(key: string, method: string, path: string, init: { query?: Query; body?: unknown; headers?: Record<string, string> } = {}): Promise<Response> {
  const u = new URL(`${API_URL}/v1/${path.replace(/^\/+/, '')}`);
  for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined && v !== null && v !== '') u.searchParams.set(k, String(v));
  const headers: Record<string, string> = { 'User-Agent': 'vocalstack-wix/0.1', Accept: 'application/json', Authorization: `Bearer ${key}`, ...(init.headers ?? {}) };
  let body: string | undefined;
  if (method !== 'GET' && method !== 'DELETE' && init.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(init.body);
  } else if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    headers['Content-Type'] = 'application/json';
    body = '{}';
  }
  try {
    return await fetch(u.toString(), { method, headers, body, redirect: 'manual' });
  } catch (e) {
    throw new HttpError(502, `Could not reach VocalStack: ${(e as Error).message}`, 'unreachable');
  }
}

export function messageOf(status: number, data: any): { status: number; message: string; code: string } {
  if (status === 401) return { status: 409, message: 'VocalStack no longer accepts this site’s key. Connect again from Settings.', code: 'key_rejected' };
  const message = String(data?.message ?? data?.error?.message ?? (typeof data?.error === 'string' ? data.error : '') ?? '') || `VocalStack answered ${status}.`;
  return { status: status >= 500 ? 502 : status, message, code: String(data?.code ?? data?.error?.code ?? 'vocalstack') };
}

export async function vsJson<T = any>(key: string, method: string, path: string, init: { query?: Query; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const res = await vsRequest(key, method, path, init);
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const m = messageOf(res.status, data);
    throw new HttpError(m.status, m.message, m.code);
  }
  return data as T;
}
