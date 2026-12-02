import type { APIRoute } from '@wix/custom-extensions/types';
import { handle, owner, str } from '../../../server/http';
import { listMedia } from '../../../server/media';

export const GET: APIRoute = handle(async ({ request }) => {
  await owner();
  const q = new URL(request.url).searchParams;
  return listMedia({ cursor: str(q.get('cursor'), 16000), search: str(q.get('search'), 200), type: str(q.get('type'), 10), limit: Number(q.get('limit')) || 20 });
});
