import { auth } from '@wix/essentials';
import { items } from '@wix/data';
import { CONNECTS, SITES, USAGE } from './config';
import { open, seal } from './crypto';
import { HttpError } from './http';
import { cleanMapping, DEFAULT_MAPPING, type MetaMapping } from '../shared/metadata';

export type Workspace = { id: string; name: string; personal: boolean; iconUrl: string | null };

export type Who = 'nobody' | 'members' | 'anyone';

export type WidgetLimits = {
  record: { who: Who; maxMinutesPerDay: number; maxMinutesPerSession: number };
  upload: { who: Who; maxMinutesPerDay: number; maxFileMb: number };
  publicTags: string[];
};

export type Settings = {
  autoTranscribe: boolean;
  autoMaxMinutesPerDay: number;
  language: string;
  speakers: 'auto' | 'on' | 'off';
  copyToCms: boolean;
  limits: WidgetLimits;
  listenLanguages?: string[];
  metadata: MetaMapping;
};

export const DEFAULT_SETTINGS: Settings = {
  autoTranscribe: false,
  autoMaxMinutesPerDay: 120,
  language: '',
  speakers: 'auto',
  copyToCms: true,
  metadata: DEFAULT_MAPPING,
  limits: {
    record: { who: 'nobody', maxMinutesPerDay: 60, maxMinutesPerSession: 30 },
    upload: { who: 'nobody', maxMinutesPerDay: 60, maxFileMb: 200 },
    publicTags: [],
  },
};

export type Pending = { state: string; verifier: string; redirect: string; at: number };
export type UsageKind = 'record' | 'upload' | 'auto' | 'slot';
export type Usage = { day: string; recordSeconds: number; uploadSeconds: number; autoSeconds: number };

type Row = {
  _id?: string;
  instanceId: string;
  keyCipher?: string;
  keySource?: string;
  workspace?: Workspace | null;
  settings?: Partial<Settings>;
};

export type Site = {
  instanceId: string;
  apiKey: string | null;
  keyLost: boolean;
  keySource: 'connect' | 'pasted' | '';
  workspace: Workspace | null;
  settings: Settings;
};

export type UsageRow = {
  _id: string;
  day: string;
  kind: UsageKind;
  seconds: number;
  state: string;
  who?: string;
  key?: string;
  fileId?: string;
  transcriptionId?: string;
  session?: Record<string, unknown> | null;
  request?: Record<string, unknown> | null;
  at: number;
};

const query = auth.elevate(items.query);
const get = auth.elevate(items.get);
const insert = auth.elevate(items.insert);
const save = auth.elevate(items.save);
const patch = auth.elevate(items.patch);
const remove = auth.elevate(items.remove);

type Mod = { fieldPath: string; action: 'SET_FIELD'; value: unknown };

function sets(fields: Record<string, unknown>): Mod[] {
  return Object.entries(fields).map(([fieldPath, value]) => ({ fieldPath, action: 'SET_FIELD' as const, value: value === undefined ? null : value }));
}

async function row(instanceId: string): Promise<Row | null> {
  if (!instanceId) return null;
  const byId = (await get(SITES, instanceId, { consistentRead: true }).catch(() => null)) as Row | null;
  if (byId?.instanceId === instanceId) return byId;
  const r = await query(SITES).eq('instanceId', instanceId).limit(1).find({ consistentRead: true });
  const found = r.items[0] as Row | undefined;
  return found?.instanceId === instanceId ? found : null;
}

export async function storedSettings(instanceId: string): Promise<Settings | null> {
  const r = await row(instanceId);
  return r?.settings ? cleanSettings(r.settings) : null;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
}

