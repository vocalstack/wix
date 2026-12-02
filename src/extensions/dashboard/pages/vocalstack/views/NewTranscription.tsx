import { useState } from 'react';
import { Box, Button, Cell, Dropdown, FormField, Input, Layout, RadioGroup, SegmentedToggle, Text, TextButton, ToggleSwitch } from '@wix/design-system';
import { canCaptureTab, canRecord, requestStream } from '../lib/capture';
import { errorMessage, languageOptions, seg, SPEAKER_OPTIONS, useLanguages, vs, type SiteSettings } from '../lib/client';
import { seconds, type Tx } from '../lib/format';
import { useNav } from '../nav';
import { Actions, ErrorBox, Muted, Note, Screen, Section, Stack } from '../ui';
import { LiveRecorder } from './LiveRecorder';
import { buildPatch, metadataError, patchIsEmpty, problems, type Draft, type MetadataPatch } from '../lib/metadata';
import { MetadataForm, useFields } from './detail/MetadataInputs';

type Probe = { ok: boolean; kind: string; title?: string | null; durationS?: number | null; problem?: string | null; media?: { url: string; title?: string | null }[]; siteName?: string | null; error?: string };

function settingsOf(language: string, speakers: string, summary: boolean) {
  const s: Record<string, unknown> = { speakerLabels: speakers };
  if (language) s.spokenLanguage = language;
  if (summary) Object.assign(s, { summary: true, title: true });
  return s;
}

