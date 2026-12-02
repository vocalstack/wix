import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, Card, Dropdown, FormField, InputArea, Text, TextButton } from '@wix/design-system';
import { errorMessage, languageOptions, seg, toast, useLanguages, vs } from '../../lib/client';
import { clock, when } from '../../lib/format';
import { ErrorBox, Muted, Spinner, Stack } from '../../ui';
import { Player, useMedia, type Segment } from './Transcript';

type Correction = { id: string; from: string; to: string; kind: string; appliedAt: string; revertedAt?: string | null; voiced?: boolean | null; actor?: { displayName?: string | null } };

export default function Corrections({ transcriptionId, playable, video, resync }: { transcriptionId: string; playable: boolean; video?: boolean; resync: boolean }) {
  const languages = useLanguages();
  const media = useRef<HTMLMediaElement>(null);
  const { links } = useMedia(transcriptionId, playable);
  const [segments, setSegments] = useState<Segment[] | null>(null);
  const [history, setHistory] = useState<Correction[]>([]);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [lang, setLang] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const base = `transcriptions/${seg(transcriptionId)}`;
  const sync = resync ? transcriptionId : undefined;

  const load = useCallback(async () => {
    const [t, c] = await Promise.all([vs<{ segments: Segment[] }>(`${base}/transcript`), vs<{ corrections: Correction[] }>(`${base}/corrections`, { query: { limit: 50 } })]);
    setSegments(t.segments ?? []);
    setHistory(c.corrections ?? []);
  }, [base]);

  useEffect(() => {
    load().catch((e) => setError(errorMessage(e)));
  }, [load]);

  const run = async (what: string, work: () => Promise<unknown>, done: string) => {
    setBusy(what);
    setError('');
    try {
      await work();
      await load();
      toast(done);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const changed = Object.entries(drafts).filter(([seq, text]) => text !== (segments ?? []).find((s) => String(s.seq) === seq)?.text);

  const save = () =>
    run(
      'save',
      async () => {
        await vs(`${base}/corrections`, { method: 'POST', body: { lines: changed.map(([seq, to]) => ({ seq: Number(seq), to: to.trim() })) }, resync: sync });
        setDrafts({});
      },
      changed.length === 1 ? 'Correction saved.' : 'Corrections saved.'
    );

  const reread = (seq: number) => run(`reread:${seq}`, () => vs(`${base}/retranscribe`, { method: 'POST', body: { seqs: [seq], lang }, resync: sync }), 'The line was heard again.');
  const undo = (id: string) => run(`undo:${id}`, () => vs(`corrections/${seg(id)}/revert`, { method: 'POST', resync: sync }), 'The correction was undone.');

  const seek = (t: number) => {
    if (!media.current) return;
    media.current.currentTime = t;
    void media.current.play?.().catch(() => undefined);
  };

  if (!segments) return error ? <ErrorBox error={error} /> : <Spinner />;
  const standing = history.filter((c) => !c.revertedAt && c.kind !== 'speaker');

  return (
    <Stack gap="SP4">
      <Muted>Retype a line and save. Spoken translations only say what was said: a line rewritten with words the audio does not have is shown and exported as corrected, but spoken as heard.</Muted>
      <Box gap="SP3" verticalAlign="bottom">
        <Box width="50%">
          <FormField label="Heard in the wrong language? Hear a line again in">
            <Dropdown options={[{ id: '', value: 'Choose a language' }, ...languageOptions(languages, { auto: false })]} selectedId={lang} onSelect={(o) => setLang(String(o.id))} />
          </FormField>
        </Box>
        <Box marginLeft="auto">
          <Button onClick={save} disabled={Boolean(busy) || !changed.length}>
            {busy === 'save' ? 'Saving…' : changed.length ? `Save ${changed.length} correction${changed.length === 1 ? '' : 's'}` : 'Save corrections'}
          </Button>
        </Box>
      </Box>
      <ErrorBox error={error} onClose={() => setError('')} />
      {links && <Player ref={media} src={video ? links.video : links.audio} video={video} />}
      <Box direction="vertical" gap="SP2" maxHeight="520px" overflowY="auto">
        {segments.map((s) => {
          const draft = drafts[s.seq];
          return (
            <Box key={s.seq} gap="SP2" verticalAlign="top">
              <Box width="56px" paddingTop="SP1">
                <TextButton size="tiny" skin="dark" onClick={() => seek(s.start)} disabled={!links}>
                  {clock(s.start)}
                </TextButton>
              </Box>
              <Box flexGrow={1}>
                <InputArea
                  size="small"
                  rows={1}
                  autoGrow
                  ariaLabel={`Line at ${clock(s.start)}`}
                  value={draft ?? s.text}
                  disabled={!s.settled || Boolean(busy)}
                  status={draft !== undefined && draft !== s.text ? 'warning' : undefined}
                  onChange={(e) => setDrafts((d) => ({ ...d, [s.seq]: e.target.value }))}
                />
              </Box>
              {lang && s.settled && (
                <Button size="tiny" priority="secondary" onClick={() => reread(s.seq)} disabled={Boolean(busy)}>
                  {busy === `reread:${s.seq}` ? 'Listening…' : 'Hear again'}
                </Button>
              )}
            </Box>
          );
        })}
      </Box>
      <Card.Divider />
      <Text weight="bold">Corrections made</Text>
      {standing.length === 0 ? (
        <Muted>None yet.</Muted>
      ) : (
        <Stack gap="SP2">
          {standing.map((c) => (
            <Box key={c.id} gap="SP3" verticalAlign="middle">
              <Box direction="vertical" flexGrow={1}>
                <Text size="small">
                  <s>{c.from}</s> → {c.to || '(removed)'}
                </Text>
                <Muted>{[c.actor?.displayName, when(c.appliedAt), c.voiced === false ? 'spoken as heard' : null].filter(Boolean).join(' · ')}</Muted>
              </Box>
              <TextButton size="small" onClick={() => undo(c.id)} disabled={Boolean(busy)}>
                Undo
              </TextButton>
            </Box>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
