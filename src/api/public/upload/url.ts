import type { APIRoute } from '@wix/custom-extensions/types';
import { auth } from '@wix/essentials';
import { files } from '@wix/media';
import { connected } from '../../../server/sites';
import { body, caller, handle, HttpError, str } from '../../../server/http';
import { randomToken } from '../../../server/crypto';
import { allow, mayUse, sign } from '../../../server/widgets';

const uploadUrl = auth.elevate(files.generateFileUploadUrl);

export const POST: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const b = await body(request);
  const s = await connected(c.instanceId);
  const lim = s.settings.limits.upload;
  mayUse(c, lim.who);
  allow(c, 'upload', 6);
  const type = str(b.type, 100).toLowerCase();
  const kind = type.split('/')[0];
  if (kind !== 'audio' && kind !== 'video') throw new HttpError(415, 'Choose an audio or video file.', 'bad_type');
  const size = Math.floor(Number(b.size) || 0);
  if (size <= 0) throw new HttpError(400, 'This file is empty.', 'empty');
  if (size > lim.maxFileMb * 1048576) throw new HttpError(413, `This file is too large. The limit is ${lim.maxFileMb} MB.`, 'too_large');
  if (s.usage.uploadSeconds >= lim.maxMinutesPerDay * 60) throw new HttpError(429, 'Uploads on this site are used up for today. Try again tomorrow.', 'day_limit');
  const name = (str(b.name, 200).replace(/[\\/:*?"<>|]+/g, '') || `upload.${type.split('/')[1] || 'bin'}`).slice(0, 200);
  const nonce = randomToken(12);
  const { uploadUrl: url } = await uploadUrl(type, {
    fileName: name,
    sizeInBytes: String(size),
    labels: ['vocalstack-upload', `vs-${nonce}`],
    filePath: '/VocalStack uploads',
  });
  return {
    uploadUrl: url,
    ticket: await sign(c, { k: 'upl', nonce, size, name, type, seconds: Math.max(0, Math.min(36000, Number(b.duration) || 0)) }, 3 * 3600),
  };
});
