import type { APIRoute } from '@wix/custom-extensions/types';
import { handle, HttpError, owner, str } from '../../server/http';
import { connected } from '../../server/sites';
import { cleanId, tagVisibility, visibility } from '../../server/widgets';

export const GET: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const q = new URL(request.url).searchParams;
  const s = await connected(me.instanceId);
  const tag = str(q.get('tag'), 100);
  if (tag) return { tag: await tagVisibility(s, tag) };
  if (!q.get('transcription')) throw new HttpError(400, 'Which transcription or tag?', 'no_id');
  return { transcription: await visibility(s, cleanId(q.get('transcription'))) };
});
