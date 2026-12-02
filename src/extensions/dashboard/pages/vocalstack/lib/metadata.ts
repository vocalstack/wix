import { seg, vs, VsError } from './client';
import { SYSTEM_KEYS, validCustomKey, type Metadata, type MetadataPatch, type MetaValue } from '../../../../../shared/metadata';

export type { Metadata, MetadataPatch, MetaValue };

export type FieldType = 'text' | 'long_text' | 'number' | 'boolean' | 'date' | 'datetime' | 'link' | 'choice' | 'multi_choice';

export type MetadataField = { id: string; key: string; label: string; type: FieldType; public: boolean; system: boolean; position: number; options?: string[] };

export type TxMetadata = Metadata;

export type Draft = Record<string, MetaValue | null>;

export const SYSTEM_FIELDS: MetadataField[] = [
  { id: 'recordedAt', key: 'recordedAt', label: 'Recorded', type: 'datetime', public: false, system: true, position: 0 },
  { id: 'location', key: 'location', label: 'Location', type: 'text', public: false, system: true, position: 1 },
  { id: 'event', key: 'event', label: 'Event', type: 'text', public: false, system: true, position: 2 },
  { id: 'description', key: 'description', label: 'Description', type: 'long_text', public: false, system: true, position: 3 },
  { id: 'externalId', key: 'externalId', label: 'External id', type: 'text', public: false, system: true, position: 4 },
  { id: 'externalUrl', key: 'externalUrl', label: 'External link', type: 'link', public: false, system: true, position: 5 },
  { id: 'episode', key: 'episode', label: 'Episode', type: 'number', public: false, system: true, position: 6 },
  { id: 'license', key: 'license', label: 'License', type: 'text', public: false, system: true, position: 7 },
];

export const TYPE_OPTIONS: { id: FieldType; value: string }[] = [
  { id: 'text', value: 'Text' },
  { id: 'long_text', value: 'Long text' },
  { id: 'number', value: 'Number' },
  { id: 'boolean', value: 'Yes or no' },
  { id: 'date', value: 'Date' },
  { id: 'datetime', value: 'Date and time' },
  { id: 'link', value: 'Link' },
  { id: 'choice', value: 'One choice' },
  { id: 'multi_choice', value: 'Several choices' },
];

export function typeLabel(t: string): string {
  return TYPE_OPTIONS.find((o) => o.id === t)?.value ?? t;
}

export const isChoice = (t: string) => t === 'choice' || t === 'multi_choice';

export function isSystemKey(key: string): boolean {
  return (SYSTEM_KEYS as readonly string[]).includes(key);
}

function cleanField(f: any): MetadataField {
  return {
    id: String(f?.id ?? f?.key ?? ''),
    key: String(f?.key ?? ''),
    label: String(f?.label || f?.key || ''),
    type: (String(f?.type ?? 'text') as FieldType) || 'text',
    public: Boolean(f?.public),
    system: Boolean(f?.system),
    position: Number(f?.position ?? 0),
    options: Array.isArray(f?.options) ? f.options.map(String) : [],
  };
}

let fieldsP: Promise<MetadataField[]> | null = null;

export function loadFields(fresh = false): Promise<MetadataField[]> {
  if (fresh) fieldsP = null;
  fieldsP ??= vs<{ fields: unknown[] }>('metadata-fields')
    .then((r) => (Array.isArray(r?.fields) ? r.fields.map(cleanField) : SYSTEM_FIELDS).sort((a, b) => a.position - b.position))
    .catch((e) => {
      fieldsP = null;
      throw e;
    });
  return fieldsP;
}

export async function createField(body: { label: string; key?: string; type: FieldType; options?: string[]; public: boolean }): Promise<MetadataField> {
  const f = cleanField(await vs('metadata-fields', { method: 'POST', body }));
  fieldsP = null;
  return f;
}

export async function updateField(id: string, body: { label?: string; type?: FieldType; options?: string[]; public?: boolean; position?: number }): Promise<MetadataField> {
  const f = cleanField(await vs(`metadata-fields/${seg(id)}`, { method: 'PATCH', body }));
  fieldsP = null;
  return f;
}

export async function deleteField(id: string): Promise<void> {
  await vs(`metadata-fields/${seg(id)}`, { method: 'DELETE' });
  fieldsP = null;
}

export function keyFromLabel(label: string): string {
  const words = label
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const k = words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('');
  return k.replace(/^[^A-Za-z]+/, '').slice(0, 40);
}

export const validKey = validCustomKey;

