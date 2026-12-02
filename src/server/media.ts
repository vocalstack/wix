import { auth } from '@wix/essentials';
import { items } from '@wix/data';
import { files } from '@wix/media';
import { APP_NAMESPACE } from './config';
import { HttpError } from './http';
import { settleUsage, type Settings, type Site } from './sites';
import { messageOf, vsRequest } from './proxy';
import { syncTranscript, transcriptsFor } from './transcripts';
import { VocalStack } from './vocalstack';
import { clashMessage, sendMetadata, sendTags } from './metadata';
import { desiredFor, stamp, type Metadata } from '../shared/metadata';

export const JOBS = `${APP_NAMESPACE}/jobs`;

export const PENDING = ['starting', 'queued', 'fetching', 'cropping', 'transcribing'];

export type Job = {
  _id?: string;
  fileId: string;
  displayName?: string;
  mediaType?: string;
  mediaUrl?: string;
  transcriptionId?: string;
  workspaceId?: string;
  state: string;
  pct?: number;
  error?: string;
  synced?: boolean;
  auto?: boolean;
  visitor?: boolean;
  usageId?: string;
  checkedAt?: number;
  sentMeta?: string;
  sentTags?: string[];
  metaStamp?: string;
  metaError?: string;
};

export type MediaFile = {
  id: string;
  name: string;
  mediaType: 'audio' | 'video';
  url: string;
  bytes: number | null;
  durationS: number | null;
  updatedAt: string | null;
  thumbnail: string | null;
  job: Job | null;
  published: boolean;
};

const query = auth.elevate(items.query);
const insert = auth.elevate(items.insert);
const update = auth.elevate(items.update);
const remove = auth.elevate(items.remove);
const listFiles = auth.elevate(files.listFiles);
const searchFiles = auth.elevate(files.searchFiles);
const getFile = auth.elevate(files.getFileDescriptor);
const downloadUrl = auth.elevate(files.generateFileDownloadUrl);

type Descriptor = files.FileDescriptor;

function kindOf(d: { mediaType?: string }): 'audio' | 'video' | null {
  if (d.mediaType === 'AUDIO') return 'audio';
  if (d.mediaType === 'VIDEO') return 'video';
  return null;
}

