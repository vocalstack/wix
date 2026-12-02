import { useEffect, useState } from 'react';
import { Box, Button, Card, Dropdown, FormField, Input, RadioGroup, Text, TextButton } from '@wix/design-system';
import { canCaptureTab, canRecord, requestStream } from '../lib/capture';
import { errorMessage, languageOptions, seg, SPEAKER_OPTIONS, useLanguages, vs, type SiteSettings } from '../lib/client';
import { bareUrl, type Tx } from '../lib/format';
import { useNav } from '../nav';
import { CopyField, ErrorBox, Muted, Note, Spinner, Stack } from '../ui';
import { type Broadcast } from './Broadcasts';
import { LiveRecorder, PulledStream } from './LiveRecorder';

type Source = 'mic' | 'tab' | 'stream' | 'rtmp';
type Session = { transcriptionId: string; name: string; streamUrl: string; stream: MediaStream | null; pulled: boolean };

const defaultName = () => `Live, ${new Date().toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`;

export default function Live({ broadcastId, defaults }: { broadcastId: string; defaults: SiteSettings }) {
  const { go } = useNav();
  const languages = useLanguages();
  const [b, setB] = useState<Broadcast | null>(null);
  const [source, setSource] = useState<Source>(canRecord() ? 'mic' : 'stream');
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [language, setLanguage] = useState('');
  const [speakers, setSpeakers] = useState<string>(defaults.speakers);
  const [rtmp, setRtmp] = useState<{ serverUrl: string; streamKey?: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [session, setSession] = useState<Session | null>(null);
  const [listeners, setListeners] = useState<number | null>(null);

  useEffect(() => {
    vs<Broadcast>(`broadcasts/${seg(broadcastId)}`).then(
      (x) => {
        setB(x);
        setLanguage(x.settings?.spokenLanguage ?? '');
        setSpeakers(x.settings?.speakerLabels ?? defaults.speakers);
      },
      (e) => setError(errorMessage(e)),
    );
  }, [broadcastId]);

  useEffect(() => {
    if (source === 'rtmp' && !rtmp) vs('rtmp').then(setRtmp, (e) => setError(errorMessage(e)));
  }, [source, rtmp]);

  useEffect(() => {
    if (!session) return;
    const look = () => vs<Broadcast>(`broadcasts/${seg(broadcastId)}`).then((x) => setListeners(x.listenersNow ?? null), () => undefined);
    void look();
    const t = setInterval(look, 15000);
    return () => clearInterval(t);
  }, [session, broadcastId]);

  const done = (id: string) => go(`/transcriptions/${id}`, true);

  const start = async () => {
    setBusy(true);
    setError('');
    const browser = source === 'mic' || source === 'tab';
    let stream: MediaStream | null = null;
    if (browser) {
      try {
        stream = await requestStream(source === 'tab' ? 'tab' : 'mic');
      } catch (e) {
        setError((e as Error)?.name === 'NoTabAudio' ? 'That share had no sound. Share a browser tab and tick “Share tab audio”.' : 'The browser did not allow the microphone here. Allow it for this page and try again, or use a stream.');
        setBusy(false);
        return;
      }
    }
    try {
      const settings = { speakerLabels: speakers, ...(language ? { spokenLanguage: language } : {}) };
      const audio = browser ? { kind: 'mic' } : { kind: 'stream', url: source === 'rtmp' ? rtmp?.serverUrl : /^[a-z]+:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}` };
      const t = await vs<Tx>('transcriptions/live', {
        method: 'POST',
        idempotent: true,
        body: { name: (name.trim() || defaultName()).slice(0, 120), source: audio, settings, broadcasts: [broadcastId] },
      });
      const grant = await vs<{ streamUrl?: string }>(`transcriptions/${seg(t.id)}/start`, { method: 'POST', idempotent: true, body: { takeover: true } });
      setSession({ transcriptionId: t.id, name: t.name, streamUrl: grant.streamUrl ?? '', stream, pulled: !browser });
    } catch (e) {
      stream?.getTracks().forEach((x) => x.stop());
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <Box>
      <TextButton onClick={() => go(`/broadcasts/${broadcastId}`)}>← {b?.name ?? 'Broadcast'}</TextButton>
    </Box>
  );

  if (!b) return error ? <Stack>{back}<ErrorBox error={error} /></Stack> : <Spinner />;

  if (session)
    return (
      <Stack>
        <Card>
          <Card.Header title={session.name} subtitle={`On the broadcast “${b.name}”`} />
          <Card.Divider />
          <Card.Content>
            <Stack gap="SP3">
              <CopyField label="Listeners follow it here" value={b.shareUrl} />
              {listeners !== null && <Muted>{listeners} listening now</Muted>}
              {session.pulled || !session.stream ? (
                <PulledStream transcriptionId={session.transcriptionId} onFinished={() => done(session.transcriptionId)} />
              ) : (
                <LiveRecorder stream={session.stream} transcriptionId={session.transcriptionId} streamUrl={session.streamUrl} onFinished={() => done(session.transcriptionId)} pausable />
              )}
            </Stack>
          </Card.Content>
        </Card>
      </Stack>
    );

  const sources: { value: Source; label: string }[] = [
    ...(canRecord() ? [{ value: 'mic' as const, label: 'The microphone of this computer' }] : []),
    ...(canRecord() && canCaptureTab() ? [{ value: 'tab' as const, label: 'The sound of a browser tab (Chrome and Edge)' }] : []),
    { value: 'stream', label: 'A stream VocalStack listens to (YouTube live, radio, HLS)' },
    { value: 'rtmp', label: 'Streaming software (OBS and others, over RTMP)' },
  ];
  const live = b.currentTranscription && ['live', 'paused'].includes(b.currentTranscription.state);
  const invalid = (source === 'stream' && !url.trim()) || (source === 'rtmp' && !rtmp?.serverUrl);

  return (
    <Stack>
      {back}
      <Card>
        <Card.Header title={`Go live on “${b.name}”`} subtitle={`Listeners follow it at ${bareUrl(b.shareUrl)}, and in the VocalStack Player on your site.`} />
        <Card.Divider />
        <Card.Content>
          <Box direction="vertical" gap="SP4" maxWidth="640px">
            {live && <Note appearance="warning">This broadcast is live from another recording right now. Starting here takes it over.</Note>}
            <FormField label="Record from">
              <RadioGroup value={source} onChange={(v) => setSource(v as Source)}>
                {sources.map((s) => (
                  <RadioGroup.Radio key={s.value} value={s.value}>
                    {s.label}
                  </RadioGroup.Radio>
                ))}
              </RadioGroup>
            </FormField>
            {(source === 'mic' || source === 'tab') && <Muted>Your browser asks to use the microphone. If the Wix dashboard does not allow it here, use a stream or streaming software instead.</Muted>}
            {source === 'stream' && (
              <FormField label="Stream address" statusMessage="A YouTube live, an Icecast or Shoutcast radio stream, or an HLS (.m3u8) address.">
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/live/…" />
              </FormField>
            )}
            {source === 'rtmp' &&
              (rtmp ? (
                <Stack gap="SP2">
                  <Muted>In your streaming software, stream to this server with this key, then press Start.</Muted>
                  <CopyField label="Server" value={rtmp.serverUrl} />
                  {rtmp.streamKey && <CopyField label="Stream key" value={rtmp.streamKey} />}
                </Stack>
              ) : (
                <Spinner />
              ))}
            <FormField label="Name">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={defaultName()} maxLength={120} />
            </FormField>
            <Box gap="SP4">
              <Box width="280px">
                <FormField label="Spoken language">
                  <Dropdown options={languageOptions(languages)} selectedId={language} onSelect={(o) => setLanguage(String(o.id))} />
                </FormField>
              </Box>
              <Box width="200px">
                <FormField label="Speaker labels">
                  <Dropdown options={SPEAKER_OPTIONS} selectedId={speakers} onSelect={(o) => setSpeakers(String(o.id))} />
                </FormField>
              </Box>
            </Box>
            <ErrorBox error={error} onClose={() => setError('')} />
            <Text size="small">Live audio is billed by the minute to your VocalStack workspace while it records.</Text>
            <Box>
              <Button onClick={start} disabled={invalid || busy}>
                {busy ? 'Starting…' : source === 'mic' || source === 'tab' ? 'Start recording' : 'Start'}
              </Button>
            </Box>
          </Box>
        </Card.Content>
      </Card>
    </Stack>
  );
}
