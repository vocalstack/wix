import { API_URL } from './config';
import { open, seal } from './crypto';
import { HttpError, type Caller } from './http';
import { connected, site, type Site } from './sites';
import { VocalStack } from './vocalstack';
import { publishedTranscription } from './transcripts';

export const DEFAULT_LISTEN = ['en', 'es', 'fr', 'de', 'pt', 'zh'];
export const SOCKET_URL = API_URL.replace(/^http/, 'ws');

type Entry = { at: number; ttl: number; value: unknown };
const memo = new Map<string, Entry>();

export async function cached<T>(key: string, ttlMs: number, make: () => Promise<T>): Promise<T> {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return hit.value as T;
  const value = await make();
  if (memo.size > 500) memo.delete(memo.keys().next().value as string);
  memo.set(key, { at: Date.now(), ttl: ttlMs, value });
  return value;
}

export function peek<T>(key: string): T | undefined {
  const hit = memo.get(key);
  return hit && Date.now() - hit.at < hit.ttl ? (hit.value as T) : undefined;
}

export function put(key: string, ttlMs: number, value: unknown): void {
  if (memo.size > 500) memo.delete(memo.keys().next().value as string);
  memo.set(key, { at: Date.now(), ttl: ttlMs, value });
}

export function forgetCached(prefix: string): void {
  for (const k of memo.keys()) if (k.startsWith(prefix)) memo.delete(k);
}

const counts = new Map<string, { window: number; n: number }>();

const SITE_FACTOR = 20;

function bump(key: string, w: number): number {
  const cur = counts.get(key);
  const n = cur && cur.window === w ? cur.n + 1 : 1;
  counts.set(key, { window: w, n });
  return n;
}

export function allow(c: Caller, bucket: string, limit: number, windowS = 60): void {
  const w = Math.floor(Date.now() / 1000 / windowS);
  if (counts.size > 5000) counts.clear();
  const mine = bump(`${c.instanceId}|${c.subjectId || c.kind}|${bucket}`, w);
  const all = bump(`${c.instanceId}|*|${bucket}`, w);
  if (mine > limit) throw new HttpError(429, 'That was a lot of requests. Wait a minute and try again.', 'too_many');
  if (all > limit * SITE_FACTOR) throw new HttpError(429, 'This site is busy. Wait a minute and try again.', 'too_many');
}

export type Lang = { code: string; name: string; native: string; voice: boolean };

export async function languages(): Promise<{ all: Map<string, Lang & { translation: boolean }> }> {
  return cached('languages', 6 * 3600_000, async () => {
    const lists = await new VocalStack(null).get('/v1/languages');
    const translation = new Set<string>((lists?.translation ?? []).map(String));
    const voice = new Set<string>((lists?.voice ?? []).map(String));
    const all = new Map<string, Lang & { translation: boolean }>();
    for (const l of lists?.languages ?? []) {
      const code = String(l.code ?? '');
      if (!code) continue;
      all.set(code, { code, name: String(l.name ?? code), native: String(l.native ?? l.name ?? code), voice: voice.has(code), translation: translation.has(code) });
    }
    return { all };
  });
}

export async function offered(s: Site): Promise<Lang[]> {
  const own = s.settings.listenLanguages;
  const want = Array.isArray(own) && own.length ? own.map(String) : DEFAULT_LISTEN;
  let all: Map<string, Lang & { translation: boolean }>;
  try {
    all = (await languages()).all;
  } catch {
    return want.map((code) => ({ code, name: code.toUpperCase(), native: code.toUpperCase(), voice: false }));
  }
  return want.filter((c) => all.get(c)?.translation).map((c) => {
    const l = all.get(c)!;
    return { code: l.code, name: l.name, native: l.native, voice: l.voice };
  });
}

export function cleanId(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(s)) throw new HttpError(400, 'This widget is not set up yet.', 'bad_id');
  return s;
}

export type TagInfo = { id: string; name: string };

export async function accountTags(s: Site & { apiKey: string }): Promise<TagInfo[]> {
  return cached(`tags|${s.instanceId}`, 5 * 60_000, async () => {
    const data = await new VocalStack(s.apiKey).get('/v1/tags');
    const list = Array.isArray(data) ? data : data?.tags ?? data?.items ?? [];
    return list.map((t: any) => ({ id: String(t.id), name: String(t.name ?? '') }));
  });
}

function isPublic(s: Site, t: TagInfo): boolean {
  const pub = s.settings.limits.publicTags.map((x) => x.trim().toLowerCase());
  return pub.includes(t.id.toLowerCase()) || pub.includes(t.name.toLowerCase());
}

