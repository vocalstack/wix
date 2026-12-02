import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle } from '../../server/http';
import { connected } from '../../server/sites';
import { VocalStack } from '../../server/vocalstack';
import { allow, cached, publicTag, previewing } from '../../server/widgets';
import { parseFilter } from '../../shared/metadata';
import { transcriptionTitle } from '../../shared/widgets';

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  allow(c, 'playlist-read', 60);
  const p = new URL(request.url).searchParams;
  const limit = Math.min(50, Math.max(1, Number(p.get('limit')) || 20));
  const s = await connected(c.instanceId);
  const tag = await publicTag(s, String(p.get('tag') ?? ''), previewing(c, request));
  const filter = parseFilter(String(p.get('filter') ?? ''));
  const where = filter ? { [`metadata[${filter.key}]`]: filter.value } : {};
  return cached(`playlist|${s.instanceId}|${tag.id}|${limit}|${filter ? `${filter.key.toLowerCase()}=${filter.value.toLowerCase()}` : ''}`, 5 * 60_000, async () => {
    allow(c, 'playlist', 20);
    const page = await new VocalStack(s.apiKey).get('/v1/transcriptions', { tag: tag.id, limit, ...where });
    const items = [];
    for (const t of page?.transcriptions ?? []) {
      const live = Boolean(t?.live);
      if (live ? t?.state !== 'finalized' : t?.job?.state !== 'done') continue;
      const job = t?.job ?? {};
      const length = live ? Number(t?.durationS ?? 0) : Math.max(0, Number(job?.crop?.endS ?? job?.source?.durationS ?? t?.durationS ?? 0) - Number(job?.crop?.startS ?? 0));
      items.push({ id: String(t.id), title: transcriptionTitle(t), duration: Math.round(length), date: String(t?.startedAt ?? t?.createdAt ?? '') });
    }
    return { tag: tag.name, items };
  });
});
