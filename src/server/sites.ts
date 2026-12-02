import { auth } from '@wix/essentials';
import { items } from '@wix/data';
import { SITES } from './config';
import { open, seal } from './crypto';
import { HttpError } from './http';

export type Workspace = { id: string; name: string; personal: boolean; iconUrl: string | null };

export type WidgetLimits = {
  record: { who: 'nobody' | 'members' | 'anyone'; maxMinutesPerDay: number; maxMinutesPerSession: number };
  upload: { who: 'nobody' | 'members' | 'anyone'; maxMinutesPerDay: number; maxFileMb: number };
  publicTags: string[];
};

export type Settings = {
  autoTranscribe: boolean;
  language: string;
  speakers: 'auto' | 'on' | 'off';
  copyToCms: boolean;
  limits: WidgetLimits;
};

export const DEFAULT_SETTINGS: Settings = {
  autoTranscribe: false,
  language: '',
  speakers: 'auto',
  copyToCms: true,
  limits: {
    record: { who: 'nobody', maxMinutesPerDay: 60, maxMinutesPerSession: 30 },
    upload: { who: 'nobody', maxMinutesPerDay: 60, maxFileMb: 200 },
    publicTags: [],
  },
};

export type Pending = { state: string; verifier: string; redirect: string; at: number };
export type Usage = { day: string; recordSeconds: number; uploadSeconds: number };

type Row = {
  _id?: string;
  instanceId: string;
  keyCipher?: string;
  keySource?: string;
  workspace?: Workspace | null;
  settings?: Partial<Settings>;
  pending?: Pending | null;
  usage?: Usage | null;
};

export type Site = {
  instanceId: string;
  apiKey: string | null;
  keySource: 'connect' | 'pasted' | '';
  workspace: Workspace | null;
  settings: Settings;
  pending: Pending | null;
  usage: Usage;
};

const query = auth.elevate(items.query);
const insert = auth.elevate(items.insert);
const update = auth.elevate(items.update);
const remove = auth.elevate(items.remove);

async function row(instanceId: string): Promise<Row | null> {
  const r = await query(SITES).eq('instanceId', instanceId).limit(1).find();
  return (r.items[0] as Row | undefined) ?? null;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function merge(s: Partial<Settings> | undefined): Settings {
  const l = (s?.limits ?? {}) as Partial<WidgetLimits>;
  return {
    ...DEFAULT_SETTINGS,
    ...(s ?? {}),
    limits: {
      record: { ...DEFAULT_SETTINGS.limits.record, ...(l.record ?? {}) },
      upload: { ...DEFAULT_SETTINGS.limits.upload, ...(l.upload ?? {}) },
      publicTags: Array.isArray(l.publicTags) ? l.publicTags.map(String) : [],
    },
  };
}

export async function site(instanceId: string): Promise<Site> {
  const r = await row(instanceId);
  let apiKey: string | null = null;
  if (r?.keyCipher) {
    try {
      apiKey = await open(instanceId, r.keyCipher);
    } catch {
      apiKey = null;
    }
  }
  const usage = r?.usage && r.usage.day === today() ? r.usage : { day: today(), recordSeconds: 0, uploadSeconds: 0 };
  return {
    instanceId,
    apiKey,
    keySource: (r?.keySource as Site['keySource']) ?? '',
    workspace: r?.workspace ?? null,
    settings: merge(r?.settings),
    pending: r?.pending ?? null,
    usage,
  };
}

export async function connected(instanceId: string): Promise<Site & { apiKey: string }> {
  const s = await site(instanceId);
  if (!s.apiKey) throw new HttpError(409, 'Connect VocalStack first, from the VocalStack page in this site’s dashboard.', 'not_connected');
  return s as Site & { apiKey: string };
}

async function save(instanceId: string, patch: Partial<Row>): Promise<void> {
  const r = await row(instanceId);
  if (r?._id) await update(SITES, { ...r, ...patch, _id: r._id, instanceId });
  else await insert(SITES, { instanceId, ...patch });
}

export async function setKey(instanceId: string, key: string, source: 'connect' | 'pasted', workspace: Workspace | null): Promise<void> {
  await save(instanceId, { keyCipher: await seal(instanceId, key), keySource: source, workspace, pending: null });
}

export async function clearKey(instanceId: string): Promise<void> {
  await save(instanceId, { keyCipher: '', keySource: '', workspace: null, pending: null });
}

export async function setWorkspace(instanceId: string, workspace: Workspace | null): Promise<void> {
  await save(instanceId, { workspace });
}

export async function setPending(instanceId: string, pending: Pending | null): Promise<void> {
  await save(instanceId, { pending });
}

export async function setSettings(instanceId: string, settings: Settings): Promise<void> {
  await save(instanceId, { settings: merge(settings) });
}

export async function addUsage(instanceId: string, kind: 'record' | 'upload', seconds: number): Promise<Usage> {
  const s = await site(instanceId);
  const u = { ...s.usage };
  if (kind === 'record') u.recordSeconds += Math.max(0, Math.round(seconds));
  else u.uploadSeconds += Math.max(0, Math.round(seconds));
  await save(instanceId, { usage: u });
  return u;
}

export async function settleUsage(instanceId: string, kind: 'record' | 'upload', key: string, day: string, reserved: number, actual: number): Promise<boolean> {
  if (day !== today()) return false;
  const r = await row(instanceId);
  const base = r?.usage && r.usage.day === today() ? r.usage : { day: today(), recordSeconds: 0, uploadSeconds: 0 };
  const settled = Array.isArray((base as Usage & { settled?: string[] }).settled) ? [...(base as Usage & { settled?: string[] }).settled!] : [];
  if (settled.includes(key)) return false;
  const diff = Math.round(Math.max(0, actual) - Math.max(0, reserved));
  const u = { ...base, settled: [...settled, key].slice(-300) };
  if (kind === 'record') u.recordSeconds = Math.max(0, u.recordSeconds + diff);
  else u.uploadSeconds = Math.max(0, u.uploadSeconds + diff);
  await save(instanceId, { usage: u });
  return true;
}

export async function forget(instanceId: string): Promise<void> {
  const r = await row(instanceId);
  if (r?._id) await remove(SITES, r._id);
}
