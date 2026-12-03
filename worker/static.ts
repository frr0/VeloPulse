import type { Env } from './env';
import { withSecurityHeaders } from './securityHeaders';

/** Extensions of the files the web app is made of (anything else is a page of the app). */
const FILE_EXTENSION =
  /\.(?:js|mjs|css|map|json|webmanifest|txt|xml|html|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|glb|gltf|bin|hdr|mp3|mp4|webm|wasm|fit|gpx)$/i;

function isFilePath(pathname: string): boolean {
  return pathname.startsWith('/assets/') || FILE_EXTENSION.test(pathname);
}

/**
 * Where a file asked for from under a page path really is. The build uses
 * relative URLs (`./assets/x.js`, `./recover.js`), so a page one folder deep,
 * such as `/demo/`, asks for `/demo/assets/x.js`: the candidates drop the
 * leading folders one at a time (`/b/c.png`, then `/c.png` for `/a/b/c.png`).
 */
function rootCandidates(pathname: string): string[] {
  if (pathname.startsWith('/assets/')) return [];
  const assets = pathname.indexOf('/assets/');
  if (assets > 0) return [pathname.slice(assets)];
  const candidates: string[] = [];
  let rest = pathname;
  for (let cut = rest.indexOf('/', 1); cut > 0 && candidates.length < 3; cut = rest.indexOf('/', 1)) {
    rest = rest.slice(cut);
    candidates.push(rest);
  }
  return candidates;
}

const notFound = () =>
  new Response('Not found', {
    status: 404,
    headers: withSecurityHeaders(new Headers({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })),
  });

/** Conditional headers kept on the request for the app shell, so an unchanged page gets a 304. */
const CONDITIONAL = ['If-None-Match', 'If-Modified-Since'];

/**
 * Requests that match no static file (wrangler.toml: `not_found_handling = "none"`;
 * existing files are served without the Worker).
 *
 * A missing file gets an uncached 404, never the app's index.html: under
 * /assets/* that HTML would carry the year-long immutable cache of the path,
 * and the browser would keep it in place of the bundle, so the view importing
 * it would never load again (a page from another deploy asks for bundles the
 * current one does not have). Any other path is a page of the app: index.html.
 */
export async function serveStatic(request: Request, env: Pick<Env, 'ASSETS'>, pathname: string): Promise<Response> {
  const asset = await env.ASSETS.fetch(request);
  if (asset.status !== 404) return asset;

  if (isFilePath(pathname)) {
    for (const candidate of rootCandidates(pathname)) {
      const moved = await env.ASSETS.fetch(
        new Request(new URL(candidate, request.url), { method: request.method, headers: request.headers }),
      );
      if (moved.status !== 404) return moved;
    }
    return notFound();
  }

  const headers = new Headers();
  for (const name of CONDITIONAL) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const shell = await env.ASSETS.fetch(new Request(new URL('/', request.url), { headers }));
  const out = withSecurityHeaders(new Headers(shell.headers));
  out.set('Cache-Control', 'no-cache');
  const body = request.method === 'HEAD' || shell.status === 304 ? null : shell.body;
  return new Response(body, { status: shell.status, headers: out });
}
