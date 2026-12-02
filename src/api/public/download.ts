import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle, HttpError } from '../../server/http';
import { VocalStack } from '../../server/vocalstack';
import { allow, cleanId, visible, previewing } from '../../server/widgets';
import { transcriptionTitle } from '../../shared/widgets';

const TYPES: Record<string, string> = {
  txt: 'text/plain; charset=utf-8',
  srt: 'application/x-subrip; charset=utf-8',
  vtt: 'text/vtt; charset=utf-8',
  pdf: 'application/pdf',
};

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  allow(c, 'download', 10);
  const q = new URL(request.url).searchParams;
  const id = cleanId(q.get('transcription'));
  const format = String(q.get('format') ?? '');
  if (!TYPES[format]) throw new HttpError(400, 'Choose text, SRT, WebVTT or PDF.', 'bad_format');
  const { s, tx } = await visible(c, id, previewing(c, request));
  const res = await new VocalStack(s.apiKey).fetch(`/v1/transcriptions/${encodeURIComponent(id)}/export`, { query: { format } });
  if (!res.ok) throw new HttpError(502, 'This download is not available right now. Try again later.', 'export_failed');
  const name = ((transcriptionTitle(tx) || 'transcript').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 80) || 'transcript') + '.' + format;
  return new Response(await res.arrayBuffer(), {
    headers: {
      'Content-Type': TYPES[format],
      'Content-Disposition': `attachment; filename="${name.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'private, max-age=300',
      'X-Robots-Tag': 'noindex',
    },
  });
});
