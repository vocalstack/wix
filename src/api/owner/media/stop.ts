import type { APIRoute } from '@wix/custom-extensions/types';
import { body, handle, HttpError, owner, str } from '../../../server/http';
import { jobOf, stopJob } from '../../../server/media';
import { connected } from '../../../server/sites';

export const POST: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const fileId = str((await body(request)).fileId, 1000);
  const job = fileId ? await jobOf(fileId) : null;
  if (!job) throw new HttpError(404, 'This file is not being transcribed.', 'no_job');
  return { job: await stopJob(await connected(me.instanceId), job) };
});