export function previewing(c: Caller, request: Request): boolean {
  return c.kind === 'owner' && new URL(request.url).searchParams.get('preview') === '1';
}

export async function publicTag(s: Site & { apiKey: string }, wanted: string, preview = false): Promise<TagInfo> {
  const w = wanted.trim().toLowerCase();
  if (!w) throw new HttpError(400, 'Choose a tag for this widget in the Editor.', 'no_tag');
  if (!preview && !s.settings.limits.publicTags.length) throw new HttpError(404, 'This tag is not published on this site.', 'tag_not_public');
  const tag = (await accountTags(s)).find((t) => t.id.toLowerCase() === w || t.name.toLowerCase() === w);
  if (!tag || (!preview && !isPublic(s, tag))) throw new HttpError(404, preview ? 'This tag is not in the VocalStack workspace.' : 'This tag is not published on this site.', 'tag_not_public');
  return tag;
}

export async function transcriptionOf(s: Site & { apiKey: string }, id: string): Promise<any> {
  return cached(`tx|${s.instanceId}|${id}`, 2 * 60_000, () => new VocalStack(s.apiKey).get(`/v1/transcriptions/${encodeURIComponent(id)}`));
}

export async function visible(c: Caller, id: string, preview = false): Promise<{ s: Site & { apiKey: string }; tx: any }> {
  const s = await connected(c.instanceId);
  const published = preview || (await publishedTranscription(c.instanceId, id).catch(() => false));
  if (!published && !s.settings.limits.publicTags.length) throw notAvailable();
  let tx: any;
  try {
    tx = await transcriptionOf(s, id);
  } catch (e) {
    if (e instanceof HttpError && (e.status === 404 || e.status === 403 || e.status === 400)) throw notAvailable();
    throw e;
  }
  if ((tx?.lifecycle && tx.lifecycle !== 'active') || tx?.blocked) throw notAvailable();
  if (published) return { s, tx };
  const tags: TagInfo[] = (tx?.tags ?? []).map((t: any) => ({ id: String(t.id), name: String(t.name ?? '') }));
  if (tags.some((t) => isPublic(s, t))) return { s, tx };
  throw notAvailable();
}

export type Visibility = { visible: boolean; found: boolean; active: boolean; cms: boolean; copyToCms: boolean; tags: TagInfo[]; publicTags: string[] };

