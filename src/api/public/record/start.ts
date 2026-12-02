import type { APIRoute } from '@wix/custom-extensions/types';
import { addUsage, connected } from '../../../server/sites';
import { body, caller, handle, HttpError, str } from '../../../server/http';
import { VocalStack } from '../../../server/vocalstack';
import { allow, mayUse, sign, speakers, spoken, today, vsError } from '../../../server/widgets';

export const POST: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const b = await body(request);
  const source = b.source === 'tab' ? 'tab' : 'mic';
  const s = await connected(c.instanceId);
  const lim = s.settings.limits.record;
  mayUse(c, lim.who);
  allow(c, 'record', 6);
  const left = Math.max(0, lim.maxMinutesPerDay * 60 - s.usage.recordSeconds);
  if (left < 60) throw new HttpError(429, 'Recording time on this site is used up for today. Try again tomorrow.', 'day_limit');
  const max = Math.max(60, Math.min(lim.maxMinutesPerSession * 60, left));
  const title = str(b.title, 120);
  const name = title || `Website recording, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const settings: Record<string, unknown> = { maxDurationS: max, speakerLabels: speakers(b.speakers, s.settings.speakers) };
  const lang = spoken(b.language, s.settings.language);
  if (lang) settings.spokenLanguage = lang;
  const vs = new VocalStack(s.apiKey);
  let created: any;
  let grant: any;
  try {
    created = await vs.post('/v1/transcriptions/live', { name, settings, source: { kind: 'mic' } });
    grant = await vs.post(`/v1/transcriptions/${encodeURIComponent(created.id)}/start`, {});
  } catch (e) {
    if (created?.id) await vs.post(`/v1/transcriptions/${encodeURIComponent(created.id)}/archive`).catch(() => undefined);
    vsError(e, 'Recording');
  }
  const tr = String(grant?.transcription?.id ?? created.id);
  if (!grant?.streamUrl) throw new HttpError(502, 'Recording could not start. Try again.', 'no_stream');
  await addUsage(c.instanceId, 'record', max);
  return {
    session: await sign(c, { k: 'rec', tr, reserved: max, day: today(), source }, max + 3600),
    streamUrl: String(grant.streamUrl),
    maxSeconds: max,
  };
});
