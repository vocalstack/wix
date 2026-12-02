import type { APIRoute } from '@wix/custom-extensions/types';
import { auth } from '@wix/essentials';
import { files } from '@wix/media';
import { claimSlot, connected, usedToday } from '../../../server/sites';
import { body, caller, handle, HttpError, str } from '../../../server/http';
import { randomToken } from '../../../server/crypto';
import { label, sweepUploads, TICKET_TTL_S, UPLOADS_PER_SITE_DAY, UPLOADS_PER_VISITOR_DAY } from '../../../server/uploads';
import { allow, mayUse, sign } from '../../../server/widgets';

const uploadUrl = auth.elevate(files.generateFileUploadUrl);

export const POST: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const b = await body(request);
  allow(c, 'upload', 6);
  const s = await connected(c.instanceId);
  const lim = s.settings.limits.upload;
  mayUse(c, lim.who);
  const type = str(b.type, 100).toLowerCase();
  const kind = type.split('/')[0];
  if (kind !== 'audio' && kind !== 'video') throw new HttpError(415, 'Choose an audio or video file.', 'bad_type');
  const size = Math.floor(Number(b.size) || 0);
  if (size <= 0) throw new HttpError(400, 'This file is empty.', 'empty');
  if (size > lim.maxFileMb * 1048576) throw new HttpError(413, `This file is too large. The limit is ${lim.maxFileMb} MB.`, 'too_large');
  if ((await usedToday('upload')) + 60 > lim.maxMinutesPerDay * 60) throw new HttpError(429, 'Uploads on this site are used up for today. Try again tomorrow.', 'day_limit');
  await sweepUploads().catch((e) => console.error('VocalStack upload sweep failed', (e as Error).message));
  const name = (str(b.name, 200).replace(/[\\/:*?"<>|]+/g, '') || `upload.${type.split('/')[1] || 'bin'}`).slice(0, 200);
  const nonce = randomToken(12);
  await claimSlot(nonce, c.subjectId || c.kind, UPLOADS_PER_VISITOR_DAY, UPLOADS_PER_SITE_DAY);
  const { uploadUrl: url } = await uploadUrl(type, {
    fileName: name,
    sizeInBytes: String(size),
    private: true,
    labels: ['vocalstack-upload', label(nonce)],
    filePath: '/VocalStack uploads',
  });
  return {
    uploadUrl: url,
    ticket: await sign(c, { k: 'upl', nonce, size, name, type }, TICKET_TTL_S),
  };
});
