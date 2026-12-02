import type { APIRoute } from '@wix/custom-extensions/types';
import { body, handle, owner } from '../server/http';
import { setSettings, site, type Settings } from '../server/sites';

export const GET: APIRoute = handle(async () => (await site((await owner()).instanceId)).settings);

export const PUT: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const s = await site(me.instanceId);
  const b = await body<Partial<Settings>>(request);
  const next: Settings = { ...s.settings, ...b, limits: { ...s.settings.limits, ...(b.limits ?? {}) } } as Settings;
  next.speakers = (['auto', 'on', 'off'] as const).includes(next.speakers) ? next.speakers : 'auto';
  for (const k of ['record', 'upload'] as const) {
    const w = next.limits[k].who;
    if (!['nobody', 'members', 'anyone'].includes(w)) next.limits[k].who = 'nobody';
    next.limits[k].maxMinutesPerDay = Math.max(0, Math.min(10000, Number(next.limits[k].maxMinutesPerDay) || 0));
  }
  next.limits.record.maxMinutesPerSession = Math.max(1, Math.min(600, Number(next.limits.record.maxMinutesPerSession) || 30));
  next.limits.upload.maxFileMb = Math.max(1, Math.min(2000, Number(next.limits.upload.maxFileMb) || 200));
  next.limits.publicTags = (next.limits.publicTags ?? []).map((t) => String(t).trim()).filter(Boolean).slice(0, 50);
  await setSettings(me.instanceId, next);
  return (await site(me.instanceId)).settings;
});