function positive(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

export function durationOf(d: Descriptor): number | null {
  const m = d.media as { audio?: { duration?: number | null }; video?: unknown } | undefined;
  const a = positive(m?.audio?.duration);
  if (a) return a;
  const v = m?.video;
  if (!v || typeof v !== 'object') return null;
  const o = v as { durationInSeconds?: unknown; duration?: unknown; resolutions?: { durationInSeconds?: unknown }[] | null };
  const s = positive(o.durationInSeconds);
  if (s) return s;
  const ms = positive(o.duration);
  if (ms) return ms / 1000;
  const r = (o.resolutions ?? []).map((x) => positive(x?.durationInSeconds)).filter((x): x is number => x !== null);
  return r.length ? Math.max(...r) : null;
}

function contentOf(d: Descriptor) {
  return { id: d._id ?? '', name: d.displayName ?? '', url: d.url ?? '', createdAt: d._createdDate ?? null, labels: d.labels ?? [] };
}

function sentOf(job: Job | null): Metadata | null {
  if (!job?.sentMeta) return null;
  try {
    return JSON.parse(job.sentMeta) as Metadata;
  } catch {
    return null;
  }
}

function thumbOf(d: Descriptor): string | null {
  const t = (d as { thumbnailUrl?: string | null }).thumbnailUrl;
  return typeof t === 'string' && t ? t : null;
}

export async function jobsFor(fileIds: string[]): Promise<Job[]> {
  if (!fileIds.length) return [];
  const r = await query(JOBS).hasSome('fileId', fileIds).limit(100).find();
  return r.items as Job[];
}

export async function jobOf(fileId: string): Promise<Job | null> {
  const r = await query(JOBS).eq('fileId', fileId).limit(1).find();
  return (r.items[0] as Job | undefined) ?? null;
}

export async function jobOfTranscription(transcriptionId: string): Promise<Job | null> {
  const r = await query(JOBS).eq('transcriptionId', transcriptionId).limit(1).find();
  return (r.items[0] as Job | undefined) ?? null;
}

export async function saveJob(job: Job): Promise<Job> {
  if (job._id) return (await update(JOBS, job)) as Job;
  return (await insert(JOBS, job)) as Job;
}

export async function forgetTranscriptionJob(transcriptionId: string): Promise<void> {
  const j = await jobOfTranscription(transcriptionId);
  if (j?._id) await remove(JOBS, j._id);
}

export async function listMedia(opts: { cursor?: string; search?: string; type?: string; limit?: number; site?: Site & { apiKey: string } }): Promise<{ files: MediaFile[]; nextCursor: string | null; total: number | null }> {
  const mediaTypes = (opts.type === 'audio' ? ['AUDIO'] : opts.type === 'video' ? ['VIDEO'] : ['AUDIO', 'VIDEO']) as ('AUDIO' | 'VIDEO')[];
  const paging = { limit: Math.max(1, Math.min(50, opts.limit ?? 20)), cursor: opts.cursor || undefined };
  const res = opts.search
    ? await searchFiles({ search: opts.search.slice(0, 200), mediaTypes, paging })
    : await listFiles({ mediaTypes, paging });
  const list = (res.files ?? []) as Descriptor[];
  const ids = list.map((f) => f._id ?? '').filter(Boolean);
  const jobs = await jobsFor(ids);
  const byFile = new Map(jobs.map((j) => [j.fileId, j]));
  const tids = jobs.map((j) => j.transcriptionId ?? '').filter(Boolean);
  const rows = await transcriptsFor(tids);
  const published = new Set(rows.map((r) => r.transcriptionId));
  const out: MediaFile[] = [];
  let resend = 3;
  for (const f of list) {
    const kind = kindOf(f);
    if (!kind || !f._id) continue;
    let job = byFile.get(f._id) ?? null;
    if (job && opts.site && resend > 0 && job.transcriptionId && !job.visitor && !PENDING.includes(job.state) && job.metaStamp !== stamp(desiredFor(contentOf(f), opts.site.settings.metadata))) {
      resend--;
      job = await syncMediaMetadata(opts.site, job, f).catch(() => job);
    }
    out.push({
      id: f._id,
      name: f.displayName ?? 'Untitled',
      mediaType: kind,
      url: f.url ?? '',
      bytes: f.sizeInBytes ? Number(f.sizeInBytes) : null,
      durationS: durationOf(f),
      updatedAt: f._updatedDate ? new Date(f._updatedDate).toISOString() : null,
      thumbnail: thumbOf(f),
      job,
      published: Boolean(job?.transcriptionId && published.has(job.transcriptionId)),
    });
  }
  const meta = res.nextCursor as { total?: number | null; cursors?: { next?: string | null } } | undefined;
  return { files: out, nextCursor: meta?.cursors?.next ?? null, total: meta?.total ?? null };
}

export async function startMediaJob(
  s: Site & { apiKey: string },
  fileId: string,
  opts: { language?: string; speakers?: Settings['speakers']; auto?: boolean; again?: boolean; maxDurationS?: number; usageId?: string } = {},
): Promise<Job> {
  const existing = await jobOf(fileId);
  if (existing && PENDING.includes(existing.state)) return existing;
  if (existing && opts.auto) return existing;
  let file: Descriptor;
  try {
    file = await getFile(fileId);
  } catch {
    throw new HttpError(404, 'This file is no longer in the Media Manager.', 'no_file');
  }
  const kind = kindOf(file);
  if (!kind) throw new HttpError(400, 'Only audio and video can be transcribed.', 'not_media');
  const name = (file.displayName || 'Media file').slice(0, 120);
  const link = await downloadUrl(fileId, { expirationInMinutes: 60 * 24, downloadFileName: name.slice(0, 100) });
  const url = link.downloadUrls?.[0]?.url;
  if (!url) throw new HttpError(502, 'Wix did not give a download address for this file.', 'no_url');
  const language = opts.language ?? s.settings.language;
  const speakers = opts.speakers ?? s.settings.speakers;
  const settings: Record<string, unknown> = { speakerLabels: speakers };
  if (language) settings.spokenLanguage = language;
  if (opts.maxDurationS) settings.maxDurationS = Math.max(60, Math.round(opts.maxDurationS));
  const desired = desiredFor(contentOf(file), s.settings.metadata);
  const externalId = typeof desired.metadata.externalId === 'string' ? desired.metadata.externalId : '';
  if (externalId && existing?.transcriptionId && sentOf(existing)?.externalId === externalId) {
    await new VocalStack(s.apiKey).patch(`/v1/transcriptions/${encodeURIComponent(existing.transcriptionId)}`, { metadata: { externalId: null } }).catch(() => undefined);
  }
  const job: Job = {
    ...(existing ?? {}),
    fileId,
    displayName: name,
    mediaType: kind,
    mediaUrl: file.url ?? '',
    workspaceId: s.workspace?.id ?? '',
    state: 'starting',
    pct: 0,
    error: '',
    synced: false,
    auto: Boolean(opts.auto),
    visitor: false,
    usageId: opts.usageId ?? '',
    checkedAt: Date.now(),
    transcriptionId: '',
    sentMeta: '',
    sentTags: [],
    metaStamp: '',
    metaError: '',
  };
  const saved = await saveJob(job);
  const idem = opts.auto ? `wix-auto-${fileId}` : `wix-${fileId}-${crypto.randomUUID()}`;
  const res = await vsRequest(s.apiKey, 'POST', 'transcriptions', { body: { url, name, settings, ...(Object.keys(desired.metadata).length ? { metadata: desired.metadata } : {}) }, headers: { 'Idempotency-Key': idem.slice(0, 200) } });
  const data = (await res.json().catch(() => null)) as { id?: string; job?: { state?: string; progress?: { pct?: number } } } | null;
  if (!res.ok || !data?.id) {
    const m = res.ok ? { status: 502, message: 'VocalStack did not start a job.', code: 'no_job' } : messageOf(res.status, data);
    if (res.status === 409 && m.code === 'conflict' && externalId) {
      m.message = clashMessage(externalId);
      m.code = 'external_id_taken';
    }
    await saveJob({ ...saved, state: 'failed', error: m.message });
    if (opts.usageId) await settleUsage(opts.usageId, 0).catch(() => undefined);
    throw new HttpError(m.status, m.message, m.code);
  }
  let started = await saveJob({ ...saved, transcriptionId: data.id, state: data.job?.state ?? 'queued', pct: data.job?.progress?.pct ?? 0, sentMeta: JSON.stringify(desired.metadata) });
  let metaError = '';
  try {
    await sendTags(s, data.id, [], desired.tags, []);
  } catch (e) {
    metaError = (e as Error).message;
  }
  started = await saveJob({ ...started, sentTags: desired.tags, metaStamp: metaError ? '' : stamp(desired), metaError });
  return started;
}

export async function syncMediaMetadata(s: Site & { apiKey: string }, job: Job, file?: Descriptor): Promise<Job> {
  if (!job.transcriptionId || job.visitor) return job;
  let d = file;
  if (!d) {
    try {
      d = await getFile(job.fileId);
    } catch {
      return job;
    }
  }
  const desired = desiredFor(contentOf(d), s.settings.metadata);
  const st = stamp(desired);
  if (job.metaStamp === st) return job;
  const id = encodeURIComponent(job.transcriptionId);
  const vs = new VocalStack(s.apiKey);
  try {
    const tx = await vs.get(`/v1/transcriptions/${id}`);
    const current: string[] = Array.isArray(tx?.tags) ? tx.tags.map((t: { name: string }) => String(t.name)) : [];
    await sendMetadata(s, job.transcriptionId, desired.metadata, sentOf(job));
    await sendTags(s, job.transcriptionId, current, desired.tags, job.sentTags ?? []);
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return job;
    const msg = (e as Error).message;
    return job.metaError === msg ? job : saveJob({ ...job, metaError: msg });
  }
  return saveJob({ ...job, sentMeta: JSON.stringify(desired.metadata), sentTags: desired.tags, metaStamp: st, metaError: '' });
}

export async function refreshJob(s: Site & { apiKey: string }, job: Job, allowSync: boolean): Promise<{ job: Job; synced: boolean }> {
  if (!job.transcriptionId) return { job, synced: false };
  const vs = new VocalStack(s.apiKey);
  let next = job;
  if (PENDING.includes(job.state)) {
    try {
      const remote = await vs.get(`/v1/transcriptions/${encodeURIComponent(job.transcriptionId)}/job`);
      const state = String(remote?.state ?? job.state);
      next = { ...job, checkedAt: Date.now() };
      if (state === 'done') next = { ...next, state: 'done', pct: 100, error: '' };
      else if (state === 'failed') next = { ...next, state: remote?.errorCode === 'stopped' ? 'stopped' : 'failed', error: String(remote?.error ?? 'The transcription failed.') };
      else next = { ...next, state, pct: Number(remote?.progress?.pct ?? job.pct ?? 0) };
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        next = { ...job, state: 'failed', error: 'This transcription is not in the workspace this site is connected to. Transcribe the file again.' };
      } else return { job, synced: false };
    }
    if (next.state !== job.state || next.pct !== job.pct || next.error !== job.error) next = await saveJob(next);
    if (next.usageId && !PENDING.includes(next.state)) {
      const tx = next.state === 'failed' ? null : await vs.get(`/v1/transcriptions/${encodeURIComponent(job.transcriptionId)}`).catch(() => null);
      if (next.state === 'failed' || tx) await settleUsage(next.usageId, Math.ceil(Number(tx?.durationS ?? 0))).catch(() => undefined);
    }
  }
  let synced = false;
  if (next.state === 'done' && !next.metaStamp && !next.visitor) next = await syncMediaMetadata(s, next).catch(() => next);
  if (allowSync && next.state === 'done' && !next.synced && !next.visitor) {
    if (s.settings.copyToCms) {
      await syncTranscript(s.instanceId, s.apiKey, next.transcriptionId!, { mediaFileId: next.fileId, mediaUrl: next.mediaUrl, mediaType: next.mediaType });
      synced = true;
    }
    next = await saveJob({ ...next, synced: true });
  }
  return { job: next, synced };
}