function who(v: unknown, fallback: Who): Who {
  return v === 'nobody' || v === 'members' || v === 'anyone' ? v : fallback;
}

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function cleanSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const s = obj(input);
  const l = obj(s.limits);
  const r = obj(l.record);
  const u = obj(l.upload);
  const b = base.limits;
  const speakers = s.speakers === 'auto' || s.speakers === 'on' || s.speakers === 'off' ? s.speakers : base.speakers;
  const language = typeof s.language === 'string' && (s.language === '' || /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(s.language)) ? s.language : base.language;
  const listen = Array.isArray(s.listenLanguages)
    ? s.listenLanguages.filter((x): x is string => typeof x === 'string' && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(x)).slice(0, 30)
    : base.listenLanguages;
  return {
    ...(listen ? { listenLanguages: listen } : {}),
    autoTranscribe: typeof s.autoTranscribe === 'boolean' ? s.autoTranscribe : base.autoTranscribe,
    autoMaxMinutesPerDay: num(s.autoMaxMinutesPerDay, base.autoMaxMinutesPerDay, 0, 10000),
    language,
    speakers,
    copyToCms: typeof s.copyToCms === 'boolean' ? s.copyToCms : base.copyToCms,
    metadata: cleanMapping(s.metadata, base.metadata ?? DEFAULT_MAPPING),
    limits: {
      record: {
        who: who(r.who, b.record.who),
        maxMinutesPerDay: num(r.maxMinutesPerDay, b.record.maxMinutesPerDay, 0, 10000),
        maxMinutesPerSession: num(r.maxMinutesPerSession, b.record.maxMinutesPerSession, 1, 600),
      },
      upload: {
        who: who(u.who, b.upload.who),
        maxMinutesPerDay: num(u.maxMinutesPerDay, b.upload.maxMinutesPerDay, 0, 10000),
        maxFileMb: num(u.maxFileMb, b.upload.maxFileMb, 1, 2000),
      },
      publicTags: Array.isArray(l.publicTags)
        ? l.publicTags.filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 100)).filter(Boolean).slice(0, 50)
        : b.publicTags,
    },
  };
}

export async function site(instanceId: string): Promise<Site> {
  const r = await row(instanceId);
  let apiKey: string | null = null;
  let keyLost = false;
  if (r?.keyCipher) {
    try {
      apiKey = await open(instanceId, r.keyCipher, 'key');
    } catch {
      keyLost = true;
    }
  }
  const settings = cleanSettings(r?.settings);
  return {
    instanceId,
    apiKey,
    keyLost,
    keySource: (r?.keySource as Site['keySource']) ?? '',
    workspace: r?.workspace ?? null,
    settings,
  };
}

export async function connected(instanceId: string): Promise<Site & { apiKey: string }> {
  const s = await site(instanceId);
  if (s.keyLost) throw new HttpError(409, 'VocalStack can no longer read this site’s key. Connect again from Settings.', 'key_rejected');
  if (!s.apiKey) throw new HttpError(409, 'Connect VocalStack first, from the VocalStack page in this site’s dashboard.', 'not_connected');
  return s as Site & { apiKey: string };
}

async function write(instanceId: string, fields: Partial<Row>): Promise<void> {
  const r = await row(instanceId);
  if (r?._id) {
    await patch(SITES, r._id, sets(fields));
    return;
  }
  try {
    await insert(SITES, { _id: instanceId, instanceId, ...fields });
  } catch (e) {
    const again = await row(instanceId);
    if (!again?._id) throw e;
    await patch(SITES, again._id, sets(fields));
  }
}

export async function setKey(instanceId: string, key: string, source: 'connect' | 'pasted', workspace: Workspace | null): Promise<void> {
  await write(instanceId, { keyCipher: await seal(instanceId, key, 'key'), keySource: source, workspace });
}

export async function clearKey(instanceId: string): Promise<void> {
  await write(instanceId, { keyCipher: '', keySource: '', workspace: null });
}

export async function setWorkspace(instanceId: string, workspace: Workspace | null): Promise<void> {
  await write(instanceId, { workspace });
}

export async function setSettings(instanceId: string, settings: Settings): Promise<void> {
  await write(instanceId, { settings: cleanSettings(settings) });
}

export async function pendingOf(subjectId: string): Promise<Pending | null> {
  if (!subjectId) return null;
  const r = (await get(CONNECTS, subjectId, { consistentRead: true }).catch(() => null)) as (Pending & { _id: string }) | null;
  return r ? { state: r.state, verifier: r.verifier, redirect: r.redirect, at: Number(r.at) } : null;
}

export async function setPending(subjectId: string, pending: Pending | null): Promise<void> {
  if (!subjectId) throw new HttpError(403, 'Only the site’s owners and collaborators can do this, from the Wix dashboard.', 'forbidden');
  if (pending) await save(CONNECTS, { _id: subjectId, ...pending });
  else await remove(CONNECTS, subjectId).catch(() => undefined);
}

