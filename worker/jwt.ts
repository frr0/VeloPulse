/**
 * Local verification of Supabase session tokens (ES256, signing keys published
 * at /auth/v1/.well-known/jwks.json), so a request needs no round trip to
 * Supabase Auth.
 *
 * A token checked here stays valid until it expires (one hour at most) even if
 * the user signs out meanwhile, as with Supabase's own getClaims(). Callers use
 * it only where that is acceptable (reading the user's own streams) and keep
 * the remote check for writes, Strava and account deletion.
 *
 * Results:
 *   string     the user id: signature, issuer, audience, role and expiry all check out;
 *   null       the token is certainly invalid (bad signature, expired, wrong issuer...);
 *   undefined  it cannot be decided here (not ES256, unknown key, keys unreachable):
 *              the caller asks Supabase Auth instead.
 *
 * isPlausibleJwt() is the cheap structural check every caller runs before
 * asking Supabase Auth, so a stream of garbage tokens costs no Auth request.
 */

interface Jwk {
  kid?: string;
  kty?: string;
  crv?: string;
  x?: string;
  y?: string;
  alg?: string;
}

/** How long the published keys are trusted before they are fetched again. */
const KEYS_TTL_MS = 10 * 60 * 1000;
/** Fewest milliseconds between two fetches triggered by an unknown key id. */
const REFETCH_GAP_MS = 60 * 1000;

interface KeyCache {
  url: string;
  keys: Map<string, CryptoKey>;
  fetchedAt: number;
}

// Kept per Worker isolate, across requests.
let cache: KeyCache | null = null;
let inFlight: { url: string; promise: Promise<KeyCache | null> } | null = null;

/** Forgets the cached keys (tests). */
export function resetJwksCache(): void {
  cache = null;
  inFlight = null;
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function decodeJson(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(base64UrlToBytes(part)));
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Longest token accepted; Supabase session tokens are well under 2 KB. */
const MAX_JWT_LENGTH = 8192;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/**
 * True when the token has the shape of a live Supabase session token: three
 * base64url parts, a JSON header naming an algorithm other than `none`, and a
 * payload with a subject and an expiry still in the future. It says nothing
 * about the signature; it only spares Supabase Auth tokens that cannot be valid.
 */
export function isPlausibleJwt(jwt: string, now = Date.now()): boolean {
  if (!jwt || jwt.length > MAX_JWT_LENGTH) return false;
  const parts = jwt.split('.');
  if (parts.length !== 3 || !parts.every((part) => BASE64URL.test(part))) return false;
  const header = decodeJson(parts[0]);
  if (!header || typeof header.alg !== 'string' || header.alg.toLowerCase() === 'none') return false;
  const claims = decodeJson(parts[1]);
  if (!claims || typeof claims.sub !== 'string' || !claims.sub) return false;
  return typeof claims.exp === 'number' && claims.exp > now / 1000;
}

async function fetchKeys(url: string, now: number): Promise<KeyCache | null> {
  if (inFlight && inFlight.url === url) return inFlight.promise;
  const promise: Promise<KeyCache | null> = (async () => {
    try {
      const res = await fetch(url, { cf: { cacheTtl: 600, cacheEverything: true } } as RequestInit);
      if (!res.ok) return null;
      const body = (await res.json()) as { keys?: Jwk[] };
      const keys = new Map<string, CryptoKey>();
      for (const jwk of body.keys ?? []) {
        if (!jwk.kid || jwk.kty !== 'EC' || jwk.crv !== 'P-256' || !jwk.x || !jwk.y) continue;
        const key = await crypto.subtle.importKey(
          'jwk',
          { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y },
          { name: 'ECDSA', namedCurve: 'P-256' },
          false,
          ['verify']
        );
        keys.set(jwk.kid, key);
      }
      return { url, keys, fetchedAt: now };
    } catch {
      return null;
    }
  })().finally(() => {
    if (inFlight?.promise === promise) inFlight = null;
  });
  inFlight = { url, promise };
  return promise;
}

async function keyFor(supabaseUrl: string, kid: string, now: number): Promise<CryptoKey | undefined> {
  const url = `${supabaseUrl}/auth/v1/.well-known/jwks.json`;
  const fresh = cache && cache.url === url && now - cache.fetchedAt < KEYS_TTL_MS;
  const known = fresh ? cache!.keys.get(kid) : undefined;
  if (known) return known;
  // Unknown key id: the keys may have been rotated. Fetch again, but not on every request.
  const mayRefetch = !cache || cache.url !== url || !fresh || now - cache.fetchedAt >= REFETCH_GAP_MS;
  if (mayRefetch) {
    const next = await fetchKeys(url, now);
    if (next) cache = next;
  }
  return cache && cache.url === url ? cache.keys.get(kid) : undefined;
}

export async function verifySupabaseJwt(
  jwt: string,
  supabaseUrl: string,
  now = Date.now()
): Promise<string | null | undefined> {
  supabaseUrl = supabaseUrl.replace(/\/+$/, '');
  // Malformed, unsigned or already expired: certainly invalid, whatever the algorithm.
  if (!isPlausibleJwt(jwt, now)) return null;
  const parts = jwt.split('.');
  const header = decodeJson(parts[0])!;
  if (header.alg !== 'ES256' || typeof header.kid !== 'string') return undefined;

  const key = await keyFor(supabaseUrl, header.kid, now);
  if (!key) return undefined;

  let signature: Uint8Array;
  try {
    signature = base64UrlToBytes(parts[2]);
  } catch {
    return null;
  }
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, signed);
  if (!valid) return null;

  const claims = decodeJson(parts[1]);
  if (!claims) return null;
  const seconds = now / 1000;
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (typeof claims.exp !== 'number' || claims.exp <= seconds) return null;
  if (typeof claims.nbf === 'number' && claims.nbf > seconds) return null;
  // Signed by this project but naming another issuer: most likely a different
  // spelling of the URL in the configuration. Supabase Auth settles it.
  if (claims.iss !== `${supabaseUrl}/auth/v1`) return undefined;
  if (!audience.includes('authenticated') || claims.role !== 'authenticated') return null;
  if (typeof claims.sub !== 'string' || !claims.sub) return null;
  return claims.sub;
}
