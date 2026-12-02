export type WidgetId = 'player' | 'transcript' | 'search' | 'playlist' | 'summary' | 'download' | 'clip' | 'record' | 'upload';

export type Option = { id: string; value: string };

export type Field = {
  name: string;
  label: string;
  kind: 'transcription' | 'tag' | 'text' | 'time' | 'toggle' | 'choice' | 'color' | 'languages' | 'formats' | 'language';
  fallback?: string;
  placeholder?: string;
  info?: string;
  options?: Option[];
  when?: { name: string; is: string; fallback: string };
};

export type Need = 'transcription' | 'tag' | 'record' | 'upload';

export type WidgetSpec = {
  id: WidgetId;
  name: string;
  purpose: string;
  help: string;
  need: Need;
  height: number;
  fields: Field[];
};

export const SPEAKER_CHOICES: Option[] = [
  { id: 'site', value: 'As set for the site' },
  { id: 'auto', value: 'When needed' },
  { id: 'on', value: 'On' },
  { id: 'off', value: 'Off' },
];

export const FORMATS: Option[] = [
  { id: 'txt', value: 'Text' },
  { id: 'srt', value: 'SRT' },
  { id: 'vtt', value: 'WebVTT' },
  { id: 'pdf', value: 'PDF' },
];

const accent: Field = { name: 'accent', label: 'Accent color', kind: 'color' };
const timestamps: Field = { name: 'timestamps', label: 'Show times', kind: 'toggle', fallback: 'true' };
const speakers: Field = { name: 'speakers', label: 'Show speakers', kind: 'toggle', fallback: 'true' };
const transcript: Field = { name: 'transcript', label: 'Show the transcript', kind: 'toggle', fallback: 'true' };
const transcription: Field = { name: 'transcription', label: 'Transcript', kind: 'transcription' };
const details: Field = { name: 'details', label: 'Show public details', kind: 'toggle', fallback: 'true', info: 'The transcription’s details marked public in VocalStack, such as when and where it was recorded.' };
const filter: Field = { name: 'filter', label: 'Only where', kind: 'text', placeholder: 'series=Advent', info: 'Keep only the transcriptions whose VocalStack field has this value: the field’s key, =, the value. Leave empty for all.' };
const tag: Field = { name: 'tag', label: 'Tag', kind: 'tag', info: 'Only transcriptions with this tag are shown.' };
const spoken: Field = { name: 'language', label: 'Spoken language', kind: 'language', info: 'Leave it on Detect automatically to detect it.' };
const speakerLabels: Field = { name: 'speakers', label: 'Speaker labels', kind: 'choice', fallback: 'site', options: SPEAKER_CHOICES };
const upTo = (ns: string[]): Option[] => ns.map((n) => ({ id: n, value: `Up to ${n}` }));

