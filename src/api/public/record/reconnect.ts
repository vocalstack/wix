import type { APIRoute } from '@wix/custom-extensions/types';
import { connected } from '../../../server/sites';
import { body, caller, handle, HttpError } from '../../../server/http';
import { VocalStack } from '../../../server/vocalstack';
import { allow, verify, vsError } from '../../../server/widgets';

export const POST: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const session = await verify<{ tr: string }>(c, (await body(request)).session, 'rec');
  allow(c, 'reconnect', 20);
  const s = await connected(c.instanceId);
  try {
    const grant = await new VocalStack(s.apiKey).post(`/v1/transcriptions/${encodeURIComponent(session.tr)}/publish-token`, { takeover: true });
    if (!grant?.streamUrl) throw new HttpError(409, 'This recording has ended.', 'ended');
    return { streamUrl: String(grant.streamUrl) };
  } catch (e) {
    vsError(e, 'Recording');
  }
});
