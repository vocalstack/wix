import { useCallback, useEffect, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { Badge, Box, Button, Card, Cell, Dropdown, FormField, InputArea, Layout, Table, Text, TextButton } from '@wix/design-system';
import { confirm, errorMessage, toast, vs } from '../lib/client';
import { when } from '../lib/format';
import { closeTicket, createTicket, getTicket, listTickets, MESSAGE_MAX, reply, statusLabel, SupportUnavailable, type Message, type Ticket } from '../lib/support';
import { useNav } from '../nav';
import { ErrorBox, Muted, Note, Screen, Section, Spinner, Stack } from '../ui';

const EMAIL_NOTE = 'Replies come by email to the VocalStack account’s address until in-app replies are available.';
const POLL_MS = 30000;

type TxPick = { id: string; name: string };

function StatusBadge({ t }: { t: Ticket }) {
  const s = statusLabel(t);
  return (
    <Badge size="small" skin={s.skin} uppercase={false}>
      {s.label}
    </Badge>
  );
}

function NewRequest({ about, onSent, available }: { about: string; onSent: (id: string, number: number) => void; available: boolean }) {
  const [text, setText] = useState('');
  const [tx, setTx] = useState(about);
  const [recent, setRecent] = useState<TxPick[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<number | null>(null);

  useEffect(() => {
    let live = true;
    vs<{ transcriptions: { id: string; name: string; title?: string | null }[] }>('transcriptions', { query: { limit: 50 } })
      .then((r) => {
        const list = (r?.transcriptions ?? []).map((t) => ({ id: t.id, name: t.title?.trim() || t.name || 'Untitled' }));
        if (about && !list.some((t) => t.id === about))
          vs<{ id: string; name: string; title?: string | null }>(`transcriptions/${encodeURIComponent(about)}`)
            .then((t) => live && setRecent([{ id: t.id, name: t.title?.trim() || t.name || 'Untitled' }, ...list]))
            .catch(() => live && setRecent(list));
        else if (live) setRecent(list);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [about]);

  const send = async () => {
    setBusy(true);
    setError('');
    setSent(null);
    try {
      const picked = recent.find((t) => t.id === tx) ?? (tx ? { id: tx, name: 'Transcription' } : null);
      const r = await createTicket(text, picked);
      setText('');
      setSent(r.number);
      toast(r.number ? `Request #${r.number} sent.` : 'Your request was sent.');
      onSent(r.id, r.number);
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === 'rate_limited' ? 'You have sent several requests in the last hour. Add to an open request, or try again later.' : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const left = MESSAGE_MAX - 200 - text.length;
  return (
    <Section title="New request" subtitle="Ask a question or tell us what went wrong. VocalStack support reads every request.">
      <Stack gap="SP4">
        <FormField label="Message" required statusMessage={left < 300 ? `${Math.max(0, left)} characters left` : undefined}>
          <InputArea rows={7} value={text} maxLength={MESSAGE_MAX - 200} onChange={(e) => setText(e.target.value)} placeholder="What happened, and what you expected" />
        </FormField>
        <FormField label="Which transcription is it about? (optional)">
          <Dropdown
            options={[{ id: '', value: 'None in particular' }, ...recent.map((t) => ({ id: t.id, value: t.name }))]}
            selectedId={tx}
            onSelect={(o) => setTx(String(o.id))}
            popoverProps={{ appendTo: 'window' }}
          />
        </FormField>
        <ErrorBox error={error} onClose={() => setError('')} />
        {sent !== null && !available && (
          <Note appearance="success" title={sent ? `Request #${sent} sent` : 'Request sent'}>
            {EMAIL_NOTE}
          </Note>
        )}
        <Box align="right">
          <Button onClick={send} disabled={busy || !text.trim()}>
            {busy ? 'Sending…' : 'Send request'}
          </Button>
        </Box>
        <Muted>{available ? 'Answers appear here, beside your requests.' : EMAIL_NOTE} Your browser and the app’s version are sent with it to help us answer.</Muted>
      </Stack>
    </Section>
  );
}

export default function Support({ onSeen }: { onSeen?: () => void }) {
  const { go, search } = useNav();
  const about = new URLSearchParams(search).get('transcription') ?? '';
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [available, setAvailable] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setTickets(await listTickets());
      setAvailable(true);
      setError('');
    } catch (e) {
      if (e instanceof SupportUnavailable) setAvailable(false);
      else setError(errorMessage(e));
      setTickets((x) => x ?? []);
    }
    onSeen?.();
  }, [onSeen]);

  useEffect(() => {
    void load();
  }, [load]);

  const columns = [
    {
      title: 'Request',
      render: (t: Ticket) => (
        <Box direction="vertical" gap="SP1" minWidth={0}>
          <Box gap="SP2" verticalAlign="middle" minWidth={0}>
            <Text weight={t.unread ? 'bold' : 'normal'} ellipsis>
              #{t.number} {t.subject || 'Request'}
            </Text>
            {t.unread && (
              <Badge size="tiny" skin="urgent" uppercase={false}>
                New reply
              </Badge>
            )}
          </Box>
          {t.preview && (
            <Text size="small" secondary ellipsis>
              {t.lastFrom === 'support' ? 'Support: ' : 'You: '}
              {t.preview}
            </Text>
          )}
        </Box>
      ),
    },
    { title: 'Status', width: '110px', render: (t: Ticket) => <StatusBadge t={t} /> },
    { title: 'Last activity', width: '150px', render: (t: Ticket) => <Muted>{when(t.lastActivityAt)}</Muted> },
  ];

  return (
    <Screen>
      <ErrorBox error={error} onClose={() => setError('')} />
      <Layout>
        <Cell span={7}>
          {available ? (
            <Card hideOverflow>
              <Card.Header title="Your requests" subtitle="Requests this VocalStack account has sent to support." />
              <Card.Divider />
              {tickets === null ? (
                <Spinner />
              ) : tickets.length === 0 ? (
                <Card.Content>
                  <Muted>No requests yet. Write one here and the answer appears in this list.</Muted>
                </Card.Content>
              ) : (
                <Table data={tickets} columns={columns} onRowClick={(t: Ticket) => go(`/support/${t.id}`)} rowVerticalPadding="medium">
                  <Table.Content />
                </Table>
              )}
            </Card>
          ) : (
            <Section title="Your requests">
              <Note>{EMAIL_NOTE}</Note>
            </Section>
          )}
        </Cell>
        <Cell span={5}>
          <NewRequest
            about={about}
            available={available}
            onSent={(id) => {
              if (available && id) go(`/support/${id}`);
              else void load();
            }}
          />
        </Cell>
      </Layout>
    </Screen>
  );
}

function Bubble({ m }: { m: Message }) {
  const mine = m.from === 'customer';
  return (
    <Box direction="vertical" align={mine ? 'right' : 'left'}>
      <Box direction="vertical" gap="SP1" padding="SP3 SP4" borderRadius="8px" backgroundColor={mine ? 'B50' : 'D80'} maxWidth="85%" style={{ boxSizing: 'border-box' }}>
        <Box gap="SP2" verticalAlign="middle">
          <Text size="small" weight="bold">
            {mine ? m.name || 'You' : m.name ? `${m.name}, VocalStack support` : 'VocalStack support'}
          </Text>
          <Text size="tiny" secondary>
            {when(m.createdAt)}
          </Text>
        </Box>
        <Text size="small" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
          {m.text}
        </Text>
      </Box>
    </Box>
  );
}

export function SupportTicket({ id, onSeen }: { id: string; onSeen?: () => void }) {
  const [data, setData] = useState<{ ticket: Ticket; messages: Message[] } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await getTicket(id));
      setError('');
      onSeen?.();
    } catch (e) {
      if (e instanceof SupportUnavailable) setUnavailable(true);
      else setError((e as { status?: number }).status === 404 ? 'This request is not in the VocalStack account this site is connected to.' : errorMessage(e));
    }
  }, [id, onSeen]);

  useEffect(() => {
    setData(null);
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (data) dashboard.setPageTitle(`Request #${data.ticket.number}`);
    return () => dashboard.setPageTitle(null);
  }, [data?.ticket.number]);

  const send = async () => {
    setBusy('reply');
    setNotice('');
    try {
      await reply(id, text.trim());
      setText('');
      await load();
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const close = async () => {
    const ok = await confirm('Close this request?', 'Close it when your question is answered. Writing to it again opens it again.', 'Close request', false);
    if (!ok) return;
    setBusy('close');
    setNotice('');
    try {
      await closeTicket(id);
      toast('Request closed.');
      await load();
    } catch (e) {
      setNotice(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const t = data?.ticket;
  const title = t ? `Request #${t.number}` : 'Request';
  const crumbs = [{ label: 'Support', to: '/support' }, { label: title }];

  if (unavailable || error)
    return (
      <Screen title={title} crumbs={crumbs} back="/support">
        {unavailable ? <Note>{EMAIL_NOTE}</Note> : <ErrorBox error={error} />}
      </Screen>
    );
  if (!data || !t)
    return (
      <Screen title={title} crumbs={crumbs} back="/support">
        <Spinner />
      </Screen>
    );

  const closed = t.status === 'closed';
  return (
    <Screen
      title={title}
      subtitle={
        <Box gap="SP2" verticalAlign="middle">
          <StatusBadge t={t} />
          <span>{t.subject}</span>
        </Box>
      }
      crumbs={crumbs}
      back="/support"
      actions={
        !closed ? (
          <Button priority="secondary" onClick={close} disabled={Boolean(busy)}>
            {busy === 'close' ? 'Closing…' : 'Close request'}
          </Button>
        ) : undefined
      }
    >
      <ErrorBox error={notice} onClose={() => setNotice('')} />
      <Layout>
        <Cell span={8}>
          <Section title="Conversation" subtitle={`Opened ${when(t.createdAt)}`}>
            <Stack gap="SP3">
              {data.messages.length === 0 ? <Muted>No messages yet.</Muted> : data.messages.map((m) => <Bubble key={m.id} m={m} />)}
              <Card.Divider />
              <FormField label={closed ? 'Write again' : 'Reply'} statusMessage={closed ? 'This request is closed. Writing to it opens it again.' : undefined}>
                <InputArea rows={4} value={text} maxLength={MESSAGE_MAX} onChange={(e) => setText(e.target.value)} />
              </FormField>
              <Box align="right" gap="SP2">
                <Button onClick={send} disabled={Boolean(busy) || !text.trim()}>
                  {busy === 'reply' ? 'Sending…' : 'Send'}
                </Button>
              </Box>
            </Stack>
          </Section>
        </Cell>
        <Cell span={4}>
          <Section title="About this request">
            <Stack gap="SP2">
              <Muted>Status: {statusLabel(t).label}</Muted>
              <Muted>Last activity: {when(t.lastActivityAt)}</Muted>
              <TextButton size="small" onClick={() => void load()}>
                Check for replies
              </TextButton>
            </Stack>
          </Section>
        </Cell>
      </Layout>
    </Screen>
  );
}
