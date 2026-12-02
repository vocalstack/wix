import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle } from '../../server/http';
import { findTranscript } from '../../server/transcripts';
import { VocalStack } from '../../server/vocalstack';
import { allow, cached, cleanId, visible, previewing } from '../../server/widgets';

const paragraphs = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  allow(c, 'summary', 30);
  const id = cleanId(new URL(request.url).searchParams.get('transcription'));
  const { s, tx } = await visible(c, id, previewing(c, request));
  const row = await findTranscript(id).catch(() => null);
  if (row?.summary?.trim()) return { ready: true, title: String(row.summaryTitle || row.title || ''), paragraphs: paragraphs(row.summary) };
  return cached(`sum|${s.instanceId}|${id}`, 2 * 60_000, async () => {
    const a = await new VocalStack(s.apiKey).get(`/v1/transcriptions/${encodeURIComponent(id)}/summary`).catch(() => null);
    if (a?.state === 'ready' && String(a.summary ?? '').trim()) return { ready: true, title: String(a.title || tx?.title || tx?.name || ''), paragraphs: paragraphs(String(a.summary)) };
    return { ready: false, title: String(tx?.title || tx?.name || ''), paragraphs: [] as string[] };
  });
});
