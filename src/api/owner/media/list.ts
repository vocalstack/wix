import type { APIRoute } from '@wix/custom-extensions/types';
import { handle, owner, str } from '../../../server/http';
import { listMedia } from '../../../server/media';
import { site } from '../../../server/sites';

export const GET: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const q = new URL(request.url).searchParams;
  const s = await site(me.instanceId).catch(() => null);
  const keyed = s?.apiKey && !s.keyLost ? { ...s, apiKey: s.apiKey } : undefined;
  return listMedia({ cursor: str(q.get('cursor'), 16000), search: str(q.get('search'), 200), type: str(q.get('type'), 10), limit: Number(q.get('limit')) || 20, site: keyed });
});
