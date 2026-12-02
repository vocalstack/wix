import { auth } from '@wix/essentials';
import { items } from '@wix/data';
import { TRANSCRIPTS } from './config';
import { site } from './sites';
import { VocalStack } from './vocalstack';
import { metadataFields } from './metadata';
import { publicColumns } from '../shared/metadata';
import { transcriptionTitle } from '../shared/widgets';

export type TranscriptRow = {
  _id?: string;
  title?: string;
  transcriptionId: string;
  code?: string;
  mediaFileId?: string;
  mediaUrl?: string;
  mediaType?: string;
  status?: string;
  language?: string;
  durationSeconds?: number;
  summaryTitle?: string;
  summary?: string;
  text?: string;
  transcriptHtml?: string;
  speakers?: string[];
  tags?: string[];
  recordedAt?: string;
  location?: string;
  event?: string;
  description?: string;
  externalId?: string;
  externalUrl?: string;
  episode?: number | null;
  license?: string;
  metadata?: Record<string, unknown>;
  syncedAt?: Date;
};

const query = auth.elevate(items.query);
const insert = auth.elevate(items.insert);
const update = auth.elevate(items.update);
const remove = auth.elevate(items.remove);

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function clock(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}

type Sentence = { speaker: number; text: string; start: number; suppressed?: boolean };
type Speaker = { speaker: number; name: string };

export function paragraphs(sentences: Sentence[], speakers: Speaker[], labels: boolean): { speaker: string; start: number; text: string }[] {
  const names = new Map<number, string>();
  for (const s of speakers) names.set(s.speaker, s.name || `Speaker ${s.speaker + 1}`);
  const out: { idx: number; speaker: string; start: number; text: string[] }[] = [];
  for (const s of sentences) {
    const text = (s.text ?? '').trim();
    if (!text || s.suppressed) continue;
    const last = out[out.length - 1];
    if (last && last.idx === s.speaker && last.text.length < 12) last.text.push(text);
    else out.push({ idx: s.speaker, speaker: labels ? names.get(s.speaker) ?? `Speaker ${s.speaker + 1}` : '', start: s.start, text: [text] });
  }
  return out.map((p) => ({ speaker: p.speaker, start: p.start, text: p.text.join(' ') }));
}

export async function findTranscript(transcriptionId: string): Promise<TranscriptRow | null> {
  const r = await query(TRANSCRIPTS).eq('transcriptionId', transcriptionId).limit(1).find();
  return (r.items[0] as TranscriptRow | undefined) ?? null;
}

export async function transcriptsFor(transcriptionIds: string[]): Promise<TranscriptRow[]> {
  if (!transcriptionIds.length) return [];
  const r = await query(TRANSCRIPTS).hasSome('transcriptionId', transcriptionIds).limit(100).find();
  return r.items as TranscriptRow[];
}

export async function transcriptsForFiles(fileIds: string[]): Promise<TranscriptRow[]> {
  if (!fileIds.length) return [];
  const r = await query(TRANSCRIPTS).hasSome('mediaFileId', fileIds).limit(100).find();
  return r.items as TranscriptRow[];
}

export async function saveTranscript(row: TranscriptRow): Promise<TranscriptRow> {
  const existing = row._id ? row : await findTranscript(row.transcriptionId);
  if (existing?._id) return (await update(TRANSCRIPTS, { ...existing, ...row, _id: existing._id })) as TranscriptRow;
  return (await insert(TRANSCRIPTS, row)) as TranscriptRow;
}

export async function removeTranscript(transcriptionId: string): Promise<void> {
  const r = await findTranscript(transcriptionId);
  if (r?._id) await remove(TRANSCRIPTS, r._id);
}

export async function publishedTranscription(instanceId: string, transcriptionId: string): Promise<boolean> {
  if (!instanceId || !transcriptionId) return false;
  return (await findTranscript(transcriptionId)) !== null;
}

export async function syncTranscript(
  instanceId: string,
  apiKey: string,
  transcriptionId: string,
  extra?: { mediaFileId?: string; mediaUrl?: string; mediaType?: string },
): Promise<void> {
  const s = await site(instanceId);
  if (!s.settings.copyToCms) return;
  const vs = new VocalStack(apiKey);
  const id = encodeURIComponent(transcriptionId);
  const [tx, snap, sum, existing, fields] = await Promise.all([
    vs.get(`/v1/transcriptions/${id}`),
    vs.get(`/v1/transcriptions/${id}/transcript`),
    vs.get(`/v1/transcriptions/${id}/summary`).catch(() => null),
    findTranscript(transcriptionId),
    metadataFields({ ...s, apiKey }).catch(() => []),
  ]);
  const sentences: Sentence[] = Array.isArray(snap?.sentences) ? snap.sentences : [];
  const speakers: Speaker[] = Array.isArray(snap?.speakers) ? snap.speakers : [];
  const labelSetting = snap?.speakerLabels ?? tx?.settings?.speakerLabels ?? 'auto';
  const distinct = new Set(sentences.map((x) => x.speaker)).size;
  const labels = labelSetting === 'on' || (labelSetting === 'auto' && distinct > 1);
  const paras = paragraphs(sentences, speakers, labels);
  const html = paras
    .map((p) => `<p>${p.speaker ? `<strong>${esc(p.speaker)}</strong> <em>${clock(p.start)}</em><br>` : ''}${esc(p.text)}</p>`)
    .join('');
  const text = paras.map((p) => (p.speaker ? `${p.speaker}: ${p.text}` : p.text)).join('\n\n');
  const heard = new Set(sentences.map((x) => x.speaker));
  const names = speakers.filter((x) => heard.has(x.speaker)).map((x) => x.name || `Speaker ${x.speaker + 1}`);
  const ready = sum?.state === 'ready';
  const row: TranscriptRow = {
    ...(existing ?? {}),
    transcriptionId,
    title: transcriptionTitle(tx, ready ? sum?.title : '', existing?.title) || 'Transcription',
    code: String(tx?.code ?? ''),
    status: String(tx?.job?.state ?? tx?.state ?? ''),
    language: String(tx?.spokenLanguage ?? tx?.settings?.spokenLanguage ?? sentences[0]?.['language' as keyof Sentence] ?? ''),
    durationSeconds: typeof tx?.durationS === 'number' ? Math.round(tx.durationS) : existing?.durationSeconds ?? 0,
    summaryTitle: ready ? String(sum?.title ?? '') : existing?.summaryTitle ?? '',
    summary: ready ? String(sum?.summary ?? '') : existing?.summary ?? '',
    text: text.slice(0, 500000),
    transcriptHtml: html.slice(0, 900000),
    speakers: labels ? names : [],
    tags: Array.isArray(tx?.tags) ? tx.tags.map((t: { name: string }) => String(t.name)) : [],
    ...publicColumns(tx?.metadata, fields),
    syncedAt: new Date(),
  };
  if (extra?.mediaFileId) row.mediaFileId = extra.mediaFileId;
  if (extra?.mediaUrl) row.mediaUrl = extra.mediaUrl;
  if (extra?.mediaType) row.mediaType = extra.mediaType;
  await saveTranscript(row);
}
