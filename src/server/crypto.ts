const enc = new TextEncoder();
const dec = new TextDecoder();

function b64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function unb64(s: string): Uint8Array<ArrayBuffer> {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomToken(bytes = 32): string {
  return b64(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function s256(verifier: string): Promise<string> {
  return b64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
}

export type Purpose = 'key' | 'ticket';

async function derive(instanceId: string, info: string): Promise<CryptoKey> {
  const secret = process.env.VS_APP_SECRET;
  if (!secret || secret.length < 32) throw new Error('VS_APP_SECRET is not set (at least 32 characters)');
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('vocalstack-wix-key-v1'), info: enc.encode(info) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function seal(instanceId: string, plain: string, purpose: Purpose): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(instanceId, `${purpose}|${instanceId}`);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(`${purpose}|${instanceId}`) }, key, enc.encode(plain)));
  return `v2.${b64(iv)}.${b64(ct)}`;
}

export async function open(instanceId: string, sealed: string, purpose: Purpose): Promise<string> {
  const [v, iv, ct] = sealed.split('.');
  if (!iv || !ct) throw new Error('unreadable');
  if (v === 'v2') {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(`${purpose}|${instanceId}`) }, await derive(instanceId, `${purpose}|${instanceId}`), unb64(ct));
    return dec.decode(pt);
  }
  if (v === 'v1' && purpose === 'key') {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv), additionalData: enc.encode(instanceId) }, await derive(instanceId, instanceId), unb64(ct));
    return dec.decode(pt);
  }
  throw new Error('unreadable');
}
