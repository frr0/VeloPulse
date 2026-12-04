import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../index';
import { fakeJwt } from './fakeJwt';
import type { ConfiguredEnv } from '../env';
import { secondsToNextStravaWindow, stravaRetryAfterSeconds } from '../strava/handlers';

const env: ConfiguredEnv = {
  ASSETS: { fetch: async () => new Response('asset') },
  STRAVA_CLIENT_ID: '1',
  STRAVA_CLIENT_SECRET: 'cs',
  STRAVA_STATE_SECRET: 'test-secret-test-secret-test-secret',
  STRAVA_TOKEN_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(7))),
  STRAVA_WEBHOOK_VERIFY_TOKEN: 'verify-me',
  STRAVA_WEBHOOK_SUBSCRIPTION_ID: '1',
  SUPABASE_URL: 'https://db.example',
  SUPABASE_SERVICE_ROLE_KEY: 'srk',
};
const ctx = { waitUntil: () => undefined };
const STREAMS = [
  { type: 'latlng', data: [[45.1, 7.6], [45.2, 7.7]] },
  { type: 'time', data: [0, 1] },
];

afterEach(() => vi.unstubAllGlobals());

function stub(opts: { stored: boolean; strava?: number }) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method || 'GET'} ${url}`);
    if (url === 'https://db.example/auth/v1/user') return Response.json({ id: 'user-1' });
    if (url.startsWith('https://db.example/rest/v1/provider_connections')) {
      return Response.json([
        {
          user_id: 'user-1',
          external_athlete_id: '42',
          access_token: 'at',
          refresh_token: 'rt',
          token_expires_at: new Date(Date.now() + 3600_000).toISOString(),
        },
      ]);
    }
    if (url.startsWith('https://db.example/rest/v1/activities')) return Response.json(opts.stored ? [{ id: 'a' }] : []);
    if (url.startsWith('https://www.strava.com/api/v3/activities/123/streams')) {
      const status = opts.strava ?? 200;
      return status === 200 ? Response.json(STREAMS) : new Response(null, { status });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  return calls;
}

const get = (id = '123', extra: Partial<ConfiguredEnv> = {}) =>
  worker.fetch(
    new Request(`https://app.example/api/strava/streams/${id}`, { headers: { Authorization: `Bearer ${fakeJwt('jwt')}` } }),
    { ...env, ...extra },
    ctx
  );

describe('Strava streams', () => {
  it("passes on the streams of the user's own activity", async () => {
    stub({ stored: true });
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(STREAMS);
  });

  it('never asks Strava for an activity not in the account', async () => {
    const calls = stub({ stored: false });
    expect((await get()).status).toBe(404);
    expect(calls.some((c) => c.includes('www.strava.com'))).toBe(false);
  });

  it('refuses ids that are not Strava ids, before any call', async () => {
    const calls = stub({ stored: true });
    expect((await get('i123')).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("tells when Strava's rate window opens again", async () => {
    stub({ stored: true, strava: 429 });
    const res = await get();
    expect(res.status).toBe(429);
    const wait = Number(res.headers.get('Retry-After'));
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(900);
  });

  it('stops a user over the per-minute limit', async () => {
    const calls = stub({ stored: true });
    const res = await get('123', { API_LIMITER: { limit: async () => ({ success: false }) } });
    expect(res.status).toBe(429);
    expect(calls.some((c) => c.includes('www.strava.com'))).toBe(false);
  });

  it('requires a session', async () => {
    stub({ stored: true });
    const res = await worker.fetch(new Request('https://app.example/api/strava/streams/123'), env, ctx);
    expect(res.status).toBe(401);
  });
});

describe('Strava rate window', () => {
  it('counts to the next quarter hour', () => {
    expect(secondsToNextStravaWindow(Date.UTC(2026, 0, 1, 10, 14, 30))).toBe(30);
    expect(secondsToNextStravaWindow(Date.UTC(2026, 0, 1, 10, 15, 0))).toBe(900);
  });
});

describe('Strava retry after a 429', () => {
  const at = Date.UTC(2026, 0, 1, 15, 10, 0);
  it('waits for the next 15-minute window while the daily limit is not reached', () => {
    const headers = new Headers({ 'X-ReadRateLimit-Limit': '100,1000', 'X-ReadRateLimit-Usage': '100,640' });
    expect(stravaRetryAfterSeconds(headers, at)).toBe(300);
  });
  it('waits until midnight UTC past the daily limit', () => {
    const headers = new Headers({ 'X-ReadRateLimit-Limit': '100,1000', 'X-ReadRateLimit-Usage': '12,1000' });
    expect(stravaRetryAfterSeconds(headers, at)).toBe(8 * 3600 + 50 * 60);
  });
  it('without headers, the next window', () => {
    expect(stravaRetryAfterSeconds(new Headers(), at)).toBe(300);
  });
});
