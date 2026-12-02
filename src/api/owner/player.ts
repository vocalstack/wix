import type { APIRoute } from '@wix/custom-extensions/types';
import { API_URL } from '../../server/config';
import { handle, HttpError, owner, str } from '../../server/http';
import { vsJson } from '../../server/proxy';
import { connected } from '../../server/sites';

export const GET: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const id = str(new URL(request.url).searchParams.get('transcriptionId'), 100);
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new HttpError(400, 'Which transcription?', 'no_id');
  const s = await connected(me.instanceId);
  const t = await vsJson<{ token: string; expiresAt: string }>(s.apiKey, 'GET', `transcriptions/${id}/media-token`);
  const base = `${API_URL}/v1/transcriptions/${id}/audio`;
  const media = encodeURIComponent(t.token);
  return {
    audio: `${base}?kind=delivery&format=mp3&media=${media}`,
    video: `${base}?kind=video&media=${media}`,
    voice: `${base}?kind=voice&voices=synthetic&media=${media}&lang=`,
    expiresAt: t.expiresAt,
  };
});
