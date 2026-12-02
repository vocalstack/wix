import type { APIRoute } from '@wix/custom-extensions/types';
import { body, handle, HttpError, owner, str } from '../../server/http';
import { jobOfTranscription, saveJob } from '../../server/media';
import { connected } from '../../server/sites';
import { findTranscript, removeTranscript, syncTranscript } from '../../server/transcripts';

export const GET: APIRoute = handle(async ({ request }) => {
  await owner();
  const id = str(new URL(request.url).searchParams.get('transcriptionId'), 100);
  if (!id) throw new HttpError(400, 'Which transcription?', 'no_id');
  const [row, job] = await Promise.all([findTranscript(id), jobOfTranscription(id)]);
  return {
    published: Boolean(row),
    syncedAt: row?.syncedAt ?? null,
    file: job ? { id: job.fileId, name: job.displayName ?? '', mediaType: job.mediaType ?? '', url: job.mediaUrl ?? '' } : null,
  };
});

export const POST: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const b = await body(request);
  const id = str(b.transcriptionId, 100);
  if (!id) throw new HttpError(400, 'Which transcription?', 'no_id');
  const s = await connected(me.instanceId);
  const [row, job] = await Promise.all([findTranscript(id), jobOfTranscription(id)]);
  if (b.auto === true) {
    if (row || !job || job.synced || job.visitor) return { published: Boolean(row), skipped: true };
  }
  if (!s.settings.copyToCms) throw new HttpError(409, 'Copying transcripts to the CMS is off. Turn it on in Settings first.', 'cms_off');
  await syncTranscript(me.instanceId, s.apiKey, id, job ? { mediaFileId: job.fileId, mediaUrl: job.mediaUrl, mediaType: job.mediaType } : undefined);
  if (job && (!job.synced || job.state !== 'done')) await saveJob({ ...job, synced: true, state: 'done', pct: 100, error: '' });
  return { published: true };
});

export const DELETE: APIRoute = handle(async ({ request }) => {
  await owner();
  const id = str(new URL(request.url).searchParams.get('transcriptionId'), 100);
  if (!id) throw new HttpError(400, 'Which transcription?', 'no_id');
  await removeTranscript(id);
  return { published: false };
});
