import type { APIRoute } from '@wix/custom-extensions/types';
import { auth } from '@wix/essentials';
import { files } from '@wix/media';
import { durationOf, saveJob } from '../../../server/media';
import { vsJson } from '../../../server/proxy';
import { connected, releaseUsage, reserveUsage, updateUsage, usageRow, usedToday, type Site, type UsageRow } from '../../../server/sites';
import { body, caller, handle, HttpError, str, type Caller } from '../../../server/http';
import { deleteUpload, label, LONGEST_FILE_S } from '../../../server/uploads';
import { allow, sign, speakers, spoken, verify, vsError } from '../../../server/widgets';

const describe = auth.elevate(files.getFileDescriptor);
const downloadUrl = auth.elevate(files.generateFileDownloadUrl);

const SESSION_TTL_S = 2 * 86400;
const STALE_MS = 90_000;

type Ticket = { nonce: string; size: number; name: string; type: string };
type Meta = { nonce: string; fileId: string; video: boolean; reserved: number; title: string };

async function create(c: Caller, s: Site & { apiKey: string }, usage: UsageRow, request: Record<string, unknown>, m: Meta) {
  let created: any;
  try {
    created = await vsJson(s.apiKey, 'POST', 'transcriptions', { body: request, headers: { 'Idempotency-Key': `wix-upl-${m.nonce}` } });
    if (!created?.id) throw new HttpError(502, 'The transcription could not start. Try again.', 'no_job');
  } catch (e) {
    await releaseUsage(usage._id);
    vsError(e, 'Transcription');
  }
  const tr = String(created.id);
  const session = { k: 'ups', tr, u: usage._id, fileId: m.fileId, nonce: m.nonce, video: m.video, reserved: m.reserved };
  await updateUsage(usage._id, { transcriptionId: tr, session });
  await updateUsage(`slot-${m.nonce}`, { state: 'started', fileId: m.fileId }).catch(() => undefined);
  await saveJob({
    fileId: m.fileId,
    displayName: m.title,
    mediaType: m.video ? 'video' : 'audio',
    mediaUrl: '',
    transcriptionId: tr,
    workspaceId: s.workspace?.id ?? '',
    state: String(created.job?.state ?? 'queued'),
    pct: Number(created.job?.progress?.pct ?? 0),
    error: '',
    synced: false,
    auto: false,
    visitor: true,
    usageId: usage._id,
    checkedAt: Date.now(),
  }).catch((e) => console.error('VocalStack could not note a visitor upload', (e as Error).message));
  return { state: 'started', session: await sign(c, session, SESSION_TTL_S) };
}

export const POST: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const b = await body(request);
  const t = await verify<Ticket>(c, b.ticket, 'upl');
  allow(c, 'upload-start', 40);
  const fileId = str(b.fileId, 200);
  if (!fileId) throw new HttpError(400, 'The upload did not finish. Try again.', 'no_file');
  const usageId = `upl-${t.nonce}`;
  const resume = async () => {
    const done = await usageRow(usageId);
    if (!done) return null;
    if (done.fileId !== fileId) throw new HttpError(403, 'This file was not uploaded here.', 'not_yours');
    if (done.session) return { state: 'started', session: await sign(c, done.session, SESSION_TTL_S) };
    if (done.request && Date.now() - Number(done.at) > STALE_MS) {
      const meta = done.request.meta as Meta | undefined;
      const { meta: _, ...req } = done.request;
      if (meta) return create(c, await connected(c.instanceId), done, req, meta);
    }
    return { state: 'processing' };
  };
  const again = await resume();
  if (again) return again;
  const slot = await usageRow(`slot-${t.nonce}`);
  if (!slot || slot.state !== 'issued') throw new HttpError(410, 'This upload has expired. Send the file again.', 'expired');
  const f: any = await describe(fileId).catch(() => null);
  if (!f || !(f.labels ?? []).includes(label(t.nonce))) throw new HttpError(403, 'This file was not uploaded here.', 'not_yours');
  if (f.operationStatus === 'FAILED') {
    await updateUsage(slot._id, { state: 'failed', fileId }).catch(() => undefined);
    await deleteUpload(t.nonce, fileId).catch(() => undefined);
    throw new HttpError(422, 'The file could not be read. Try another file.', 'failed');
  }
  if (f.operationStatus !== 'READY') return { state: 'processing' };
  if (Number(f.sizeInBytes ?? t.size) > t.size * 1.01 + 1024) throw new HttpError(413, 'This file is too large.', 'too_large');
  const s = await connected(c.instanceId);
  const cap = s.settings.limits.upload.maxMinutesPerDay * 60;
  const tooLong = 'This file is longer than the upload time left on this site today.';
  const left = Math.max(0, cap - (await usedToday('upload')));
  const measured = durationOf(f);
  const reserved = measured ? Math.max(60, Math.ceil(measured)) : Math.min(left, LONGEST_FILE_S);
  if (reserved < 60 || reserved > left || reserved > LONGEST_FILE_S) throw new HttpError(429, tooLong, 'day_limit');
  let usage: UsageRow;
  try {
    usage = await reserveUsage('upload', reserved, cap, { _id: usageId, who: c.subjectId || c.kind, key: t.nonce, fileId }, tooLong);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    const other = await resume();
    if (other) return other;
    throw e;
  }
  const { downloadUrls } = await downloadUrl(fileId, { expirationInMinutes: 360 }).catch(() => ({ downloadUrls: [] as { url?: string }[] }));
  const source = downloadUrls?.[0]?.url;
  if (!source) {
    await releaseUsage(usage._id);
    throw new HttpError(502, 'The file could not be read. Try again.', 'no_url');
  }
  const settings: Record<string, unknown> = { speakerLabels: speakers(b.speakers, s.settings.speakers), maxDurationS: reserved };
  const lang = spoken(b.language, s.settings.language);
  if (lang) settings.spokenLanguage = lang;
  const title = (str(b.title, 120) || t.name).slice(0, 120);
  const req = { url: source, name: title, settings, durationS: measured };
  const meta: Meta = { nonce: t.nonce, fileId, video: String(f.mediaType ?? t.type).toLowerCase().startsWith('video'), reserved, title };
  await updateUsage(usage._id, { request: { ...req, meta } });
  return create(c, s, usage, req, meta);
});
