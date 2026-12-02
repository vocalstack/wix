import type { APIRoute } from '@wix/custom-extensions/types';
import { body, handle, HttpError, owner, str } from '../../../server/http';
import { startMediaJob } from '../../../server/media';
import { connected } from '../../../server/sites';

export const POST: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const b = await body(request);
  const fileId = str(b.fileId, 1000);
  if (!fileId) throw new HttpError(400, 'Pick a file to transcribe.', 'no_file');
  const language = str(b.language, 12);
  if (language && !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(language)) throw new HttpError(400, 'That language code is not one VocalStack knows.', 'bad_language');
  const speakers = (['auto', 'on', 'off'] as const).find((x) => x === b.speakers);
  const s = await connected(me.instanceId);
  return { job: await startMediaJob(s, fileId, { language: b.language === undefined ? undefined : language, speakers }) };
});
