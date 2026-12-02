import type { APIRoute } from '@wix/custom-extensions/types';
import { DASHBOARD_URL } from '../../server/config';
import { randomToken, s256 } from '../../server/crypto';
import { body, handle, HttpError, owner, str } from '../../server/http';
import { setPending, site } from '../../server/sites';

const DASHBOARD_HOSTS = ['manage.wix.com'];

export const POST: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const b = await body(request);
  const redirect = str(b.returnUrl, 1800);
  let u: URL;
  try {
    u = new URL(redirect);
  } catch {
    throw new HttpError(400, 'returnUrl must be the dashboard page’s address.', 'bad_return');
  }
  if (u.protocol !== 'https:' || u.hash || u.username || u.password || u.port || !DASHBOARD_HOSTS.includes(u.hostname) || !u.pathname.startsWith('/dashboard/')) {
    throw new HttpError(400, 'returnUrl must be this site’s Wix dashboard page.', 'bad_return');
  }
  const siteName = str(b.siteName, 88) || 'Wix site';
  const state = randomToken(24);
  const verifier = randomToken(48);
  await setPending(me.subjectId, { state, verifier, redirect, at: Date.now() });
  const s = await site(me.instanceId);
  const q = new URLSearchParams({
    response_type: 'code',
    client_name: `${siteName} (Wix)`,
    redirect_uri: redirect,
    state,
    code_challenge: await s256(verifier),
    code_challenge_method: 'S256',
    scope: 'read write',
    reach: 'account',
  });
  if (s.workspace?.id) q.set('workspace', s.workspace.id);
  return { url: `${DASHBOARD_URL}/connect?${q.toString()}` };
});
