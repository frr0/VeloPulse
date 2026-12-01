import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isPlausibleJwt, resetJwksCache, verifySupabaseJwt } from '../jwt';

const URL_BASE = 'https://db.example';
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);

const b64url = (bytes: Uint8Array | string) =>
  Buffer.from(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function makeKey(kid: string) {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { kid, privateKey: pair.privateKey, jwk: { ...jwk, kid, alg: 'ES256', use: 'sig' } };
}

type Key = Awaited<ReturnType<typeof makeKey>>;

async function sign(key: Key, claims: Record<string, unknown>, header: Record<string, unknown> = {}) {
  const head = b64url(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: key.kid, ...header }));
  const body = b64url(JSON.stringify(claims));
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key.privateKey,
    new TextEncoder().encode(`${head}.${body}`)
  );
  return `${head}.${body}.${b64url(new Uint8Array(signature))}`;
}

const validClaims = (extra: Record<string, unknown> = {}) => ({
  sub: 'user-1',
  role: 'authenticated',
  aud: 'authenticated',
  iss: `${URL_BASE}/auth/v1`,
  exp: NOW / 1000 + 600,
  ...extra,
});

let published: Key[] = [];
let jwksCalls = 0;
let jwksDown = false;

beforeEach(() => {
  resetJwksCache();
  jwksCalls = 0;
  jwksDown = false;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url !== `${URL_BASE}/auth/v1/.well-known/jwks.json`) throw new Error(`unexpected fetch ${url}`);
    jwksCalls++;
    if (jwksDown) return new Response(null, { status: 503 });
    return Response.json({ keys: published.map((k) => k.jwk) });
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('verifySupabaseJwt', () => {
  it('accepts a valid token and returns its user id', async () => {
    const key = await makeKey('k1');
    published = [key];
    expect(await verifySupabaseJwt(await sign(key, validClaims()), URL_BASE, NOW)).toBe('user-1');
  });

  it('fetches the keys once for many requests', async () => {
    const key = await makeKey('k1');
    published = [key];
    const token = await sign(key, validClaims());
    await verifySupabaseJwt(token, URL_BASE, NOW);
    await verifySupabaseJwt(token, URL_BASE, NOW + 1000);
    expect(jwksCalls).toBe(1);
  });

  it('ignores a trailing slash in the configured URL', async () => {
    const key = await makeKey('k1');
    published = [key];
    expect(await verifySupabaseJwt(await sign(key, validClaims()), `${URL_BASE}/`, NOW)).toBe('user-1');
  });

  it('rejects an expired token', async () => {
    const key = await makeKey('k1');
    published = [key];
    const token = await sign(key, validClaims({ exp: NOW / 1000 - 1 }));
    expect(await verifySupabaseJwt(token, URL_BASE, NOW)).toBeNull();
  });

  it('rejects a token whose claims were changed after signing', async () => {
    const key = await makeKey('k1');
    published = [key];
    const [head, , signature] = (await sign(key, validClaims())).split('.');
    const forged = `${head}.${b64url(JSON.stringify(validClaims({ sub: 'user-2' })))}.${signature}`;
    expect(await verifySupabaseJwt(forged, URL_BASE, NOW)).toBeNull();
  });

  it('rejects a token signed by another key under a published key id', async () => {
    const key = await makeKey('k1');
    const attacker = await makeKey('k1');
    published = [key];
    expect(await verifySupabaseJwt(await sign(attacker, validClaims()), URL_BASE, NOW)).toBeNull();
  });

  it('rejects the anon role and other audiences', async () => {
    const key = await makeKey('k1');
    published = [key];
    expect(await verifySupabaseJwt(await sign(key, validClaims({ role: 'anon' })), URL_BASE, NOW)).toBeNull();
    expect(await verifySupabaseJwt(await sign(key, validClaims({ aud: 'other' })), URL_BASE, NOW)).toBeNull();
  });

  it('leaves to Supabase Auth what it cannot decide', async () => {
    const key = await makeKey('k1');
    published = [key];
    // Another algorithm, another issuer spelling.
    expect(await verifySupabaseJwt(await sign(key, validClaims(), { alg: 'HS256' }), URL_BASE, NOW)).toBeUndefined();
    const otherIssuer = await sign(key, validClaims({ iss: 'https://elsewhere/auth/v1' }));
    expect(await verifySupabaseJwt(otherIssuer, URL_BASE, NOW)).toBeUndefined();
  });

  it('refuses malformed, unsigned or expired tokens without fetching the keys', async () => {
    const key = await makeKey('k1');
    published = [key];
    const expiredHs = await sign(key, validClaims({ exp: NOW / 1000 - 1 }), { alg: 'HS256' });
    for (const token of ['jwt-alice', 'a.b', 'a.b.c.d', '!!.??.**', expiredHs]) {
      expect(await verifySupabaseJwt(token, URL_BASE, NOW)).toBeNull();
    }
    expect(jwksCalls).toBe(0);
  });

  it('fetches the keys again after a rotation, at most once a minute', async () => {
    const oldKey = await makeKey('old');
    const newKey = await makeKey('new');
    published = [oldKey];
    await verifySupabaseJwt(await sign(oldKey, validClaims()), URL_BASE, NOW);
    published = [oldKey, newKey];
    const token = await sign(newKey, validClaims());
    // Within the minute the unknown key is not looked up again.
    expect(await verifySupabaseJwt(token, URL_BASE, NOW + 10_000)).toBeUndefined();
    expect(await verifySupabaseJwt(token, URL_BASE, NOW + 61_000)).toBe('user-1');
    expect(jwksCalls).toBe(2);
  });

  it('leaves the decision to Supabase Auth when the keys cannot be fetched', async () => {
    const key = await makeKey('k1');
    published = [key];
    jwksDown = true;
    expect(await verifySupabaseJwt(await sign(key, validClaims()), URL_BASE, NOW)).toBeUndefined();
  });
});

describe('isPlausibleJwt', () => {
  const part = (value: unknown) => b64url(JSON.stringify(value));
  const token = (header: unknown, claims: unknown) => `${part(header)}.${part(claims)}.c2ln`;
  const live = { sub: 'user-1', exp: NOW / 1000 + 60 };

  it('accepts the shape of a live session token, whatever the algorithm', () => {
    expect(isPlausibleJwt(token({ alg: 'ES256' }, live), NOW)).toBe(true);
    expect(isPlausibleJwt(token({ alg: 'HS256' }, live), NOW)).toBe(true);
  });

  it('refuses what cannot be a valid session token', () => {
    expect(isPlausibleJwt('', NOW)).toBe(false);
    expect(isPlausibleJwt('not-a-jwt', NOW)).toBe(false);
    expect(isPlausibleJwt(`${token({ alg: 'ES256' }, live)}.extra`, NOW)).toBe(false);
    expect(isPlausibleJwt(token({ alg: 'none' }, live), NOW)).toBe(false);
    expect(isPlausibleJwt(token({}, live), NOW)).toBe(false);
    expect(isPlausibleJwt(token({ alg: 'ES256' }, { exp: live.exp }), NOW)).toBe(false);
    expect(isPlausibleJwt(token({ alg: 'ES256' }, { sub: 'user-1' }), NOW)).toBe(false);
    expect(isPlausibleJwt(token({ alg: 'ES256' }, { sub: 'user-1', exp: NOW / 1000 }), NOW)).toBe(false);
    expect(isPlausibleJwt(`${part({ alg: 'ES256' })}.${'a'.repeat(9000)}.c2ln`, NOW)).toBe(false);
  });
});