async function rowsToday(kind: UsageKind, extra?: { who?: string }): Promise<{ list: UsageRow[]; full: boolean }> {
  let q = query(USAGE).eq('day', today()).eq('kind', kind);
  if (extra?.who !== undefined) q = q.eq('who', extra.who);
  const r = await q.limit(1000).find({ consistentRead: true });
  return { list: r.items as UsageRow[], full: r.hasNext() };
}

export async function usedToday(kind: UsageKind): Promise<number> {
  const { list } = await rowsToday(kind);
  return list.reduce((a, x) => a + Math.max(0, Number(x.seconds) || 0), 0);
}

export async function usageToday(): Promise<Usage> {
  const [recordSeconds, uploadSeconds, autoSeconds] = await Promise.all([usedToday('record'), usedToday('upload'), usedToday('auto')]);
  return { day: today(), recordSeconds, uploadSeconds, autoSeconds };
}

export async function usageRow(id: string): Promise<UsageRow | null> {
  return ((await get(USAGE, id, { consistentRead: true }).catch(() => null)) as UsageRow | null) ?? null;
}

export async function reserveUsage(
  kind: UsageKind,
  seconds: number,
  capSeconds: number,
  fields: { _id?: string; who?: string; key?: string; fileId?: string } = {},
  message = 'This is used up on this site for today. Try again tomorrow.',
): Promise<UsageRow> {
  const reserved = Math.max(0, Math.round(seconds));
  const payload: Record<string, unknown> = { ...fields, day: today(), kind, seconds: reserved, state: 'reserved', at: Date.now() };
  const mine = (await insert(USAGE, payload)) as unknown as UsageRow;
  try {
    const { list, full } = await rowsToday(kind);
    const used = list.reduce((a, x) => a + Math.max(0, Number(x.seconds) || 0), 0) + (list.some((x) => x._id === mine._id) ? 0 : reserved);
    if (full || used > capSeconds) throw new HttpError(429, message, 'day_limit');
  } catch (e) {
    await remove(USAGE, mine._id).catch(() => undefined);
    throw e;
  }
  return mine;
}

export async function claimSlot(nonce: string, whoId: string, perVisitor: number, perSite: number): Promise<UsageRow> {
  const payload: Record<string, unknown> = { _id: `slot-${nonce}`, day: today(), kind: 'slot', seconds: 0, state: 'issued', who: whoId, key: nonce, at: Date.now() };
  const mine = (await insert(USAGE, payload)) as unknown as UsageRow;
  try {
    const [site, visitor] = await Promise.all([countToday('slot'), countToday('slot', whoId)]);
    if (visitor > perVisitor) throw new HttpError(429, 'You have sent the most files allowed today. Try again tomorrow.', 'visitor_limit');
    if (site > perSite) throw new HttpError(429, 'Uploads on this site are used up for today. Try again tomorrow.', 'day_limit');
  } catch (e) {
    await remove(USAGE, mine._id).catch(() => undefined);
    throw e;
  }
  return mine;
}

export async function countToday(kind: UsageKind, whoId?: string): Promise<number> {
  const { list, full } = await rowsToday(kind, whoId === undefined ? undefined : { who: whoId });
  return full ? Number.MAX_SAFE_INTEGER : list.length;
}

export async function updateUsage(id: string, fields: Partial<Omit<UsageRow, '_id'>>): Promise<void> {
  await patch(USAGE, id, sets(fields));
}

export async function releaseUsage(id: string): Promise<void> {
  await remove(USAGE, id).catch(() => undefined);
}

export async function settleUsage(id: string, actual: number): Promise<boolean> {
  if (!id) return false;
  const r = await usageRow(id);
  if (!r || r.state === 'settled') return false;
  await updateUsage(id, { seconds: Math.max(0, Math.round(actual)), state: 'settled' });
  return true;
}

export async function staleUsage(kind: UsageKind, state: string, olderThanMs: number, limit: number): Promise<UsageRow[]> {
  const r = await query(USAGE).eq('kind', kind).eq('state', state).lt('at', Date.now() - olderThanMs).limit(limit).find();
  return r.items as UsageRow[];
}

export async function forget(instanceId: string): Promise<void> {
  const r = await row(instanceId);
  if (r?._id) await remove(SITES, r._id);
}
