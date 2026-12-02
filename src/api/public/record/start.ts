import type { APIRoute } from '@wix/custom-extensions/types';
import { connected, releaseUsage, reserveUsage, updateUsage, usedToday } from '../../../server/sites';
import { body, caller, handle, HttpError, str } from '../../../server/http';
import { VocalStack } from '../../../server/vocalstack';
import { allow, mayUse, sign, speakers, spoken, vsError } from '../../../server/widgets';

function capturePage(v: unknown): { url: string | null; title: string | null } | null {
  const p = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  let url: string | null = null;
  if (typeof p.url === 'string' && p.url.trim()) {
    try {
      const u = new URL(p.url.trim());
      if (u.protocol === 'https:' || u.protocol === 'http:') url = u.toString().slice(0, 2000);
    } catch {
      url = null;
    }
  }
  const title = typeof p.title === 'string' && p.title.trim() ? p.title.trim().slice(0, 300) : null;
  return url || title ? { url, title } : null;
}

export const POST: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const b = await body(request);
  const source = b.source === 'tab' ? 'tab' : 'mic';
  const s = await connected(c.instanceId);
  const lim = s.settings.limits.record;
  mayUse(c, lim.who);
  allow(c, 'record', 6);
  const cap = lim.maxMinutesPerDay * 60;
  const usedUp = 'Recording time on this site is used up for today. Try again tomorrow.';
  const left = Math.max(0, cap - (await usedToday('record')));
  if (left < 60) throw new HttpError(429, usedUp, 'day_limit');
  const max = Math.max(60, Math.min(lim.maxMinutesPerSession * 60, left));
  const page = source === 'tab' ? capturePage(b.page) : null;
  const title = str(b.title, 120);
  const name = title || `Website recording, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`;
  const settings: Record<string, unknown> = { maxDurationS: max, speakerLabels: speakers(b.speakers, s.settings.speakers) };
  const lang = spoken(b.language, s.settings.language);
  if (lang) settings.spokenLanguage = lang;
  const usage = await reserveUsage('record', max, cap, { who: c.subjectId || c.kind }, usedUp);
  const vs = new VocalStack(s.apiKey);
  let created: any;
  let grant: any;
  try {
    created = await vs.post('/v1/transcriptions/live', { name, settings, source: { kind: 'mic' }, ...(page ? { page } : {}) });
    grant = await vs.post(`/v1/transcriptions/${encodeURIComponent(created.id)}/start`, {});
  } catch (e) {
    if (created?.id) await vs.post(`/v1/transcriptions/${encodeURIComponent(created.id)}/archive`).catch(() => undefined);
    await releaseUsage(usage._id);
    vsError(e, 'Recording');
  }
  const tr = String(grant?.transcription?.id ?? created.id);
  if (!grant?.streamUrl) {
    await vs.post(`/v1/transcriptions/${encodeURIComponent(tr)}/archive`).catch(() => undefined);
    await releaseUsage(usage._id);
    throw new HttpError(502, 'Recording could not start. Try again.', 'no_stream');
  }
  await updateUsage(usage._id, { transcriptionId: tr }).catch(() => undefined);
  return {
    session: await sign(c, { k: 'rec', tr, u: usage._id, reserved: max, source }, max + 3600),
    streamUrl: String(grant.streamUrl),
    maxSeconds: max,
  };
});
