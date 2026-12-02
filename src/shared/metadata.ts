export const SYSTEM_KEYS = ['recordedAt', 'location', 'event', 'description', 'externalId', 'externalUrl', 'episode', 'license'] as const;
export type SystemKey = (typeof SYSTEM_KEYS)[number];

export type MetaValue = string | number | boolean | string[];
export type Metadata = Partial<Record<SystemKey, string | number | null>> & { custom?: Record<string, MetaValue> };
export type MetadataPatch = Partial<Record<SystemKey, string | number | null>> & { custom?: Record<string, MetaValue | null> };

export type MetaMapping = {
  externalId: 'fileId' | 'off';
  externalUrl: 'fileUrl' | 'off';
  recordedAt: 'uploadedAt' | 'off';
  description: 'fileName' | 'off';
  location: string;
  event: string;
  license: string;
  custom: { key: string; value: string }[];
  tags: string[];
  labelsAsTags: boolean;
};

export const DEFAULT_MAPPING: MetaMapping = {
  externalId: 'fileId',
  externalUrl: 'off',
  recordedAt: 'off',
  description: 'off',
  location: '',
  event: '',
  license: '',
  custom: [],
  tags: [],
  labelsAsTags: false,
};

export type MediaContent = { id: string; name?: string | null; url?: string | null; createdAt?: string | Date | null; labels?: string[] | null };

const KEY = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function names(list: unknown, max: number): string[] {
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const x of list) {
    const n = text(x, 40);
    if (n && !out.some((o) => o.toLowerCase() === n.toLowerCase())) out.push(n);
    if (out.length >= max) break;
  }
  return out;
}

export function validCustomKey(k: string): boolean {
  return KEY.test(k) && !(SYSTEM_KEYS as readonly string[]).includes(k) && k !== 'custom';
}

export function cleanMapping(input: unknown, base: MetaMapping = DEFAULT_MAPPING): MetaMapping {
  const m = obj(input);
  const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T => (allowed.includes(v as T) ? (v as T) : fallback);
  const custom = Array.isArray(m.custom)
    ? m.custom
        .map((c) => ({ key: text(obj(c).key, 40), value: text(obj(c).value, 500) }))
        .filter((c, i, all) => validCustomKey(c.key) && all.findIndex((o) => o.key.toLowerCase() === c.key.toLowerCase()) === i)
        .slice(0, 20)
    : base.custom;
  return {
    externalId: pick(m.externalId, ['fileId', 'off'] as const, base.externalId),
    externalUrl: pick(m.externalUrl, ['fileUrl', 'off'] as const, base.externalUrl),
    recordedAt: pick(m.recordedAt, ['uploadedAt', 'off'] as const, base.recordedAt),
    description: pick(m.description, ['fileName', 'off'] as const, base.description),
    location: m.location === undefined ? base.location : text(m.location, 500),
    event: m.event === undefined ? base.event : text(m.event, 500),
    license: m.license === undefined ? base.license : text(m.license, 500),
    custom,
    tags: m.tags === undefined ? base.tags : names(m.tags, 20),
    labelsAsTags: typeof m.labelsAsTags === 'boolean' ? m.labelsAsTags : base.labelsAsTags,
  };
}

function iso(v: string | Date | null | undefined): string {
  if (!v) return '';
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function desiredFor(file: MediaContent, m: MetaMapping): { metadata: Metadata; tags: string[] } {
  const md: Metadata = {};
  if (m.externalId === 'fileId' && file.id) md.externalId = file.id.slice(0, 200);
  if (m.externalUrl === 'fileUrl' && /^https:\/\//.test(file.url ?? '')) md.externalUrl = String(file.url);
  const at = m.recordedAt === 'uploadedAt' ? iso(file.createdAt) : '';
  if (at) md.recordedAt = at;
  if (m.description === 'fileName' && file.name?.trim()) md.description = file.name.trim().slice(0, 500);
  if (m.location) md.location = m.location;
  if (m.event) md.event = m.event;
  if (m.license) md.license = m.license;
  const custom: Record<string, MetaValue> = {};
  for (const c of m.custom) if (c.value) custom[c.key] = c.value;
  if (Object.keys(custom).length) md.custom = custom;
  const tags = names([...m.tags, ...(m.labelsAsTags ? (file.labels ?? []).filter((l) => !/^vocalstack-/i.test(l) && !/^_/.test(l)) : [])], 30);
  return { metadata: md, tags };
}

export function metadataPatch(desired: Metadata, previous: Metadata | null): MetadataPatch {
  const out: MetadataPatch = {};
  for (const k of SYSTEM_KEYS) {
    const v = desired[k];
    if (v !== undefined && v !== null && v !== '') {
      if (!previous || previous[k] !== v) out[k] = v;
    } else if (previous && previous[k] !== undefined && previous[k] !== null && previous[k] !== '') out[k] = null;
  }
  const custom: Record<string, MetaValue | null> = {};
  const was = previous?.custom ?? {};
  const now = desired.custom ?? {};
  for (const [k, v] of Object.entries(now)) if (!previous || JSON.stringify(was[k]) !== JSON.stringify(v)) custom[k] = v;
  for (const k of Object.keys(was)) if (!(k in now)) custom[k] = null;
  if (Object.keys(custom).length) out.custom = custom;
  return out;
}

export function isEmptyPatch(p: MetadataPatch): boolean {
  return Object.keys(p).length === 0;
}

export function tagPlan(current: string[], desired: string[], previous: string[]): { add: string[]; remove: string[] } {
  const low = (l: string[]) => new Set(l.map((x) => x.toLowerCase()));
  const has = low(current);
  const want = low(desired);
  return {
    add: desired.filter((t) => !has.has(t.toLowerCase())),
    remove: previous.filter((t) => !want.has(t.toLowerCase()) && has.has(t.toLowerCase())),
  };
}

export function stamp(desired: { metadata: Metadata; tags: string[] }): string {
  const sorted = (o: unknown): unknown =>
    Array.isArray(o) ? o.map(sorted) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, sorted(v)])) : o;
  return JSON.stringify(sorted({ m: desired.metadata, t: [...desired.tags].map((t) => t.toLowerCase()).sort() }));
}

