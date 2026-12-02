import { seg, vs, VsError } from './client';

export const APP_VERSION = '0.1';
export const MESSAGE_MAX = 4000;

export type TicketStatus = 'open' | 'waiting' | 'closed';

export type Ticket = {
  id: string;
  number: number;
  subject: string;
  status: TicketStatus;
  createdAt: string;
  lastActivityAt: string;
  unread: boolean;
  messageCount: number;
  preview: string;
  lastFrom: 'customer' | 'support' | null;
};

export type Message = { id: string; from: 'customer' | 'support'; name: string; text: string; createdAt: string };

export type Created = { id: string; number: number; createdAt: string };

export class SupportUnavailable extends Error {
  constructor() {
    super('In-app replies are not available yet.');
  }
}

function from(v: unknown): 'customer' | 'support' {
  const s = String(v ?? '').toLowerCase();
  return s === 'customer' || s === 'user' || s === 'you' ? 'customer' : 'support';
}

function status(v: unknown): TicketStatus {
  const s = String(v ?? '').toLowerCase();
  return s === 'closed' ? 'closed' : s === 'waiting' || s === 'answered' || s === 'pending' ? 'waiting' : 'open';
}

function ticketOf(r: any): Ticket {
  const last = r?.lastMessage ?? null;
  return {
    id: String(r?.id ?? ''),
    number: Number(r?.number ?? 0),
    subject: String(r?.subject ?? ''),
    status: status(r?.status),
    createdAt: String(r?.createdAt ?? ''),
    lastActivityAt: String(last?.at ?? r?.lastMessageAt ?? r?.lastActivityAt ?? r?.updatedAt ?? r?.createdAt ?? ''),
    unread: Boolean(r?.unread),
    messageCount: Number(r?.messageCount ?? 0),
    preview: String(last?.preview ?? last?.text ?? r?.preview ?? ''),
    lastFrom: last ? from(last.author ?? last.who ?? last.from) : null,
  };
}

function messageOf(m: any, i: number): Message {
  return {
    id: String(m?.id ?? i),
    from: from(m?.who ?? m?.author ?? m?.from),
    name: String(m?.name ?? m?.authorName ?? ''),
    text: String(m?.text ?? m?.message ?? m?.body ?? ''),
    createdAt: String(m?.createdAt ?? m?.at ?? ''),
  };
}

function missing(e: unknown): boolean {
  return e instanceof VsError && (e.status === 405 || e.status === 501 || (e.status === 404 && !/request|ticket/i.test(e.message)));
}

export async function listTickets(): Promise<Ticket[]> {
  try {
    const r = await vs<any>('support/tickets');
    const list: unknown[] = Array.isArray(r) ? r : Array.isArray(r?.tickets) ? r.tickets : Array.isArray(r?.data) ? r.data : [];
    return list.map(ticketOf).sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));
  } catch (e) {
    if (e instanceof VsError && [404, 405, 501].includes(e.status)) throw new SupportUnavailable();
    throw e;
  }
}

export async function getTicket(id: string): Promise<{ ticket: Ticket; messages: Message[] }> {
  try {
    const r = await vs<any>(`support/tickets/${seg(id)}`);
    const t = r?.ticket ?? r;
    const list: unknown[] = Array.isArray(r?.messages) ? r.messages : Array.isArray(t?.messages) ? t.messages : [];
    return { ticket: ticketOf(t), messages: list.map(messageOf) };
  } catch (e) {
    if (missing(e)) throw new SupportUnavailable();
    throw e;
  }
}

export async function reply(id: string, message: string): Promise<void> {
  await vs(`support/tickets/${seg(id)}/messages`, { method: 'POST', body: { message } });
}

export async function closeTicket(id: string): Promise<void> {
  await vs(`support/tickets/${seg(id)}/close`, { method: 'POST' });
}

export function browserName(ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''): string {
  const pick = (re: RegExp) => ua.match(re)?.[1]?.split('.')[0] ?? '';
  const name = /Edg\//.test(ua) ? `Edge ${pick(/Edg\/([\d.]+)/)}` : /OPR\//.test(ua) ? `Opera ${pick(/OPR\/([\d.]+)/)}` : /Firefox\//.test(ua) ? `Firefox ${pick(/Firefox\/([\d.]+)/)}` : /Chrome\//.test(ua) ? `Chrome ${pick(/Chrome\/([\d.]+)/)}` : /Safari\//.test(ua) ? `Safari ${pick(/Version\/([\d.]+)/)}` : 'Browser';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  return `${name.trim()}${os ? ` on ${os}` : ''}`.slice(0, 64);
}

export function composeMessage(text: string, about: { id: string; name: string } | null): string {
  const line = about ? `\n\nAbout the transcription “${about.name.slice(0, 80)}” (${about.id})` : '';
  return `${text.trim().slice(0, MESSAGE_MAX - line.length)}${line}`;
}

export async function createTicket(text: string, about: { id: string; name: string } | null): Promise<Created> {
  const lang = typeof navigator !== 'undefined' ? (navigator.language || '').slice(0, 64) : '';
  const r = await vs<any>('support/tickets', {
    method: 'POST',
    idempotent: true,
    body: { message: composeMessage(text, about), source: 'wix', version: APP_VERSION, browser: browserName(), ...(lang ? { lang } : {}) },
  });
  return { id: String(r?.id ?? ''), number: Number(r?.number ?? 0), createdAt: String(r?.createdAt ?? '') };
}

export function statusLabel(t: Ticket): { label: string; skin: 'success' | 'neutral' | 'standard' | 'warning' } {
  if (t.status === 'closed') return { label: 'Closed', skin: 'neutral' };
  if (t.status === 'waiting' || t.lastFrom === 'support') return { label: 'Answered', skin: 'success' };
  return { label: 'Open', skin: 'standard' };
}
