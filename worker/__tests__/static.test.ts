import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { serveStatic } from '../static';
import { SECURITY_HEADERS } from '../securityHeaders';

const SHELL = '<!doctype html><html></html>';

/** ASSETS with `not_found_handling = "none"`: the listed paths exist, anything else is a 404. */
const ETAG = '"shell-1"';
const assets = (files: Record<string, { type: string; body: string }>) => ({
  fetch: async (request: Request) => {
    const path = new URL(request.url).pathname;
    const file = files[path];
    if (!file) return new Response('', { status: 404 });
    if (request.method === 'HEAD') return new Response(null, { headers: { 'Content-Type': file.type } });
    if (path === '/' && request.headers.get('If-None-Match') === ETAG) {
      return new Response(null, { status: 304, headers: { ETag: ETAG } });
    }
    return new Response(file.body, { headers: { 'Content-Type': file.type, ETag: ETAG } });
  },
});

const env = {
  ASSETS: assets({
    '/': { type: 'text/html', body: SHELL },
    '/assets/A-1.js': { type: 'text/javascript', body: 'js' },
    '/recover.js': { type: 'text/javascript', body: 'recover' },
    '/screenshots/web.jpg': { type: 'image/jpeg', body: 'jpg' },
  }),
};

const get = (path: string, headers?: HeadersInit, method = 'GET') =>
  serveStatic(new Request(`https://app.test${path}`, { headers, method }), env, path);

describe('serveStatic', () => {
  it('answers a missing bundle with an uncached 404, never index.html', async () => {
    for (const path of ['/assets/Gone-abc.js', '/assets/map-abc.css', '/missing.png']) {
      const res = await get(path);
      expect(res.status).toBe(404);
      expect(res.headers.get('Cache-Control')).toBe('no-store');
      expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(res.headers.get('Content-Security-Policy')).toBe(SECURITY_HEADERS['Content-Security-Policy']);
    }
  });

  it('passes an existing file through', async () => {
    const res = await get('/assets/A-1.js');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('js');
  });

  it('answers a page of the app with index.html, revalidated and with the security headers', async () => {
    const res = await get('/demo');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SHELL);
    expect(res.headers.get('Cache-Control')).toBe('no-cache');
    expect(res.headers.get('Strict-Transport-Security')).toBe(SECURITY_HEADERS['Strict-Transport-Security']);
  });

  it('answers an unchanged app page with a 304', async () => {
    const res = await get('/demo', { 'If-None-Match': ETAG });
    expect(res.status).toBe(304);
    expect(res.body).toBeNull();
  });

  it('treats a page path with a dot as a page, not a file', async () => {
    const res = await get('/u/mario.rossi');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe(SHELL);
  });

  it('serves the files a page one folder deep asks for (relative URLs under /demo/)', async () => {
    expect(await (await get('/demo/assets/A-1.js')).text()).toBe('js');
    expect(await (await get('/demo/recover.js')).text()).toBe('recover');
    expect(await (await get('/demo/screenshots/web.jpg')).text()).toBe('jpg');
    expect(await (await get('/a/b/screenshots/web.jpg')).text()).toBe('jpg');
    expect((await get('/demo/assets/Gone.js')).status).toBe(404);
  });

  it('keeps the method of a HEAD request for a file under a page path', async () => {
    const res = await get('/demo/assets/A-1.js', undefined, 'HEAD');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('');
  });
});

describe('SECURITY_HEADERS', () => {
  it('matches the /* block of public/_headers', () => {
    const text = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
    const block = text.split(/\n\s*\n/).find((part) => /^\/\*\s*$/m.test(part)) ?? '';
    const fromFile = Object.fromEntries(
      block
        .split('\n')
        .filter((line) => /^\s+\S/.test(line))
        .map((line) => {
          const at = line.indexOf(':');
          return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
        }),
    );
    expect(fromFile).toEqual(SECURITY_HEADERS);
  });
});