export type FieldDef = { key: string; label: string; type: string; public: boolean; system: boolean; position: number; options?: string[] };
export type MetaLine = { key: string; label: string; type: string; value: string };

export function formatValue(v: unknown, type: string): string {
  if (v === null || v === undefined || v === '') return '';
  if (Array.isArray(v)) return v.map(String).join(', ');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (type === 'date' && typeof v === 'string') return v.slice(0, 10);
  if (type === 'datetime' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.replace('T', ' ').replace(/(:\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/, '$1 $3').trim();
  return String(v);
}

export function metadataLines(md: Metadata | null | undefined, fields: FieldDef[], onlyPublic: boolean): MetaLine[] {
  if (!md) return [];
  const out: (MetaLine & { position: number })[] = [];
  for (const f of fields) {
    if (onlyPublic && !f.public) continue;
    const raw = f.system ? (md as Record<string, unknown>)[f.key] : md.custom?.[f.key] ?? Object.entries(md.custom ?? {}).find(([k]) => k.toLowerCase() === f.key.toLowerCase())?.[1];
    const value = formatValue(raw, f.type);
    if (value) out.push({ key: f.key, label: f.label || f.key, type: f.type, value, position: f.position });
  }
  if (!onlyPublic) {
    for (const [k, v] of Object.entries(md.custom ?? {})) {
      if (fields.some((f) => !f.system && f.key.toLowerCase() === k.toLowerCase())) continue;
      const value = formatValue(v, 'text');
      if (value) out.push({ key: k, label: k, type: 'text', value, position: 1e6 });
    }
  }
  return out.sort((a, b) => a.position - b.position).map(({ position: _p, ...l }) => l);
}

export function parseFilter(input: string): { key: string; value: string } | null {
  const m = /^\s*([A-Za-z][A-Za-z0-9_]{0,39})\s*[=:]\s*(.+?)\s*$/.exec(input ?? '');
  return m ? { key: m[1], value: m[2].slice(0, 200) } : null;
}

export type PublicColumns = {
  recordedAt: string;
  location: string;
  event: string;
  description: string;
  externalId: string;
  externalUrl: string;
  episode: number | null;
  license: string;
  metadata: Record<string, MetaValue>;
};

export function publicColumns(md: Metadata | null | undefined, fields: FieldDef[]): PublicColumns {
  const open = new Map(fields.filter((f) => f.public).map((f) => [`${f.system ? 's' : 'c'}:${f.key.toLowerCase()}`, f]));
  const sys = (k: SystemKey): unknown => (open.has(`s:${k.toLowerCase()}`) ? md?.[k] : undefined);
  const str = (k: SystemKey) => {
    const v = sys(k);
    return v === undefined || v === null ? '' : String(v);
  };
  const ep = sys('episode');
  const custom: Record<string, MetaValue> = {};
  for (const [k, v] of Object.entries(md?.custom ?? {})) {
    const f = open.get(`c:${k.toLowerCase()}`);
    if (f && v !== null && v !== undefined && v !== '') custom[f.key] = v;
  }
  return {
    recordedAt: str('recordedAt'),
    location: str('location'),
    event: str('event'),
    description: str('description'),
    externalId: str('externalId'),
    externalUrl: /^https?:\/\//.test(str('externalUrl')) ? str('externalUrl') : '',
    episode: typeof ep === 'number' && Number.isFinite(ep) ? ep : null,
    license: str('license'),
    metadata: custom,
  };
}
