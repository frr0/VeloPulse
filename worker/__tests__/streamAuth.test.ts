import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../index';
import type { ConfiguredEnv, R2Bucket } from '../env';
import { resetJwksCache } from '../jwt';

const URL_BASE = 'https://db.example';

const b64url = (bytes: Uint8Array | string) =>
  Buffer.from(typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

async function signedToken(sub: string) {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
  const head = b64url(JSON.stringify({ alg: 'ES256', typ: 'JWT', kid: 'k1' }));
  const body = b64url(
    JSON.stringify({
      sub,
      role: 'authenticated',
      aud: 'authenticated',
      iss: `${URL_BASE}/auth/v1`,
      exp: Math.floor(Date.now() / 1000) + 600,
    })
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    pair.privateKey,
    new TextEncoder().encode(`${head}.${body}`)
  );
  return { token: `${head}.${body}.${b64url(new Uint8Array(signature))}`, jwk };
}

const objects = new Map<string, ArrayBuffer>();
const bucket: R2Bucket = {
  async put(key, value) {
    objects.set(key, value);
  },
  async get(key) {
    const value = objects.get(key);
    return value ? { body: new Response(value).body!, httpMetadata: {} } : null;
  },
  async delete() {},
  async list() {
    return { objects: [], truncated: false };
  },
};

const env: ConfiguredEnv = {
  ASSETS: { fetch: async () => new Response('asset') },
  STREAMS: bucket,
  STRAVA_CLIENT_ID: '1',
  STRAVA_CLIENT_SECRET: 'cs',
  STRAVA_STATE_SECRET: 'state-secret',
  STRAVA_TOKEN_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(7))),
  SUPABASE_URL: URL_BASE,
  SUPABASE_SERVICE_ROLE_KEY: 'srk',
};

let calls: string[] = [];

async function setup() {
  const { token, jwk } = await signedToken('alice');
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(`${init?.method || 'GET'} ${url.pathname}`);
    if (url.pathname === '/auth/v1/.well-known/jwks.json') return Response.json({ keys: [jwk] });
    if (url.pathname === '/auth/v1/user') return Response.json({ id: 'alice' });
    if (url.pathname === '/rest/v1/activities') return Response.json([{ id: 'row' }]);
    throw new Error(`unexpected fetch ${url}`);
  });
  const call = (method: string, path: string, body?: BodyInit) =>
    worker.fetch(
      new Request(`https://app.example${path}`, { method, headers: { Authorization: `Bearer ${token}` }, body }),
      env,
      { waitUntil: () => undefined }
    );
  return { call };
}

beforeEach(() => {
  resetJwksCache();
  objects.clear();
  calls = [];
});

afterEach(() => vi.unstubAllGlobals());

describe('stream session checks', () => {
  it('reads a stream without asking Supabase Auth', async () => {
    const { call } = await setup();
    objects.set('streams/alice/intervals/i1.json', new TextEncoder().encode('[]').buffer as ArrayBuffer);
    const res = await call('GET', '/api/streams/intervals/i1');
    expect(res.status).toBe(200);
    expect(calls).not.toContain('GET /auth/v1/user');
  });

  it('refuses a malformed or expired token without asking Supabase Auth', async () => {
    await setup();
    for (const token of ['garbage', 'a.b.c', 'Bearer-less']) {
      const res = await worker.fetch(
        new Request('https://app.example/api/streams/intervals/i1', {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
          body: '[]',
        }),
        env,
        { waitUntil: () => undefined }
      );
      expect(res.status).toBe(401);
    }
    expect(calls).not.toContain('GET /auth/v1/user');
  });

  it('still asks Supabase Auth before a write or a deletion', async () => {
    const { call } = await setup();
    expect((await call('PUT', '/api/streams/intervals/i1', '[]')).status).toBe(200);
    expect((await call('DELETE', '/api/streams?provider=intervals')).status).toBe(200);
    expect(calls.filter((c) => c === 'GET /auth/v1/user')).toHaveLength(2);
  });
});
