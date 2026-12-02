import { HttpError } from './http';
import type { Site } from './sites';
import { VocalStack } from './vocalstack';
import { cached, forgetCached } from './widgets';
import { isEmptyPatch, metadataLines, metadataPatch, tagPlan, type FieldDef, type Metadata, type MetaLine } from '../shared/metadata';

type Keyed = Site & { apiKey: string };
type TagRow = { id: string; name: string };

export async function metadataFields(s: Keyed): Promise<FieldDef[]> {
  return cached(`fields|${s.instanceId}`, 5 * 60_000, async () => {
    const data = await new VocalStack(s.apiKey).get('/v1/metadata-fields').catch(() => null);
    const list: any[] = Array.isArray(data?.fields) ? data.fields : [];
    return list.map((f) => ({ key: String(f.key), label: String(f.label ?? f.key), type: String(f.type ?? 'text'), public: Boolean(f.public), system: Boolean(f.system), position: Number(f.position ?? 0), options: Array.isArray(f.options) ? f.options.map(String) : [] }));
  });
}

export async function publicMetadata(s: Keyed, metadata: Metadata | null | undefined): Promise<MetaLine[]> {
  if (!metadata || !Object.keys(metadata).length) return [];
  return metadataLines(metadata, await metadataFields(s), true);
}

async function allTags(vs: VocalStack): Promise<TagRow[]> {
  const out: TagRow[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const page = await vs.get('/v1/tags', { cursor, limit: 500 });
    for (const t of page?.tags ?? []) out.push({ id: String(t.id), name: String(t.name ?? '') });
    cursor = page?.nextCursor || undefined;
    if (!cursor) break;
  }
  return out;
}

export function clashMessage(externalId: string): string {
  return `Another transcription in this VocalStack workspace already has the external id “${externalId}”. Clear it there, or set External id to Off in Settings.`;
}

export function isClash(e: unknown): boolean {
  return e instanceof HttpError && e.status === 409 && e.code === 'conflict';
}

export async function sendMetadata(s: Keyed, transcriptionId: string, metadata: Metadata, previous: Metadata | null): Promise<void> {
  const patch = metadataPatch(metadata, previous);
  if (isEmptyPatch(patch)) return;
  try {
    await new VocalStack(s.apiKey).patch(`/v1/transcriptions/${encodeURIComponent(transcriptionId)}`, { metadata: patch });
  } catch (e) {
    if (isClash(e) && typeof patch.externalId === 'string') throw new HttpError(409, clashMessage(patch.externalId), 'external_id_taken');
    throw e;
  }
}

export async function sendTags(s: Keyed, transcriptionId: string, current: string[], desired: string[], previous: string[]): Promise<void> {
  const plan = tagPlan(current, desired, previous);
  if (!plan.add.length && !plan.remove.length) return;
  const vs = new VocalStack(s.apiKey);
  let known = await allTags(vs);
  const find = (n: string) => known.find((t) => t.name.toLowerCase() === n.toLowerCase());
  for (const name of plan.add) {
    let tag = find(name);
    if (!tag) {
      try {
        const made = await vs.post('/v1/tags', { name });
        tag = { id: String(made.id), name: String(made.name ?? name) };
        known.push(tag);
      } catch (e) {
        if (!(e instanceof HttpError && e.status === 409)) throw e;
        known = await allTags(vs);
        tag = find(name);
        if (!tag) throw e;
      }
      forgetCached(`tags|${s.instanceId}`);
    }
    await vs.post(`/v1/tags/${encodeURIComponent(tag.id)}/transcriptions`, { add: [transcriptionId] });
  }
  for (const name of plan.remove) {
    const tag = find(name);
    if (tag) await vs.post(`/v1/tags/${encodeURIComponent(tag.id)}/transcriptions`, { remove: [transcriptionId] });
  }
}
