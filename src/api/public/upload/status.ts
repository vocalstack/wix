import type { APIRoute } from '@wix/custom-extensions/types';
import { connected, settleUsage } from '../../../server/sites';
import { caller, handle } from '../../../server/http';
import { publishedTranscription, syncTranscript } from '../../../server/transcripts';
import { VocalStack } from '../../../server/vocalstack';
import { allow, audioUrl, mediaToken, sentences, verify } from '../../../server/widgets';

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const session = await verify<{ tr: string; fileId: string; url: string; video: boolean; reserved: number; day: string }>(c, new URL(request.url).searchParams.get('session'), 'ups');
  allow(c, 'upload-status', 60);
  const s = await connected(c.instanceId);
  const vs = new VocalStack(s.apiKey);
  const path = `/v1/transcriptions/${encodeURIComponent(session.tr)}`;
  const tx = await vs.get(path);
  const job = tx?.job ?? {};
  const state = String(job.state ?? tx?.state ?? 'queued');
  if (state === 'failed') return { state, error: String(job.error || 'The transcription failed.') };
  if (state !== 'done') return { state, progress: Number(job.progress?.pct ?? 0) };
  await settleUsage(c.instanceId, 'upload', session.tr, session.day, session.reserved, Math.ceil(Number(tx?.durationS ?? session.reserved)));
  const [snap, published] = await Promise.all([vs.get(`${path}/transcript`), publishedTranscription(c.instanceId, session.tr).catch(() => true)]);
  if (!published) {
    await syncTranscript(c.instanceId, s.apiKey, session.tr, { mediaFileId: session.fileId, mediaUrl: session.url, mediaType: session.video ? 'video' : 'audio' }).catch((e) => console.error(e));
  }
  const media = /^https:\/\//.test(session.url) ? session.url : audioUrl(session.tr, await mediaToken(s, session.tr));
  return { state, url: media, video: session.video && media === session.url, sentences: sentences(snap) };
});
