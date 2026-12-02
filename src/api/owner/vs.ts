import type { APIRoute } from '@wix/custom-extensions/types';
import { body, handle, HttpError, owner, str } from '../../server/http';
import { forgetTranscriptionJob } from '../../server/media';
import { messageOf, vsRequest, type Query } from '../../server/proxy';
import { connected } from '../../server/sites';
import { findTranscript, removeTranscript, syncTranscript } from '../../server/transcripts';
import { forgetCached } from '../../server/widgets';

const ALLOW: Record<string, string[]> = {
  GET: [
    'me',
    'languages',
    'tags',
    'metadata-fields',
    'support/tickets',
    'support/tickets/{id}',
    'rtmp',
    'transcriptions',
    'transcriptions/probe',
    'transcriptions/lookup',
    'transcriptions/{id}',
    'transcriptions/{id}/share-links',
    'transcriptions/{id}/transcript',
    'transcriptions/{id}/translation',
    'transcriptions/{id}/summary',
    'transcriptions/{id}/job',
    'transcriptions/{id}/corrections',
    'transcriptions/{id}/voice',
    'transcriptions/{id}/export',
    'transcriptions/{id}/media-token',
    'broadcasts',
    'broadcasts/{id}',
    'broadcasts/{id}/share-links',
    'broadcasts/{id}/audio-sources/{id}/check',
  ],
  POST: [
    'tags',
    'metadata-fields',
    'support/tickets',
    'support/tickets/{id}/messages',
    'support/tickets/{id}/close',
    'tags/{id}/transcriptions',
    'corrections/{id}/revert',
    'transcriptions',
    'transcriptions/live',
    'transcriptions/{id}/archive',
    'transcriptions/{id}/restore',
    'transcriptions/{id}/purge',
    'transcriptions/{id}/start',
    'transcriptions/{id}/stop',
    'transcriptions/{id}/pause',
    'transcriptions/{id}/resume',
    'transcriptions/{id}/summarize',
    'transcriptions/{id}/job/retry',
    'transcriptions/{id}/corrections',
    'transcriptions/{id}/retranscribe',
    'transcriptions/{id}/publish-token',
    'transcriptions/{id}/voice',
    'transcriptions/{id}/share-links',
    'broadcasts',
    'broadcasts/{id}/archive',
    'broadcasts/{id}/restore',
    'broadcasts/{id}/purge',
    'broadcasts/{id}/record',
    'broadcasts/{id}/audio-sources',
    'broadcasts/{id}/share-links',
  ],
  PATCH: ['tags/{id}', 'metadata-fields/{id}', 'transcriptions/{id}', 'broadcasts/{id}', 'share-links/{id}'],
  PUT: ['transcriptions/{id}/broadcasts/{id}', 'transcriptions/{id}/appearances/{id}'],
  DELETE: ['tags/{id}', 'metadata-fields/{id}', 'transcriptions/{id}/broadcasts/{id}', 'broadcasts/{id}/audio-sources/{id}', 'share-links/{id}'],
};

const PATTERNS: Record<string, RegExp[]> = Object.fromEntries(
  Object.entries(ALLOW).map(([m, list]) => [m, list.map((p) => new RegExp(`^${p.replace(/\{id\}/g, '[A-Za-z0-9_-]+')}$`))]),
);

function allowed(method: string, path: string): boolean {
  return (PATTERNS[method] ?? []).some((r) => r.test(path));
}

type ProxyBody = { method?: string; path?: string; query?: Query; body?: unknown; idempotencyKey?: string; resync?: string };

export const POST: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const b = await body<ProxyBody>(request);
  const method = str(b.method, 10).toUpperCase() || 'GET';
  const path = str(b.path, 300).replace(/^\/+|\/+$/g, '');
  if (!allowed(method, path)) throw new HttpError(403, 'This VocalStack request is not available from the Wix dashboard.', 'not_allowed');
  const s = await connected(me.instanceId);
  const headers: Record<string, string> = {};
  const idem = str(b.idempotencyKey, 200);
  if (idem) headers['Idempotency-Key'] = idem;
  const query: Query = {};
  for (const [k, v] of Object.entries(b.query ?? {})) if (/^[A-Za-z0-9_[\]]{1,60}$/.test(k)) query[k] = v;
  const res = await vsRequest(s.apiKey, method, path, { query, body: b.body, headers });
  const type = res.headers.get('content-type') ?? '';
  if (res.ok && !type.includes('json')) {
    const out = new Headers({ 'Content-Type': type || 'application/octet-stream', 'Cache-Control': 'no-store' });
    const disposition = res.headers.get('content-disposition');
    if (disposition) out.set('Content-Disposition', disposition);
    return new Response(res.body, { status: res.status, headers: out });
  }
  if (res.status >= 300 && res.status < 400) {
    return Response.json({ location: res.headers.get('location') ?? '' }, { headers: { 'Cache-Control': 'no-store' } });
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const m = messageOf(res.status, data);
    return Response.json({ error: m.message, code: m.code, details: data?.data?.details ?? null }, { status: m.status });
  }
  if (method !== 'GET' && path.startsWith('metadata-fields')) forgetCached(`fields|${me.instanceId}`);
  if (method !== 'GET') {
    const gone = path.match(/^transcriptions\/([A-Za-z0-9_-]+)\/(purge|archive)$/);
    if (gone) {
      await removeTranscript(gone[1]).catch(() => undefined);
      if (gone[2] === 'purge') await forgetTranscriptionJob(gone[1]).catch(() => undefined);
      forgetCached(`tx|${me.instanceId}|${gone[1]}`);
    } else {
      const resync = str(b.resync, 100);
      if (resync && s.settings.copyToCms && (await findTranscript(resync))) {
        await syncTranscript(me.instanceId, s.apiKey, resync).catch(() => undefined);
      }
    }
  }
  if (data === null) return new Response(null, { status: 204 });
  return Response.json(data, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
});
