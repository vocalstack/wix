import type { APIRoute } from '@wix/custom-extensions/types';
import { auth } from '@wix/essentials';
import { files } from '@wix/media';
import { connected, settleUsage } from '../../../server/sites';
import { caller, handle } from '../../../server/http';
import { deleteUpload } from '../../../server/uploads';
import { VocalStack } from '../../../server/vocalstack';
import { allow, audioUrl, mediaToken, sentences, verify } from '../../../server/widgets';

const downloadUrl = auth.elevate(files.generateFileDownloadUrl);

const WORKING = ['queued', 'fetching', 'transcribing'];

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const session = await verify<{ tr: string; u: string; fileId: string; nonce: string; video: boolean; reserved: number }>(c, new URL(request.url).searchParams.get('session'), 'ups');
  allow(c, 'upload-status', 60);
  const s = await connected(c.instanceId);
  const vs = new VocalStack(s.apiKey);
  const path = `/v1/transcriptions/${encodeURIComponent(session.tr)}`;
  const tx = await vs.get(path);
  const job = tx?.job ?? {};
  const state = String(job.state ?? tx?.state ?? 'queued');
  if (WORKING.includes(state)) return { state, progress: Number(job.progress?.pct ?? 0) };
  if (state !== 'done') {
    const stopped = state === 'stopped' || job.errorCode === 'stopped';
    if ((await settleUsage(session.u, stopped ? Math.ceil(Number(tx?.durationS ?? 0)) : 0)) && !stopped) {
      await deleteUpload(session.nonce, session.fileId).catch((e) => console.error('VocalStack could not remove a failed upload', (e as Error).message));
    }
    return { state: 'failed', error: stopped ? 'The transcription was stopped.' : state === 'failed' ? String(job.error || 'The transcription failed.') : 'The transcription could not start. Try again.' };
  }
  await settleUsage(session.u, Math.ceil(Number(tx?.durationS ?? session.reserved)));
  const snap = await vs.get(`${path}/transcript`);
  const own = await downloadUrl(session.fileId, { expirationInMinutes: 360 }).then((r) => r.downloadUrls?.[0]?.url ?? '').catch(() => '');
  const media = /^https:\/\//.test(own) ? own : audioUrl(session.tr, await mediaToken(s, session.tr));
  return { state, url: media, video: session.video && media === own, sentences: sentences(snap) };
});
