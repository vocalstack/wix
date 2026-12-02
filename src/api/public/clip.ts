import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle, HttpError } from '../../server/http';
import { VocalStack } from '../../server/vocalstack';
import { allow, audioUrl, cached, cleanId, mediaToken, seconds, sentences, visible, previewing } from '../../server/widgets';
import { transcriptionTitle } from '../../shared/widgets';

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  allow(c, 'clip', 30);
  const q = new URL(request.url).searchParams;
  const id = cleanId(q.get('transcription'));
  const start = seconds(q.get('start')) ?? 0;
  const end = seconds(q.get('end'));
  if (end === null || end <= start) throw new HttpError(400, 'Set where this clip starts and ends.', 'bad_range');
  const { s, tx } = await visible(c, id, previewing(c, request));
  const lines = await cached(`clipsrc|${s.instanceId}|${id}`, 5 * 60_000, async () =>
    sentences(await new VocalStack(s.apiKey).get(`/v1/transcriptions/${encodeURIComponent(id)}/transcript`), false),
  );
  const text = lines.filter((x) => {
    const mid = (x.start + x.end) / 2;
    return mid >= start && mid <= end;
  }).map((x) => x.text).join(' ');
  return { title: transcriptionTitle(tx), audioUrl: audioUrl(id, await mediaToken(s, id)), start, end, text };
});
