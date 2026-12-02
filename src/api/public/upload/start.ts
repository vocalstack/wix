import type { APIRoute } from '@wix/custom-extensions/types';
import { auth } from '@wix/essentials';
import { files } from '@wix/media';
import { addUsage, connected } from '../../../server/sites';
import { body, caller, handle, HttpError, str } from '../../../server/http';
import { VocalStack } from '../../../server/vocalstack';
import { allow, sign, speakers, spoken, today, verify, vsError } from '../../../server/widgets';

const describe = auth.elevate(files.getFileDescriptor);
const downloadUrl = auth.elevate(files.generateFileDownloadUrl);

export const POST: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const b = await body(request);
  const t = await verify<{ nonce: string; size: number; name: string; type: string; seconds: number }>(c, b.ticket, 'upl');
  allow(c, 'upload-start', 40);
  const fileId = str(b.fileId, 200);
  if (!fileId) throw new HttpError(400, 'The upload did not finish. Try again.', 'no_file');
  const f: any = await describe(fileId).catch(() => null);
  if (!f || !(f.labels ?? []).includes(`vs-${t.nonce}`)) throw new HttpError(403, 'This file was not uploaded here.', 'not_yours');
  if (f.operationStatus === 'FAILED') throw new HttpError(422, 'The file could not be read. Try another file.', 'failed');
  if (f.operationStatus !== 'READY') return { state: 'processing' };
  if (Number(f.sizeInBytes ?? t.size) > t.size * 1.01 + 1024) throw new HttpError(413, 'This file is too large.', 'too_large');
  const s = await connected(c.instanceId);
  const lim = s.settings.limits.upload;
  const measured = Number(f.media?.audio?.duration ?? 0) || t.seconds || Math.ceil(Number(f.sizeInBytes ?? t.size) / 16000);
  const reserved = Math.max(60, Math.ceil(measured));
  if (s.usage.uploadSeconds + reserved > lim.maxMinutesPerDay * 60) throw new HttpError(429, 'This file is longer than the upload time left on this site today.', 'day_limit');
  const { downloadUrls } = await downloadUrl(fileId, { expirationInMinutes: 360 });
  const source = downloadUrls?.[0]?.url;
  if (!source) throw new HttpError(502, 'The file could not be read. Try again.', 'no_url');
  const settings: Record<string, unknown> = { speakerLabels: speakers(b.speakers, s.settings.speakers) };
  const lang = spoken(b.language, s.settings.language);
  if (lang) settings.spokenLanguage = lang;
  let created: any;
  try {
    created = await new VocalStack(s.apiKey).post('/v1/transcriptions', { url: source, name: str(b.title, 120) || t.name, settings, durationS: measured || null });
  } catch (e) {
    vsError(e, 'Transcription');
  }
  await addUsage(c.instanceId, 'upload', reserved);
  const video = String(f.mediaType ?? t.type).toLowerCase().startsWith('video');
  return {
    state: 'started',
    session: await sign(c, { k: 'ups', tr: String(created.id), fileId, url: String(f.url ?? ''), video, reserved, day: today() }, 2 * 86400),
  };
});
