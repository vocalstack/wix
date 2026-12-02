import type { APIRoute } from '@wix/custom-extensions/types';
import { KEY_PREFIX } from '../../server/config';
import { body, handle, HttpError, owner, str } from '../../server/http';
import { pendingOf, setKey, setPending } from '../../server/sites';
import { VocalStack, workspaceOf } from '../../server/vocalstack';

const TTL_MS = 15 * 60 * 1000;

export const POST: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const b = await body(request);
  const p = await pendingOf(me.subjectId);
  if (!p || Date.now() - p.at > TTL_MS) throw new HttpError(400, 'This connection request has expired. Press Connect VocalStack again.', 'expired');
  if (str(b.state, 200) !== p.state) throw new HttpError(400, 'This answer does not belong to the last Connect request. Press Connect VocalStack again.', 'state');
  const error = str(b.error, 200);
  if (error) {
    await setPending(me.subjectId, null);
    throw new HttpError(400, `VocalStack did not connect this site: ${str(b.errorDescription, 300) || error}`, 'declined');
  }
  const code = str(b.code, 500);
  if (!code) throw new HttpError(400, 'VocalStack sent no code back. Start again from here.', 'no_code');
  await setPending(me.subjectId, null);
  let token: any;
  try {
    token = await new VocalStack(null).json('/v1/connect/token', {
      method: 'POST',
      form: { grant_type: 'authorization_code', code, code_verifier: p.verifier, redirect_uri: p.redirect },
    });
  } catch (e) {
    throw new HttpError(502, `VocalStack did not connect this site: ${(e as Error).message.replace(/\.?$/, ".")} Press Connect VocalStack again.`, 'exchange_failed');
  }
  const key = typeof token?.access_token === 'string' ? token.access_token : '';
  if (!key.startsWith(KEY_PREFIX)) throw new HttpError(502, 'VocalStack did not issue a key. Press Connect VocalStack again.', 'no_key');
  const workspace = workspaceOf(token);
  await setKey(me.instanceId, key, 'connect', workspace);
  return { connected: true, workspace, account: token?.account?.name ?? '' };
});
