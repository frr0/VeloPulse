import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../index';
import { fakeJwt } from './fakeJwt';
import type { Env } from '../env';

const env: Env = {
  ASSETS: { fetch: async () => new Response('asset') },
  STRAVA_CLIENT_ID: '1',
  STRAVA_CLIENT_SECRET: 'cs',
  STRAVA_STATE_SECRET: 'state-secret',
  STRAVA_TOKEN_KEY: btoa(String.fromCharCode(...new Uint8Array(32).fill(7))),
  SUPABASE_URL: 'https://db.example',
  SUPABASE_SERVICE_ROLE_KEY: 'srk',
};

afterEach(() => vi.unstubAllGlobals());

function stub(options: { strava?: boolean; deleteStatus?: number } = {}) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method || 'GET';
    calls.push(`${method} ${url}`);
    if (url === 'https://db.example/auth/v1/user') return Response.json({ id: 'user-1' });
    if (url === 'https://db.example/auth/v1/admin/users/user-1') {
      return new Response('{}', { status: options.deleteStatus ?? 200 });
    }
    if (url.startsWith('https://db.example/rest/v1/') && method === 'GET') {
      return Response.json(
        options.strava
          ? [{ user_id: 'user-1', access_token: 'at', refresh_token: 'rt', token_expires_at: new Date(Date.now() + 3600_000).toISOString() }]
          : []
      );
    }
    if (url.startsWith('https://db.example/rest/v1/')) return new Response(null, { status: 204 });
    if (url === 'https://www.strava.com/oauth/deauthorize') return new Response('{}');
    throw new Error(`unexpected fetch ${method} ${url}`);
  });
  return calls;
}

const remove = (body: unknown, headers: Record<string, string> = { Authorization: `Bearer ${fakeJwt('jwt')}` }) =>
  worker.fetch(
    new Request('https://app.example/api/account/delete', { method: 'POST', headers, body: JSON.stringify(body) }),
    env,
    { waitUntil: () => undefined }
  );

const DELETE_USER = 'DELETE https://db.example/auth/v1/admin/users/user-1';

describe('account deletion', () => {
  it('needs a session and an explicit confirmation', async () => {
    const calls = stub();
    expect((await remove({ confirm: true }, {})).status).toBe(401);
    expect((await remove({})).status).toBe(400);
    expect(calls).not.toContain(DELETE_USER);
  });

  it('deletes only the signed-in user, whatever the body says', async () => {
    const calls = stub();
    const res = await remove({ confirm: true, userId: 'victim' });
    expect(await res.json()).toEqual({ deleted: true });
    expect(calls).toContain(DELETE_USER);
    expect(calls.some((c) => c.includes('victim') || c.includes('strava.com'))).toBe(false);
  });

  it('revokes Strava before deleting a linked account', async () => {
    const calls = stub({ strava: true });
    await remove({ confirm: true });
    const revoked = calls.indexOf('POST https://www.strava.com/oauth/deauthorize');
    expect(revoked).toBeGreaterThan(-1);
    expect(calls.indexOf(DELETE_USER)).toBeGreaterThan(revoked);
  });

  it('reports a failure when Supabase refuses the deletion', async () => {
    stub({ deleteStatus: 500 });
    expect((await remove({ confirm: true })).status).toBe(500);
  });
});
