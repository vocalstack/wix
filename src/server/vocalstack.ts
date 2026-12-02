import { API_URL } from './config';
import { HttpError } from './http';
import type { Workspace } from './sites';

export type VsInit = { method?: string; body?: unknown; form?: Record<string, string>; query?: Record<string, string | number | boolean | undefined>; raw?: boolean };

export class VocalStack {
  constructor(private key: string | null) {}

  url(path: string, query?: VsInit['query']): string {
    const u = new URL(API_URL + path);
    for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== '') u.searchParams.set(k, String(v));
    return u.toString();
  }

  async fetch(path: string, init: VsInit = {}): Promise<Response> {
    const headers: Record<string, string> = { 'User-Agent': 'vocalstack-wix/0.1', Accept: 'application/json' };
    if (this.key) headers.Authorization = `Bearer ${this.key}`;
    let body: BodyInit | undefined;
    if (init.form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(init.form).toString();
    } else if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.body);
    }
    let res: Response;
    try {
      res = await fetch(this.url(path, init.query), { method: init.method ?? (body ? 'POST' : 'GET'), headers, body });
    } catch (e) {
      throw new HttpError(502, `Could not reach VocalStack: ${(e as Error).message}`, 'unreachable');
    }
    return res;
  }

  async json<T = any>(path: string, init: VsInit = {}): Promise<T> {
    const res = await this.fetch(path, init);
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!res.ok) {
      const msg = data?.error?.message ?? data?.message ?? data?.error_description ?? (typeof data?.error === 'string' ? data.error : '') ?? '';
      if (res.status === 401) throw new HttpError(409, 'VocalStack no longer accepts this site’s key. Connect again from Settings.', 'key_rejected');
      throw new HttpError(res.status >= 500 ? 502 : res.status, msg || `VocalStack answered ${res.status}.`, data?.error?.code ?? (typeof data?.code === 'string' ? data.code : 'vocalstack'));
    }
    return data as T;
  }

  get<T = any>(path: string, query?: VsInit['query']) {
    return this.json<T>(path, { query });
  }
  post<T = any>(path: string, body?: unknown) {
    return this.json<T>(path, { method: 'POST', body: body ?? {} });
  }
  put<T = any>(path: string, body?: unknown) {
    return this.json<T>(path, { method: 'PUT', body: body ?? {} });
  }
  patch<T = any>(path: string, body?: unknown) {
    return this.json<T>(path, { method: 'PATCH', body: body ?? {} });
  }
  del<T = any>(path: string) {
    return this.json<T>(path, { method: 'DELETE' });
  }
}

export function workspaceOf(answer: any): Workspace | null {
  const w = answer?.workspace;
  if (!w || typeof w.id !== 'string') return null;
  return { id: w.id, name: String(w.name ?? ''), personal: Boolean(w.personal), iconUrl: typeof w.iconUrl === 'string' ? w.iconUrl : null };
}
