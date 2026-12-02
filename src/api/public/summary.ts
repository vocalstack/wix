import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle } from '../../server/http';
import { findTranscript } from '../../server/transcripts';
import { VocalStack } from '../../server/vocalstack';
import { allow, cached, cleanId, visible, previewing } from '../../server/widgets';
import { transcriptionTitle } from '../../shared/widgets';

const paragraphs = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  allow(c, 'summary', 30);
  const id = cleanId(new URL(request.url).searchParams.get('transcription'));
  const { s, tx } = await visible(c, id, previewing(c, request));
  const row = await findTranscript(id).catch(() => null);
  if (row?.summary?.trim()) return { ready: true, title: transcriptionTitle(tx, row.title, row.summaryTitle), paragraphs: paragraphs(row.summary) };
  return cached(`sum|${s.instanceId}|${id}`, 2 * 60_000, async () => {
    const a = await new VocalStack(s.apiKey).get(`/v1/transcriptions/${encodeURIComponent(id)}/summary`).catch(() => null);
    if (a?.state === 'ready' && String(a.summary ?? '').trim()) return { ready: true, title: transcriptionTitle(tx, a.title), paragraphs: paragraphs(String(a.summary)) };
    return { ready: false, title: transcriptionTitle(tx), paragraphs: [] as string[] };
  });
});
