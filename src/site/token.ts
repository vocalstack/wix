type TokenFn = () => string | Promise<string>;

let current: TokenFn | null = null;
const waiting: ((fn: TokenFn) => void)[] = [];

export function offerToken(fn: unknown): void {
  if (typeof fn !== 'function') return;
  current = fn as TokenFn;
  for (const w of waiting.splice(0)) w(current);
}

export async function siteToken(): Promise<string> {
  const fn = current ?? (await new Promise<TokenFn>((r) => waiting.push(r)));
  return String(await fn());
}
