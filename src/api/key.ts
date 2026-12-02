import type { APIRoute } from '@wix/custom-extensions/types';
import { KEY_PREFIX } from '../server/config';
import { body, handle, HttpError, owner, str } from '../server/http';
import { clearKey, setKey, site } from '../server/sites';
import { VocalStack, workspaceOf } from '../server/vocalstack';

export const POST: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const key = str((await body(request)).apiKey, 300);
  if (!key.startsWith(KEY_PREFIX)) throw new HttpError(400, `A VocalStack API key starts with ${KEY_PREFIX}.`, 'bad_key');
  const who = await new VocalStack(key).get('/v1/me');
  const workspace = workspaceOf(who);
  await setKey(me.instanceId, key, 'pasted', workspace);
  return { connected: true, workspace };
});

export const DELETE: APIRoute = handle(async () => {
  const me = await owner();
  const s = await site(me.instanceId);
  if (s.apiKey && s.keySource === 'connect') {
    try {
      await new VocalStack(s.apiKey).json('/v1/connect/revoke', { method: 'POST' });
    } catch {
      /* the key may already be gone */
    }
  }
  await clearKey(me.instanceId);
  return { connected: false };
});
