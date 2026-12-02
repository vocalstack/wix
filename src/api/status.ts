import type { APIRoute } from '@wix/custom-extensions/types';
import { handle, owner } from '../server/http';
import { setWorkspace, site, usageToday } from '../server/sites';
import { VocalStack, workspaceOf } from '../server/vocalstack';

export const GET: APIRoute = handle(async () => {
  const me = await owner();
  const s = await site(me.instanceId);
  if (s.keyLost) return { connected: false, keyLost: true, settings: s.settings };
  if (!s.apiKey) return { connected: false, settings: s.settings };
  const vs = new VocalStack(s.apiKey);
  let who: any = null;
  let billing: any = null;
  let problem = '';
  try {
    [who, billing] = await Promise.all([vs.get('/v1/me'), vs.get('/v1/billing').catch(() => null)]);
  } catch (e) {
    problem = (e as Error).message;
  }
  const workspace = workspaceOf(who) ?? s.workspace;
  if (who && JSON.stringify(workspace) !== JSON.stringify(s.workspace)) await setWorkspace(me.instanceId, workspace);
  return {
    connected: true,
    keySource: s.keySource,
    workspace,
    problem,
    balance: billing ? { credit: typeof billing.balance === 'number' ? billing.balance : null, plan: billing.plan?.name ?? null, canStart: billing.canStart !== false, canStartLive: billing.canStartLive !== false } : null,
    settings: s.settings,
    usageToday: await usageToday().catch(() => null),
  };
});