export async function stopJob(s: Site & { apiKey: string }, job: Job): Promise<Job> {
  if (job.transcriptionId && PENDING.includes(job.state)) {
    try {
      await new VocalStack(s.apiKey).post(`/v1/transcriptions/${encodeURIComponent(job.transcriptionId)}/stop`, { reason: 'Stopped from the Wix dashboard' });
    } catch (e) {
      if (!(e instanceof HttpError) || ![404, 409].includes(e.status)) throw e;
    }
    if (job.usageId) {
      const tx = await new VocalStack(s.apiKey).get(`/v1/transcriptions/${encodeURIComponent(job.transcriptionId)}`).catch(() => null);
      if (tx) await settleUsage(job.usageId, Math.ceil(Number(tx.durationS ?? 0))).catch(() => undefined);
    }
  }
  return saveJob({ ...job, state: 'stopped', error: '' });
}

export async function pendingJobs(limit: number): Promise<Job[]> {
  const r = await query(JOBS).hasSome('state', PENDING).ascending('checkedAt').limit(limit).find();
  return r.items as Job[];
}

export async function unsyncedJobs(limit: number): Promise<Job[]> {
  const r = await query(JOBS).eq('state', 'done').ne('synced', true).ne('visitor', true).limit(limit).find();
  return r.items as Job[];
}