export async function visibility(s: Site & { apiKey: string }, id: string): Promise<Visibility> {
  const publicTags = s.settings.limits.publicTags;
  const base = { visible: false, found: false, active: false, cms: false, copyToCms: s.settings.copyToCms, tags: [] as TagInfo[], publicTags };
  let tx: any;
  try {
    tx = await new VocalStack(s.apiKey).get(`/v1/transcriptions/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof HttpError && (e.status === 404 || e.status === 403 || e.status === 400)) return base;
    throw e;
  }
  put(`tx|${s.instanceId}|${id}`, 2 * 60_000, tx);
  const active = !((tx?.lifecycle && tx.lifecycle !== 'active') || tx?.blocked);
  const cms = await publishedTranscription(s.instanceId, id).catch(() => false);
  const tags: TagInfo[] = (tx?.tags ?? []).map((t: any) => ({ id: String(t.id), name: String(t.name ?? '') }));
  return { ...base, found: true, active, cms, tags, visible: active && (cms || tags.some((t) => isPublic(s, t))) };
}

export async function tagVisibility(s: Site & { apiKey: string }, wanted: string): Promise<{ found: boolean; visible: boolean; tag: TagInfo | null }> {
  forgetCached(`tags|${s.instanceId}`);
  const w = wanted.trim().toLowerCase();
  const tag = (await accountTags(s)).find((t) => t.id.toLowerCase() === w || t.name.toLowerCase() === w) ?? null;
  return { found: Boolean(tag), visible: Boolean(tag && isPublic(s, tag)), tag };
}

export function notAvailable(): HttpError {
  return new HttpError(404, 'This transcription is not available here.', 'not_published');
}

export type Sentence = { id: number; start: number; end: number; speaker: number; text: string; language?: string | null; seqs?: number[]; words?: [number, number, string][] };

export function sentences(snap: any, withWords = true): Sentence[] {
  const segWords = new Map<number, any[]>();
  if (withWords) for (const seg of snap?.segments ?? []) if (Array.isArray(seg?.words) && seg.words.length) segWords.set(Number(seg.seq), seg.words);
  const squash = (t: string) => t.replace(/\s+/g, ' ').trim();
  const out: Sentence[] = [];
  for (const s of snap?.sentences ?? []) {
    const text = String(s?.text ?? '').trim();
    if (s?.status === 'dropped' || s?.suppressed || !text) continue;
    const start = Number(s.start ?? 0);
    const end = Number(s.end ?? 0);
    const row: Sentence = { id: Number(s.sentenceId ?? out.length), start, end, speaker: Number(s.speaker ?? -1), text, language: s.language ?? null, seqs: (s.seqs ?? []).map(Number) };
    if (segWords.size) {
      const words: [number, number, string][] = [];
      for (const seq of s.seqs ?? []) {
        for (const w of segWords.get(Number(seq)) ?? []) {
          const t = String(w?.text ?? '').trim();
          const mid = (Number(w.start ?? 0) + Number(w.end ?? 0)) / 2;
          if (t && mid >= start && mid <= end) words.push([Math.round(Number(w.start) * 100) / 100, Math.round(Number(w.end) * 100) / 100, t]);
        }
      }
      if (words.length && squash(words.map((w) => w[2]).join(' ')) === squash(text)) row.words = words;
    }
    out.push(row);
  }
  return out.sort((a, b) => a.start - b.start);
}

export async function mediaToken(s: Site & { apiKey: string }, id: string): Promise<string> {
  return cached(`mt|${s.instanceId}|${id}`, 3600_000, async () => String((await new VocalStack(s.apiKey).get(`/v1/transcriptions/${encodeURIComponent(id)}/media-token`))?.token ?? ''));
}

export function audioUrl(id: string, token: string): string {
  const u = new URL(`${API_URL}/v1/transcriptions/${encodeURIComponent(id)}/audio`);
  u.searchParams.set('kind', 'delivery');
  u.searchParams.set('format', 'mp3');
  if (token) u.searchParams.set('media', token);
  return u.toString();
}

export function seconds(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, v);
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  const parts = s.split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !Number.isFinite(p) || p < 0)) return null;
  return parts.reduce((a, p) => a * 60 + p, 0);
}

export type Who = 'nobody' | 'members' | 'anyone';

export function mayUse(c: Caller, who: Who): void {
  if (who === 'anyone') return;
  if (who === 'members' && (c.kind === 'member' || c.kind === 'owner')) return;
  if (who === 'members') throw new HttpError(401, 'Log in to use this.', 'login');
  throw new HttpError(403, 'This is turned off on this site.', 'off');
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function sign(c: Caller, data: Record<string, unknown>, ttlS: number): Promise<string> {
  return seal(c.instanceId, JSON.stringify({ ...data, who: c.subjectId || c.kind, exp: Math.floor(Date.now() / 1000) + ttlS }), 'ticket');
}

export async function verify<T extends Record<string, unknown>>(c: Caller, token: unknown, kind: string): Promise<T> {
  let data: any;
  try {
    data = JSON.parse(await open(c.instanceId, typeof token === 'string' ? token : '', 'ticket'));
  } catch {
    throw new HttpError(400, 'This has expired. Reload the page.', 'bad_session');
  }
  if (data?.k !== kind || Number(data.exp) < Date.now() / 1000) throw new HttpError(400, 'This has expired. Reload the page.', 'bad_session');
  if (data.who !== (c.subjectId || c.kind)) throw new HttpError(403, 'This was started by someone else.', 'not_yours');
  return data as T;
}

export function speakers(v: unknown, fallback: string): 'auto' | 'on' | 'off' {
  const x = typeof v === 'string' && v ? v : fallback;
  return x === 'on' || x === 'off' ? x : 'auto';
}

export function spoken(v: unknown, fallback: string): string | undefined {
  const x = typeof v === 'string' && v ? v : fallback;
  return /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(x) ? x : undefined;
}

export function vsError(e: unknown, what: string): never {
  if (e instanceof HttpError) {
    const map: Record<string, string> = {
      insufficient_credit: `${what} is unavailable right now.`,
      quota_exceeded: 'Someone else is using this right now. Try again in a few minutes.',
      conflict: 'Someone else is using this right now. Try again in a few minutes.',
      capacity_exceeded: 'The transcription service is busy. Try again in a moment.',
      insufficient_scope: `This site’s VocalStack key can’t do this. ${what} needs a key that may record live.`,
      forbidden: `This site’s VocalStack key can’t do this. ${what} needs a key that may record live.`,
    };
    if (map[e.code]) throw new HttpError(e.status >= 500 ? 502 : 409, map[e.code], e.code);
    if (e.code === 'key_rejected' || e.code === 'not_connected') throw new HttpError(503, `${what} is not set up on this site yet.`, e.code);
    if (e.status === 429) throw new HttpError(429, 'The service is busy. Try again in a minute.', 'busy');
    throw new HttpError(e.status >= 500 ? 502 : 409, `${what} failed: ${e.message}`, e.code);
  }
  throw e;
}

export { site };
