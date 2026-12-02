import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle, HttpError } from '../../server/http';
import { connected } from '../../server/sites';
import { VocalStack } from '../../server/vocalstack';
import { allow, cached, publicTag, previewing } from '../../server/widgets';

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  allow(c, 'search-read', 60);
  const p = new URL(request.url).searchParams;
  const q = String(p.get('q') ?? '').replace(/\s+/g, ' ').trim();
  if (q.length < 2 || q.length > 120) throw new HttpError(400, 'Search for two or more characters.', 'bad_query');
  const limit = Math.min(20, Math.max(1, Number(p.get('limit')) || 10));
  const s = await connected(c.instanceId);
  const tag = await publicTag(s, String(p.get('tag') ?? ''), previewing(c, request));
  return cached(`search|${s.instanceId}|${tag.id}|${limit}|${q.toLowerCase()}`, 10 * 60_000, async () => {
    allow(c, 'search', 20);
    const r = await new VocalStack(s.apiKey).get('/v1/search', { q, tag: tag.id, limit });
    const hits = (r?.hits ?? [])
      .filter((h: any) => h?.transcriptionId && String(h?.text ?? '').trim())
      .map((h: any) => ({
        transcription: String(h.transcriptionId),
        title: String(h.linkName ?? ''),
        start: Math.round(Number(h.mediaStart ?? 0) * 100) / 100,
        text: String(h.text).trim(),
        sentence: Number(h.sentenceId ?? -1),
      }));
    return { tag: tag.name, hits };
  });
});
