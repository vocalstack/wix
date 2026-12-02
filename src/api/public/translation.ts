import type { APIRoute } from '@wix/custom-extensions/types';
import { caller, handle, HttpError } from '../../server/http';
import { VocalStack } from '../../server/vocalstack';
import { allow, cleanId, offered, peek, put, visible, previewing } from '../../server/widgets';

type Line = { id: number; start: number; end: number; speaker: number; original: string; text: string; translated: boolean };

export const GET: APIRoute = handle(async ({ request }) => {
  const c = await caller();
  const q = new URL(request.url).searchParams;
  const id = cleanId(q.get('transcription'));
  const lang = String(q.get('lang') ?? '');
  allow(c, 'translation-read', 60);
  const { s } = await visible(c, id, previewing(c, request));
  const langs = await offered(s);
  const l = langs.find((x) => x.code === lang);
  if (!l) throw new HttpError(403, 'This language isn’t offered here.', 'language_not_offered');
  const key = `tr|${s.instanceId}|${id}|${lang}`;
  const done = peek(key);
  if (done) return done;
  allow(c, 'translation', 20);
  const vs = new VocalStack(s.apiKey);
  const path = `/v1/transcriptions/${encodeURIComponent(id)}`;
  const snap = await vs.get(`${path}/transcript`, { lang });
  const lines = new Map<number, Line>();
  const missing: number[] = [];
  for (const x of snap?.sentences ?? []) {
    const text = String(x?.text ?? '').trim();
    if (x?.status === 'dropped' || x?.suppressed || !text) continue;
    const sid = Number(x.sentenceId ?? 0);
    const t = x?.translations?.[lang] ?? (x?.language === lang ? text : null);
    if (t == null) missing.push(sid);
    lines.set(sid, { id: sid, start: Number(x.start ?? 0), end: Number(x.end ?? 0), speaker: Number(x.speaker ?? -1), original: text, text: t == null ? text : String(t).trim(), translated: t != null });
  }
  const batches: number[][] = [];
  for (let i = 0; i < missing.length && batches.length < 4; i += 40) batches.push(missing.slice(i, i + 40));
  const answers = await Promise.all(batches.map((b) => vs.get(`${path}/translation`, { lang, sentences: b.join(',') }).catch(() => null)));
  for (const a of answers) for (const [k, v] of Object.entries(a?.translations ?? {})) {
    const line = lines.get(Number(k));
    if (line && String(v).trim()) Object.assign(line, { text: String(v).trim(), translated: true });
  }
  let clips: { parts?: Record<string, number>; rev?: Record<string, string> } = {};
  if (l.voice) {
    const rows = await vs.get(`${path}/voice`, { lang }).catch(() => []);
    const list = Array.isArray(rows) ? rows.filter((r: any) => r?.lang === lang) : [];
    const row = list.find((r: any) => r?.voiceKey === '') ?? list.find((r: any) => Array.isArray(r?.chosenFor) && r.chosenFor.length) ?? null;
    if (row) clips = { parts: row.clipParts ?? {}, rev: row.clipRev ?? {} };
  }
  const out = {
    lang,
    transcriptionId: id,
    voice: l.voice,
    clips,
    pending: [...lines.values()].some((x) => !x.translated),
    sentences: [...lines.values()].sort((a, b) => a.start - b.start),
  };
  if (!out.pending) put(key, 6 * 3600_000, out);
  return out;
});
