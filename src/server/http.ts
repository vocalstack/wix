import { auth } from '@wix/essentials';

export type Caller = { instanceId: string; kind: 'owner' | 'member' | 'visitor' | 'app'; subjectId: string };

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = 'error') {
    super(message);
  }
}

export async function caller(): Promise<Caller> {
  const t = (await auth.getTokenInfo()) as { subjectType?: string; subjectId?: string; instanceId?: string };
  if (!t?.instanceId) throw new HttpError(401, 'This request is not from a site with VocalStack installed.', 'no_instance');
  const kind = t.subjectType === 'USER' ? 'owner' : t.subjectType === 'MEMBER' ? 'member' : t.subjectType === 'APP' ? 'app' : 'visitor';
  return { instanceId: t.instanceId, kind, subjectId: t.subjectId ?? '' };
}

export async function owner(): Promise<Caller> {
  const c = await caller();
  if (c.kind !== 'owner') throw new HttpError(403, 'Only the site’s owners and collaborators can do this, from the Wix dashboard.', 'forbidden');
  return c;
}

export async function body<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    return (await request.json()) as T;
  } catch {
    throw new HttpError(400, 'The request body is not JSON.', 'bad_json');
  }
}

export function handle<A extends unknown[]>(fn: (...a: A) => Promise<unknown>) {
  return async (...a: A): Promise<Response> => {
    try {
      const out = await fn(...a);
      if (out instanceof Response) return out;
      if (out === undefined) return new Response(null, { status: 204 });
      return Response.json(out, { headers: { 'Cache-Control': 'no-store' } });
    } catch (e) {
      if (e instanceof HttpError) return Response.json({ error: e.message, code: e.code }, { status: e.status });
      console.error(e);
      return Response.json({ error: 'Something went wrong on the server. Try again.', code: 'internal' }, { status: 500 });
    }
  };
}

export function str(v: unknown, max = 500): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
