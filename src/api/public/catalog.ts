import type { APIRoute } from '@wix/custom-extensions/types';
import { auth } from '@wix/essentials';
import { items } from '@wix/data';
import { caller, handle } from '../../server/http';
import { site } from '../../server/sites';
import { TRANSCRIPTS } from '../../server/config';

const query = auth.elevate(items.query);

export const GET: APIRoute = handle(async () => {
  const c = await caller();
  const s = await site(c.instanceId);
  const r = await query(TRANSCRIPTS).descending('_createdDate').limit(100).find();
  return {
    connected: Boolean(s.apiKey),
    publicTags: s.settings.limits.publicTags,
    transcripts: r.items.map((t: any) => ({
      transcriptionId: String(t.transcriptionId ?? ''),
      title: String(t.title ?? ''),
      media: Boolean(t.mediaFileId),
      mediaType: String(t.mediaType ?? ''),
      durationSeconds: Number(t.durationSeconds ?? 0),
    })).filter((t) => t.transcriptionId),
  };
});
