export function clock(s: number | null | undefined): string {
  const t = Math.max(0, Math.floor(Number(s) || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(sec).padStart(2, '0')}`;
}

export function bytes(n: number | null | undefined): string {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let x = v / 1024;
  let i = 0;
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024;
    i++;
  }
  return `${x.toFixed(x < 10 ? 1 : 0)} ${units[i]}`;
}

export function when(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function bareUrl(u: string | null | undefined): string {
  return String(u ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
}

export function seconds(text: string): number | null {
  const parts = text.trim().split(':');
  if (!parts[0] || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  return parts.reduce((t, p) => t * 60 + parseFloat(p), 0);
}

export const RUNNING = ['queued', 'fetching', 'cropping', 'transcribing'];

export type Tx = {
  id: string;
  name: string;
  title?: string | null;
  live?: boolean;
  state: string;
  lifecycle: string;
  createdAt: string;
  startedAt?: string | null;
  durationS?: number | null;
  createdByApiKeyId?: string | null;
  settings?: { spokenLanguage?: string | null; speakerLabels?: 'auto' | 'on' | 'off' };
  spokenLanguage?: string | null;
  tags?: { id: string; name: string; color: string }[];
  metadata?: import('../../../../../shared/metadata').Metadata;
  broadcasts?: { id: string; name: string; shareUrl: string; code: string }[];
  source?: { kind: string; url?: string };
  ingest?: { state: string } | null;
  shareUrl?: string;
  code?: string;
  job?: {
    state: string;
    error?: string | null;
    errorCode?: string | null;
    hasAudio?: boolean;
    hasVideo?: boolean;
    progress?: { pct?: number; totalS?: number | null };
    crop?: { startS: number; endS?: number | null } | null;
    queue?: { position: number } | null;
    source?: { kind: string; name?: string; url?: string | null; durationS?: number | null; bytes?: number | null; format?: string | null; thumbnailUrl?: string | null; embedId?: string | null; site?: string | null } | null;
    createdAt?: string;
  } | null;
};

export function isRecording(t: Tx): boolean {
  return Boolean(t.live) && ['live', 'paused', 'pending'].includes(t.state);
}

export function jobLength(t: Tx): number {
  const j = t.job;
  if (!j) return 0;
  const total = j.crop?.endS ?? j.source?.durationS ?? j.progress?.totalS ?? 0;
  return Math.max(0, total - (j.crop?.startS ?? 0));
}

export type StatusChip = { label: string; skin: 'standard' | 'danger' | 'warning' | 'neutral' | 'success' | 'general'; pct?: number } | null;

export function statusOf(t: Tx): StatusChip {
  if (t.live) {
    if (t.state === 'live') return { label: 'Live', skin: 'danger' };
    if (t.state === 'paused') return { label: 'Paused', skin: 'warning' };
    if (t.state === 'pending') return { label: 'Starting', skin: 'standard' };
    return null;
  }
  const j = t.job;
  switch (j?.state) {
    case undefined:
    case 'done':
      return null;
    case 'transcribing': {
      const pct = Math.round(j.progress?.pct ?? 0);
      return { label: `Transcribing ${pct}%`, skin: 'standard', pct };
    }
    case 'failed':
      return j.errorCode === 'stopped' ? { label: 'Stopped', skin: 'neutral' } : { label: 'Failed', skin: 'danger' };
    case 'fetching':
      return { label: 'Fetching', skin: 'standard', pct: Math.round(j.progress?.pct ?? 0) };
    default:
      return { label: j?.queue ? `Queued (${j.queue.position})` : 'Queued', skin: 'neutral' };
  }
}

export function titleOf(t: Tx): string {
  return (t.live && t.title?.trim()) || t.name || 'Untitled';
}

export function sourceLine(t: Tx): string {
  if (t.live) {
    const k = t.source?.kind;
    if (k === 'mic') return 'Microphone';
    if (t.source?.url) return bareUrl(t.source.url);
    return 'Live';
  }
  const s = t.job?.source;
  if (s?.kind === 'url') return s.site ? `${s.site} · ${bareUrl(s.url)}` : bareUrl(s.url ?? s.name);
  return 'Uploaded file';
}

export function lengthOf(t: Tx): string {
  if (t.live) return isRecording(t) ? 'Live' : t.durationS ? clock(t.durationS) : '—';
  const s = jobLength(t);
  return s ? clock(s) : t.durationS ? clock(t.durationS) : '—';
}