export const WIDGETS: WidgetSpec[] = [
  {
    id: 'player',
    name: 'Player',
    purpose: 'Plays a transcription or a live broadcast with its transcript, in the listener’s language.',
    help: 'Listeners can pick another language from the languages the site offers. Translations and spoken lines are billed to the site’s VocalStack account.',
    need: 'transcription',
    height: 520,
    fields: [
      { name: 'source', label: 'Play', kind: 'choice', fallback: 'transcription', options: [{ id: 'transcription', value: 'A transcript' }, { id: 'broadcast', value: 'A live broadcast' }] },
      { ...transcription, when: { name: 'source', is: 'transcription', fallback: 'transcription' } },
      { name: 'code', label: 'Broadcast share link', kind: 'text', placeholder: 'Share link or code', info: 'Make a share link for the broadcast on the Broadcasts tab, then paste it here. Only public share links work.', when: { name: 'source', is: 'broadcast', fallback: 'transcription' } },
      transcript,
      timestamps,
      speakers,
      { name: 'languages', label: 'Languages offered', kind: 'languages', info: 'Leave empty to offer every language the site offers.' },
      details,
      accent,
    ],
  },
  {
    id: 'transcript',
    name: 'Transcript',
    purpose: 'The transcript of one transcription, with a player. Clicking a line plays it from there.',
    help: 'Click a line to hear it from there.',
    need: 'transcription',
    height: 420,
    fields: [transcription, { name: 'player', label: 'Show the player', kind: 'toggle', fallback: 'true' }, timestamps, speakers, accent],
  },
  {
    id: 'search',
    name: 'Search',
    purpose: 'Visitors search what was said in the transcriptions with a tag, and play a result from that line.',
    help: 'Visitors search what was said in the transcriptions with this tag, and play a result from the line that was found.',
    need: 'tag',
    height: 520,
    fields: [tag, { name: 'placeholder', label: 'Search box text', kind: 'text', placeholder: 'Search what was said' }, { name: 'limit', label: 'Results', kind: 'choice', fallback: '10', options: upTo(['5', '10', '20']) }, timestamps, speakers, accent],
  },
  {
    id: 'playlist',
    name: 'Playlist',
    purpose: 'The finished transcriptions with a tag, newest first, played one at a time with their transcript.',
    help: 'The finished transcriptions with this tag, newest first. One plays at a time.',
    need: 'tag',
    height: 560,
    fields: [tag, filter, { name: 'limit', label: 'Items', kind: 'choice', fallback: '20', options: upTo(['5', '10', '20', '50']) }, details, transcript, timestamps, speakers, accent],
  },
  {
    id: 'summary',
    name: 'Summary',
    purpose: 'The title and summary VocalStack wrote for a transcription, as show notes.',
    help: 'A transcription made without a summary shows none.',
    need: 'transcription',
    height: 300,
    fields: [transcription, { name: 'heading', label: 'Label above', kind: 'text', placeholder: 'Show notes' }, { name: 'title', label: 'Show the title', kind: 'toggle', fallback: 'true' }, accent],
  },
  {
    id: 'download',
    name: 'Transcript Download',
    purpose: 'Buttons that download a transcript as text, subtitles (SRT, WebVTT) or PDF.',
    help: 'Visitors download the transcript as text, subtitles (SRT, WebVTT) or PDF.',
    need: 'transcription',
    height: 160,
    fields: [transcription, { name: 'label', label: 'Title', kind: 'text', placeholder: 'Download the transcript' }, { name: 'formats', label: 'Formats', kind: 'formats', info: 'Leave all four ticked to offer every format.' }, accent],
  },
  {
    id: 'clip',
    name: 'Clip',
    purpose: 'A quote from a transcription with a button that plays just that part.',
    help: 'The quote is what was said between the start and the end. Play plays just that part.',
    need: 'transcription',
    height: 200,
    fields: [
      transcription,
      { name: 'start', label: 'Starts at', kind: 'time', placeholder: '1:30', info: 'Minutes and seconds, such as 1:30, or hours too, such as 1:02:03.' },
      { name: 'end', label: 'Ends at', kind: 'time', placeholder: '2:05' },
      { name: 'quote', label: 'Quote', kind: 'text', placeholder: 'What was said there', info: 'Leave empty to show the transcript of that part.' },
      accent,
    ],
  },
  {
    id: 'record',
    name: 'Record Button',
    purpose: 'Visitors record from their microphone or a browser tab and watch the transcript appear as they speak.',
    help: 'Who may record, and for how long, is set in Settings. Recordings are saved in the site’s VocalStack workspace and billed to it.',
    need: 'record',
    height: 420,
    fields: [
      { name: 'label', label: 'Button text', kind: 'text', placeholder: 'Record' },
      { name: 'sources', label: 'Record from', kind: 'choice', fallback: 'mic', options: [{ id: 'mic', value: 'Microphone' }, { id: 'tab', value: 'A browser tab' }, { id: 'both', value: 'Let the visitor choose' }] },
      { name: 'title', label: 'Recording name', kind: 'text', placeholder: 'Website recording', info: 'The name each recording gets in VocalStack.' },
      spoken,
      speakerLabels,
      accent,
    ],
  },
  {
    id: 'upload',
    name: 'Upload Button',
    purpose: 'Visitors upload audio or video; it is saved in the Media Manager and transcribed.',
    help: 'Files go into the site’s Media Manager (VocalStack uploads) and are transcribed. Who may upload, the size limit and the minutes a day are set in Settings.',
    need: 'upload',
    height: 420,
    fields: [
      { name: 'label', label: 'Button text', kind: 'text', placeholder: 'Upload audio or video' },
      { name: 'title', label: 'Transcription name', kind: 'text', placeholder: 'The file’s name', info: 'The name each upload gets in VocalStack. Leave empty to use the file’s name.' },
      spoken,
      speakerLabels,
      accent,
    ],
  },
];

export function widgetSpec(id: string): WidgetSpec | undefined {
  return WIDGETS.find((w) => w.id === id);
}

export function fieldShown(f: Field, values: Record<string, string>): boolean {
  if (!f.when) return true;
  return (values[f.when.name] || f.when.fallback) === f.when.is;
}

export function cleanProps(id: string, input: unknown): Record<string, string> {
  const spec = widgetSpec(id);
  const src = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const out: Record<string, string> = {};
  for (const f of spec?.fields ?? []) {
    const v = src[f.name];
    out[f.name] = typeof v === 'string' ? v.trim().slice(0, 500) : '';
  }
  return out;
}

export type Setup = { id: string; widget: WidgetId; name: string; props: Record<string, string>; updatedAt: string };

export function transcriptionTitle(tx: unknown, ...fallbacks: unknown[]): string {
  const t = (tx ?? {}) as { name?: unknown; title?: unknown };
  for (const v of [t.name, t.title, ...fallbacks]) {
    const s = typeof v === 'string' ? v.trim() : '';
    if (s) return s;
  }
  return '';
}