export default function NewTranscription({ defaults }: { defaults: SiteSettings }) {
  const { go } = useNav();
  const languages = useLanguages();
  const [kind, setKind] = useState<'link' | 'live'>('link');
  const [name, setName] = useState('');
  const [language, setLanguage] = useState(defaults.language);
  const [speakers, setSpeakers] = useState<string>(defaults.speakers);
  const [url, setUrl] = useState('');
  const [liveSource, setLiveSource] = useState<'mic' | 'tab' | 'stream'>('mic');
  const [probe, setProbe] = useState<Probe | null>(null);
  const [existing, setExisting] = useState<Tx | null>(null);
  const [summary, setSummary] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const { fields } = useFields();
  const [showMeta, setShowMeta] = useState(false);
  const [meta, setMeta] = useState<Draft>({});
  const [metaErrors, setMetaErrors] = useState<Record<string, string>>({});
  const [recording, setRecording] = useState<{ stream: MediaStream; transcriptionId: string; streamUrl: string } | null>(null);

  const done = (id: string) => go(`/transcriptions/${id}`, true);

  const metadata = (): MetadataPatch | null | false => {
    if (!showMeta || !fields?.length) return null;
    const found = problems(meta, fields);
    setMetaErrors(found);
    if (Object.keys(found).length) {
      setError('Some metadata needs fixing before it can be sent.');
      return false;
    }
    const p = buildPatch({}, meta, fields);
    return patchIsEmpty(p) ? null : p;
  };

  const check = async () => {
    setBusy('probe');
    setError('');
    setProbe(null);
    try {
      const r = await vs<Probe>('transcriptions/probe', { query: { url: url.trim() } });
      setProbe(r);
      if (r.kind === 'live') {
        setKind('live');
        setLiveSource('stream');
      }
      if (!name && r.title) setName(r.title.slice(0, 80));
    } catch (e) {
      setProbe({ ok: false, kind: 'unknown', error: errorMessage(e) });
    } finally {
      setBusy('');
    }
  };

  const fromLink = async (again: boolean) => {
    const startS = from.trim() ? seconds(from) : null;
    const endS = to.trim() ? seconds(to) : null;
    if ((from.trim() && startS === null) || (to.trim() && endS === null) || (startS !== null && endS !== null && endS <= startS)) {
      setError('Write the part to transcribe as times, such as 1:30 and 12:00, the end after the start.');
      return;
    }
    const md = metadata();
    if (md === false) return;
    setBusy('link');
    setError('');
    try {
      if (!again) {
        const found = await vs<{ transcription?: Tx | null }>('transcriptions/lookup', { query: { url: url.trim() } }).catch(() => null);
        if (found?.transcription) {
          setExisting(found.transcription);
          setBusy('');
          return;
        }
      }
      const part = { ...(startS !== null ? { startS } : {}), ...(endS !== null ? { endS } : {}) };
      const urls = probe?.media?.length ? probe.media.map((m) => m.url) : [url.trim()];
      let first: string | null = null;
      for (const u of urls) {
        const m: MetadataPatch | null = md && first && md.externalId ? { ...md, externalId: undefined } : md;
        const t: Tx = await vs<Tx>('transcriptions', {
          method: 'POST',
          idempotent: true,
          body: { url: u, ...(name.trim() ? { name: name.trim() } : {}), ...part, settings: settingsOf(language, speakers, summary), ...(m ? { metadata: m } : {}) },
        });
        first ??= t.id;
      }
      if (first) done(first);
    } catch (e) {
      setError(md ? metadataError(e, md) : errorMessage(e));
      setBusy('');
    }
  };

  const live = async () => {
    const md = metadata();
    if (md === false) return;
    setBusy('live');
    setError('');
    const browser = liveSource !== 'stream';
    let stream: MediaStream | null = null;
    if (browser) {
      try {
        stream = await requestStream(liveSource === 'tab' ? 'tab' : 'mic');
      } catch (e) {
        setError((e as Error)?.name === 'NoTabAudio' ? 'That share had no sound. Share a browser tab and tick “Share tab audio”.' : 'The browser did not allow the audio here. Allow the microphone for this page and try again.');
        setBusy('');
        return;
      }
    }
    try {
      const t = await vs<Tx>('transcriptions/live', {
        method: 'POST',
        idempotent: true,
        body: { name: name.trim() || 'Live transcription', source: browser ? { kind: 'mic' } : { kind: 'stream', url: url.trim() }, settings: settingsOf(language, speakers, summary), ...(md ? { metadata: md } : {}) },
      });
      const grant = await vs<{ streamUrl?: string }>(`transcriptions/${seg(t.id)}/start`, { method: 'POST', idempotent: true, body: {} });
      if (browser && stream && grant.streamUrl) {
        setRecording({ stream, transcriptionId: t.id, streamUrl: grant.streamUrl });
        setBusy('');
        return;
      }
      done(t.id);
    } catch (e) {
      stream?.getTracks().forEach((x) => x.stop());
      setError(md ? metadataError(e, md) : errorMessage(e));
      setBusy('');
    }
  };

  const crumbs = [{ label: 'Transcriptions', to: '/transcriptions' }, { label: 'New transcription' }];

  if (recording) {
    return (
      <Screen title={name.trim() || 'Live transcription'} crumbs={[{ label: 'Transcriptions' }, { label: name.trim() || 'Live transcription' }]}>
        <Layout>
          <Cell span={8}>
            <Section title="Recording">
              <LiveRecorder stream={recording.stream} transcriptionId={recording.transcriptionId} streamUrl={recording.streamUrl} onFinished={() => done(recording.transcriptionId)} pausable />
            </Section>
          </Cell>
        </Layout>
      </Screen>
    );
  }

  const sources = [
    ...(canRecord() ? [{ value: 'mic', label: 'The microphone of this computer' }] : []),
    ...(canRecord() && canCaptureTab() ? [{ value: 'tab', label: 'The sound of a browser tab (Chrome and Edge)' }] : []),
    { value: 'stream', label: 'A stream VocalStack listens to (YouTube live, radio, HLS)' },
  ];

  const primary =
    kind === 'link' ? (
      <Button onClick={() => fromLink(Boolean(existing))} disabled={!url.trim() || Boolean(busy)}>
        {busy === 'link' ? 'Starting…' : existing ? 'Transcribe again' : 'Transcribe'}
      </Button>
    ) : (
      <Button onClick={live} disabled={(liveSource === 'stream' && !url.trim()) || Boolean(busy)}>
        {busy === 'live' ? 'Starting…' : liveSource === 'stream' ? 'Start live transcription' : 'Start recording'}
      </Button>
    );

  return (
    <Screen
      title="New transcription"
      subtitle="To transcribe a file, add it to the Media Manager and transcribe it on the Media tab."
      crumbs={crumbs}
      back="/transcriptions"
      actions={
        <>
          <Button priority="secondary" onClick={() => go('/transcriptions')}>
            Cancel
          </Button>
          {primary}
        </>
      }
    >
      <Layout>
        <Cell span={8}>
          <Box direction="vertical" gap="SP6">
            <Section
              title="Audio"
              suffix={
                <SegmentedToggle selected={kind} onClick={(_, v) => setKind(v as 'link' | 'live')}>
                  <SegmentedToggle.Button value="link">From a link</SegmentedToggle.Button>
                  <SegmentedToggle.Button value="live">Live</SegmentedToggle.Button>
                </SegmentedToggle>
              }
            >
              {kind === 'link' && (
                <Stack gap="SP3">
                  <FormField label="Link to audio or video" statusMessage="A file’s address, or a page with a recording, such as YouTube, Vimeo or a podcast episode.">
                    <Box gap="SP2">
                      <Box flexGrow={1}>
                        <Input
                          value={url}
                          onChange={(e) => {
                            setUrl(e.target.value);
                            setProbe(null);
                            setExisting(null);
                          }}
                          placeholder="https://"
                        />
                      </Box>
                      <Button priority="secondary" onClick={check} disabled={!url.trim() || Boolean(busy)}>
                        {busy === 'probe' ? 'Checking…' : 'Check link'}
                      </Button>
                    </Box>
                  </FormField>
                  {probe?.error && <Note appearance="warning">{probe.error}</Note>}
                  {probe && !probe.error && !probe.ok && !probe.media?.length && <Note appearance="warning">{probe.problem || 'VocalStack could not find a recording at this link.'}</Note>}
                  {probe?.ok && probe.title && <Muted>Found: {probe.title}</Muted>}
                  {(probe?.media?.length ?? 0) > 1 && <Note>This page has {probe!.media!.length} recordings. Each one becomes its own transcription.</Note>}
                  {existing && (
                    <Note title="You already have this one">
                      <Box gap="SP2" verticalAlign="middle">
                        <Text size="small">{existing.name}. Transcribing it again is billed again.</Text>
                        <TextButton size="small" onClick={() => go(`/transcriptions/${existing.id}`)}>
                          Open it
                        </TextButton>
                      </Box>
                    </Note>
                  )}
                  <Layout gap="16px">
                    <Cell span={4}>
                      <FormField label="From (optional)">
                        <Input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="0:00" />
                      </FormField>
                    </Cell>
                    <Cell span={4}>
                      <FormField label="To (optional)">
                        <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="the end" />
                      </FormField>
                    </Cell>
                  </Layout>
                  <Muted>Transcribe only a part, and pay only for that part.</Muted>
                </Stack>
              )}

              {kind === 'live' && (
                <Stack gap="SP3">
                  {probe?.kind === 'live' && <Note>This link is a live stream, so it is transcribed live.</Note>}
                  <FormField label="Audio">
                    <RadioGroup value={liveSource} onChange={(v) => setLiveSource(v as 'mic' | 'tab' | 'stream')}>
                      {sources.map((s) => (
                        <RadioGroup.Radio key={s.value} value={s.value}>
                          {s.label}
                        </RadioGroup.Radio>
                      ))}
                    </RadioGroup>
                  </FormField>
                  {liveSource === 'stream' && (
                    <FormField label="Stream address">
                      <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
                    </FormField>
                  )}
                  <Muted>
                    {liveSource === 'stream'
                      ? 'Live audio is billed by the minute while it records. Stop it from the transcription when you are done.'
                      : 'Live audio is billed by the minute while it records. The transcript appears as you speak; press Stop when you are done.'}
                  </Muted>
                  <Muted>To show it live on your site, record on a broadcast instead (Broadcasts tab).</Muted>
                </Stack>
              )}
            </Section>
            <Section title="Options">
              <Stack gap="SP4">
                <FormField label="Name (optional)">
                  <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
                </FormField>
                <Layout gap="16px">
                  <Cell span={6}>
                    <FormField label="Spoken language">
                      <Dropdown options={languageOptions(languages)} selectedId={language} onSelect={(o) => setLanguage(String(o.id))} />
                    </FormField>
                  </Cell>
                  <Cell span={6}>
                    <FormField label="Speaker labels">
                      <Dropdown options={SPEAKER_OPTIONS} selectedId={speakers} onSelect={(o) => setSpeakers(String(o.id))} />
                    </FormField>
                  </Cell>
                </Layout>
                <Box gap="SP3" verticalAlign="middle">
                  <ToggleSwitch checked={summary} onChange={(e) => setSummary(e.target.checked)} />
                  <Text>Write a title and summary</Text>
                </Box>
                {(fields?.length ?? 0) > 0 && (
                  <Box gap="SP3" verticalAlign="middle">
                    <ToggleSwitch checked={showMeta} onChange={(e) => setShowMeta(e.target.checked)} />
                    <Text>Add metadata, such as when and where it was recorded</Text>
                  </Box>
                )}
                {showMeta && fields && <MetadataForm fields={fields} draft={meta} onChange={setMeta} errors={metaErrors} />}
                <ErrorBox error={error} onClose={() => setError('')} />
                <Actions>
                  <TextButton skin="dark" onClick={() => go('/transcriptions')}>
                    Cancel
                  </TextButton>
                  {primary}
                </Actions>
              </Stack>
            </Section>
          </Box>
        </Cell>
      </Layout>
    </Screen>
  );
}
