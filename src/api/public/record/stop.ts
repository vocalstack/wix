import type { APIRoute } from '@wix/custom-extensions/types';
import { connected, settleUsage } from '../../../server/sites';
import { body, caller, handle, HttpError } from '../../../server/http';
import { VocalStack } from '../../../server/vocalstack';
import { verify } from '../../../server/widgets';

export const POST: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const session = await verify<{ tr: string; reserved: number; day: string }>(c, (await body(request)).session, 'rec');
  const s = await connected(c.instanceId);
  const vs = new VocalStack(s.apiKey);
  const path = `/v1/transcriptions/${encodeURIComponent(session.tr)}`;
  let tx: any = await vs.get(path).catch(() => null);
  try {
    if (tx && ['live', 'paused', 'idle', 'pending'].includes(tx.state)) {
      if (tx.state === 'live') await vs.post(`${path}/pause`).catch(() => undefined);
      tx = await vs.post(`${path}/stop`, { reason: 'Stopped from the website' });
    }
  } catch (e) {
    if (!(e instanceof HttpError) || ![404, 409].includes(e.status)) throw e;
  }
  if (tx && !['live', 'paused', 'idle', 'pending'].includes(tx.state)) {
    await settleUsage(c.instanceId, 'record', session.tr, session.day, session.reserved, Math.ceil(Number(tx.durationS ?? session.reserved)));
  }
  return { state: String(tx?.state ?? 'ended') };
});
