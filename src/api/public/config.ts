import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle } from '../../server/http';
import { site } from '../../server/sites';
import { API_URL } from '../../server/config';
import { SOCKET_URL, offered } from '../../server/widgets';

function may(kind: string, who: string): { allowed: boolean; reason: string } {
  if (who === 'anyone') return { allowed: true, reason: '' };
  if (who === 'members') return kind === 'member' || kind === 'owner' ? { allowed: true, reason: '' } : { allowed: false, reason: 'login' };
  return { allowed: false, reason: 'off' };
}

export const GET: APIRoute = handle(async () => {
  const c = await caller();
  const s = await site(c.instanceId);
  const l = s.settings.limits;
  return {
    api: API_URL,
    socket: SOCKET_URL,
    connected: Boolean(s.apiKey),
    listen: await offered(s),
    record: { ...may(c.kind, l.record.who), maxMinutes: l.record.maxMinutesPerSession },
    upload: { ...may(c.kind, l.upload.who), maxFileMb: l.upload.maxFileMb },
  };
});
