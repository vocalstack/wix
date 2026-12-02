import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle } from '../../server/http';
import { findTranscript } from '../../server/transcripts';
import { VocalStack } from '../../server/vocalstack';
import { publicMetadata } from '../../server/metadata';
import { allow, audioUrl, cached, cleanId, mediaToken, sentences, visible, previewing } from '../../server/widgets';
import { transcriptionTitle } from '../../shared/widgets';

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  allow(c, 'player', 40);
  const id = cleanId(new URL(request.url).searchParams.get('transcription'));
  const { s, tx } = await visible(c, id, previewing(c, request));
  return cached(`player|${s.instanceId}|${id}`, 5 * 60_000, async () => {
    const vs = new VocalStack(s.apiKey);
    const [token, snap, row, details] = await Promise.all([
      mediaToken(s, id),
      vs.get(`/v1/transcriptions/${encodeURIComponent(id)}/transcript`),
      findTranscript(id).catch(() => null),
      publicMetadata(s, tx?.metadata).catch(() => []),
    ]);
    const fileUrl = row?.mediaFileId && /^https:\/\//.test(row?.mediaUrl ?? '') ? String(row.mediaUrl) : '';
    const video = fileUrl ? String(row?.mediaType ?? '').startsWith('video') : false;
    return {
      transcriptionId: id,
      title: transcriptionTitle(tx, row?.title, row?.summaryTitle),
      duration: Number(tx?.durationS ?? 0),
      audioUrl: audioUrl(id, token),
      mediaUrl: fileUrl,
      video,
      mediaToken: token,
      labelled: (snap?.speakerLabels ?? tx?.settings?.speakerLabels ?? 'auto') !== 'off',
      names: Object.fromEntries((snap?.speakers ?? []).filter((a: any) => a?.name).map((a: any) => [String(a.speaker), String(a.name)])),
      sentences: sentences(snap),
      details,
    };
  });
});
