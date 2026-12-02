import type { APIRoute } from '@wix/custom-extensions/types';
import { connected, settleUsage } from '../../../server/sites';
import { caller, handle } from '../../../server/http';
import { VocalStack } from '../../../server/vocalstack';
import { allow, sentences, verify } from '../../../server/widgets';

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const session = await verify<{ tr: string; reserved: number; day: string }>(c, new URL(request.url).searchParams.get('session'), 'rec');
  allow(c, 'record-status', 60);
  const s = await connected(c.instanceId);
  const vs = new VocalStack(s.apiKey);
  const path = `/v1/transcriptions/${encodeURIComponent(session.tr)}`;
  const [tx, snap] = await Promise.all([vs.get(path), vs.get(`${path}/transcript`)]);
  if (['ended', 'finalized'].includes(tx?.state)) {
    await settleUsage(c.instanceId, 'record', session.tr, session.day, session.reserved, Math.ceil(Number(tx.durationS ?? session.reserved)));
  }
  return { state: String(tx?.state ?? ''), endReason: tx?.endReason ?? null, sentences: sentences(snap, false) };
});