function customOf(md: TxMetadata | null | undefined, key: string): MetaValue | undefined {
  const c = md?.custom ?? {};
  if (key in c) return c[key];
  const found = Object.keys(c).find((k) => k.toLowerCase() === key.toLowerCase());
  return found ? c[found] : undefined;
}

export function valueOf(md: TxMetadata | null | undefined, f: MetadataField): MetaValue | null {
  const v = f.system ? (md as Record<string, unknown> | null | undefined)?.[f.key] : customOf(md, f.key);
  if (v === undefined || v === null || v === '') return null;
  if (Array.isArray(v)) return v.length ? v.map(String) : null;
  return v as MetaValue;
}

export function draftOf(md: TxMetadata | null | undefined, fields: MetadataField[]): Draft {
  const d: Draft = {};
  for (const f of fields) d[f.key] = valueOf(md, f);
  return d;
}

function empty(v: MetaValue | null | undefined): boolean {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

function same(a: MetaValue | null | undefined, b: MetaValue | null | undefined): boolean {
  if (empty(a) && empty(b)) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}

function normalized(v: MetaValue | null, f: MetadataField): MetaValue | null {
  if (empty(v)) return null;
  if (typeof v === 'string' && f.type !== 'long_text') return v.trim() || null;
  return v;
}

export function buildPatch(original: Draft, draft: Draft, fields: MetadataField[]): MetadataPatch {
  const out: MetadataPatch = {};
  const custom: Record<string, MetaValue | null> = {};
  for (const f of fields) {
    const now = normalized(draft[f.key] ?? null, f);
    if (same(original[f.key] ?? null, now)) continue;
    if (f.system) (out as Record<string, unknown>)[f.key] = now;
    else custom[f.key] = now;
  }
  if (Object.keys(custom).length) out.custom = custom;
  return out;
}

export function patchIsEmpty(p: MetadataPatch): boolean {
  return Object.keys(p).length === 0;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function problemOf(v: MetaValue | null, f: MetadataField): string {
  if (empty(v)) return '';
  switch (f.type) {
    case 'text':
      return typeof v === 'string' && v.length > 500 ? 'At most 500 characters.' : '';
    case 'long_text':
      return typeof v === 'string' && v.length > 10000 ? 'At most 10,000 characters.' : '';
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) ? '' : 'Write a number.';
    case 'link': {
      if (typeof v !== 'string') return 'Write a link.';
      try {
        const u = new URL(v.trim());
        return u.protocol === 'http:' || u.protocol === 'https:' ? '' : 'Write a link that starts with https://';
      } catch {
        return 'Write a full link, such as https://example.com/page';
      }
    }
    case 'date':
      return typeof v === 'string' && DATE.test(v) ? '' : 'Pick a date.';
    case 'datetime':
      return typeof v === 'string' && (DATE.test(v) || !Number.isNaN(Date.parse(v))) ? '' : 'Pick a date.';
    case 'choice':
      return typeof v === 'string' && (f.options ?? []).includes(v) ? '' : 'Pick one of the choices.';
    case 'multi_choice':
      return Array.isArray(v) && v.every((x) => (f.options ?? []).includes(x)) ? '' : 'Pick from the choices.';
    default:
      return '';
  }
}

export function problems(draft: Draft, fields: MetadataField[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const p = problemOf(draft[f.key] ?? null, f);
    if (p) out[f.key] = p;
  }
  return out;
}

export function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseLocal(v: string | null | undefined): Date | undefined {
  if (!v) return undefined;
  if (DATE.test(v)) {
    const [y, m, d] = v.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  const t = Date.parse(v);
  return Number.isNaN(t) ? undefined : new Date(t);
}

export function display(v: MetaValue | null, f: MetadataField): string {
  if (empty(v)) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return v.toLocaleString();
  if ((f.type === 'date' || f.type === 'datetime') && typeof v === 'string') {
    const d = parseLocal(v);
    if (!d) return v;
    if (DATE.test(v)) return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  return String(v);
}

export function metadataError(e: unknown, patch: MetadataPatch): string {
  if (e instanceof VsError && e.status === 409) {
    const id = typeof patch.externalId === 'string' ? patch.externalId : '';
    return id ? `Another transcription in this workspace already has the external id “${id}”. Use another one, or clear it on the other transcription first.` : 'Another transcription in this workspace already has this external id.';
  }
  if (e instanceof VsError && e.status === 403) return 'The key this site is connected with cannot add metadata fields. Add the field in Settings first, or connect with a key that reaches the whole workspace.';
  if (e instanceof VsError && e.status === 404 && /metadata/i.test(e.message)) return 'Metadata is not available on VocalStack yet. Try again later.';
  return e instanceof Error ? e.message : 'The metadata could not be saved.';
}
