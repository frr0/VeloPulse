/**
 * Activity streams (1 Hz telemetry), stored gzip-compressed in R2.
 *
 *   PUT    /api/streams/{provider}/{externalId}   body: ActivityStream[], gzipped JSON
 *   GET    /api/streams/{provider}/{externalId}
 *   DELETE /api/streams?provider={provider}       every stream of that provider
 *
 * All need the session JWT in the Authorization header. The user id comes from
 * that token only, never from the request, and is the first part of every key.
 *
 * The app compresses before uploading and the Worker never decodes the body:
 * parsing or compressing a long ride would not fit in the 10 ms of CPU time of
 * the Workers Free plan. Apps without CompressionStream send plain JSON.
 */
import type { ConfiguredEnv, Env, R2Bucket } from './env';
import { API_SECURITY_HEADERS, bearerToken, json, readBodyWithLimit, tooManyRequests, withinLimit } from './http';
import { evictIntervalsKey } from './intervals';
import { isExternalId, isStreamProvider, providerPrefix, streamKey, userPrefix } from './streamKeys';
import { SupabaseAdmin } from './supabase';

export const MAX_STREAM_BYTES = 5 * 1024 * 1024;
/**
 * Most bytes of streams one account may keep. A gzipped ride is a few hundred
 * kilobytes, so this is thousands of rides; it stops one account from filling
 * the bucket with uploads.
 */
export const USER_STREAM_QUOTA_BYTES = 2 * 1024 * 1024 * 1024;
/** Most keys R2 lists or deletes in one call. */
const R2_BATCH = 1000;

/**
 * Per-isolate approximate cache of R2 bytes used by each account, avoiding a
 * full Class A `bucket.list()` scan on every stream upload during batch syncs.
 * Because the cache is isolate-local (5 min TTL), concurrent isolates can
 * briefly exceed 2 GB slightly before the 90% threshold forces an exact
 * `prefixBytes()` scan.
 */
const QUOTA_CACHE_TTL_MS = 5 * 60 * 1000;
const QUOTA_CACHE_MAX_ENTRIES = 500;
const QUOTA_EXACT_RECHECK_BYTES = Math.floor(USER_STREAM_QUOTA_BYTES * 0.9);
const quotaCache = new Map<string, { bytes: number; expiresAt: number }>();

function getCachedQuotaBytes(userId: string): number | null {
  const entry = quotaCache.get(userId);
  if (!entry) return null;
  if (Date.now() >= entry.expiresAt) {
    quotaCache.delete(userId);
    return null;
  }
  return entry.bytes;
}

function setCachedQuotaBytes(userId: string, bytes: number): void {
  if (quotaCache.size >= QUOTA_CACHE_MAX_ENTRIES) {
    const first = quotaCache.keys().next().value;
    if (first !== undefined) quotaCache.delete(first);
  }
  quotaCache.set(userId, { bytes, expiresAt: Date.now() + QUOTA_CACHE_TTL_MS });
}

export function resetStreamQuotaCache(): void {
  quotaCache.clear();
}

type Session = { bucket: R2Bucket; db: SupabaseAdmin; userId: string };

/**
 * Checks the session. `read`: the token may be verified locally (no request to
 * Supabase Auth); writes and deletions always ask Supabase Auth, so a session
 * that was just closed cannot change anything.
 */
async function openSession(request: Request, env: Env, access: 'read' | 'write'): Promise<Session | Response> {
  if (!env.STREAMS || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Stream storage is not configured on this deployment.' }, 503);
  }
  // Only the Supabase values are needed here.
  const db = new SupabaseAdmin(env as ConfiguredEnv);
  const jwt = bearerToken(request);
  if (!jwt) return json({ error: 'Missing Authorization header.' }, 401);
  const userId = access === 'read' ? await db.userIdFromJwtForRead(jwt) : await db.userIdFromJwt(jwt);
  if (!userId) return json({ error: 'Invalid session.' }, 401);
  return { bucket: env.STREAMS, db, userId };
}

/** Tells gzip from plain JSON by the first bytes, without reading the rest. */
function bodyFormat(body: ArrayBuffer): 'gzip' | 'json' | null {
  const [first, second] = new Uint8Array(body, 0, Math.min(2, body.byteLength));
  if (first === 0x1f && second === 0x8b) return 'gzip';
  return first === '['.charCodeAt(0) ? 'json' : null;
}

export async function handlePutStream(
  request: Request,
  env: Env,
  provider: string,
  externalId: string
): Promise<Response> {
  const session = await openSession(request, env, 'write');
  if (session instanceof Response) return session;
  // Each upload can be 5 MB: cap how fast one account can fill the bucket (the
  // account's quota caps how much). Its own budget: importing a Strava archive
  // uploads hundreds of rides, which the 10 a minute of API_LIMITER made last an hour.
  if (!(await withinLimit(env.STREAMS_LIMITER ?? env.API_LIMITER, `streams-put:${session.userId}`))) {
    return tooManyRequests();
  }
  if (!isStreamProvider(provider) || !isExternalId(externalId)) {
    return json({ error: 'Invalid provider or activity id.' }, 400);
  }

  const tooLarge = () => json({ error: 'Streams are too large.' }, 413);
  const body = await readBodyWithLimit(request, MAX_STREAM_BYTES);
  if (!body) return tooLarge();

  const format = bodyFormat(body);
  if (!format) return json({ error: 'Expected a list of activity streams.' }, 400);

  const key = streamKey(session.userId, provider, externalId);
  const cachedUsed = getCachedQuotaBytes(session.userId);
  const needsExactScan = cachedUsed === null || cachedUsed + body.byteLength > QUOTA_EXACT_RECHECK_BYTES;
  // Run activity existence check and R2 quota count in parallel to save one network RTT.
  const [exists, used] = await Promise.all([
    session.db.activityExists(session.userId, provider, externalId),
    needsExactScan ? prefixBytes(session.bucket, userPrefix(session.userId), key) : Promise.resolve(cachedUsed),
  ]);
  // Streams exist only next to an activity row, so deleting the data finds them all.
  if (!exists) return json({ error: 'Activity not found.' }, 404);
  if (used + body.byteLength > USER_STREAM_QUOTA_BYTES) {
    setCachedQuotaBytes(session.userId, used);
    return json({ error: 'Stream storage for this account is full.' }, 413);
  }

  await session.bucket.put(key, body, {
    httpMetadata: { contentType: 'application/json', ...(format === 'gzip' ? { contentEncoding: 'gzip' } : {}) },
  });
  setCachedQuotaBytes(session.userId, used + body.byteLength);
  return json({ saved: true });
}

export async function handleGetStream(
  request: Request,
  env: Env,
  provider: string,
  externalId: string
): Promise<Response> {
  const session = await openSession(request, env, 'read');
  if (session instanceof Response) return session;
  if (!isStreamProvider(provider) || !isExternalId(externalId)) {
    return json({ error: 'Invalid provider or activity id.' }, 400);
  }

  const object = await session.bucket.get(streamKey(session.userId, provider, externalId));
  if (!object) return json({ error: 'Not found' }, 404);

  const etag = object.httpEtag;
  const ifNoneMatch = request.headers.get('If-None-Match');
  if (etag && ifNoneMatch && ifNoneMatch === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': 'private, max-age=3600',
        Vary: 'Authorization',
        ...API_SECURITY_HEADERS,
      },
    });
  }

  // `encodeBody: 'manual'`: an object already gzipped must not be compressed again.
  const gzipped = object.httpMetadata?.contentEncoding === 'gzip';
  return new Response(object.body, {
    headers: {
      'Content-Type': 'application/json',
      ...(gzipped ? { 'Content-Encoding': 'gzip' } : {}),
      ...(etag ? { ETag: etag } : {}),
      'Cache-Control': 'private, max-age=3600',
      // The browser cache must not hand one account's streams to another.
      Vary: 'Authorization',
      ...API_SECURITY_HEADERS,
    },
    encodeBody: gzipped ? 'manual' : 'automatic',
  } as ResponseInit);
}

/** Total size of the objects under `prefix`, leaving out `exceptKey`. */
async function prefixBytes(bucket: R2Bucket, prefix: string, exceptKey: string): Promise<number> {
  let total = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor, limit: R2_BATCH });
    for (const object of page.objects) if (object.key !== exceptKey) total += object.size ?? 0;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return total;
}

/** Deletes every object under a prefix. Returns how many. */
async function deletePrefix(bucket: R2Bucket, prefix: string): Promise<number> {
  let deleted = 0;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix, cursor, limit: R2_BATCH });
    const keys = page.objects.map((object) => object.key);
    if (keys.length) await bucket.delete(keys);
    deleted += keys.length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return deleted;
}

export async function deleteUserStreams(env: Env, userId: string): Promise<void> {
  quotaCache.delete(userId);
  if (env.STREAMS) await deletePrefix(env.STREAMS, userPrefix(userId));
}

export async function deleteStravaStreams(env: Env, userId: string, externalIds?: string[]): Promise<void> {
  quotaCache.delete(userId);
  if (!env.STREAMS) return;
  if (!externalIds) {
    await deletePrefix(env.STREAMS, providerPrefix(userId, 'strava'));
    return;
  }
  const keys = externalIds.filter(isExternalId).map((id) => streamKey(userId, 'strava', id));
  for (let i = 0; i < keys.length; i += R2_BATCH) await env.STREAMS.delete(keys.slice(i, i + R2_BATCH));
}

export async function handleDeleteStreams(request: Request, env: Env): Promise<Response> {
  const session = await openSession(request, env, 'write');
  if (session instanceof Response) return session;
  if (!(await withinLimit(env.API_LIMITER, `streams-del:${session.userId}`))) return tooManyRequests();
  const provider = new URL(request.url).searchParams.get('provider');
  if (!isStreamProvider(provider)) return json({ error: 'Invalid provider.' }, 400);
  if (provider === 'intervals') evictIntervalsKey(session.userId);
  quotaCache.delete(session.userId);
  const deleted = await deletePrefix(session.bucket, providerPrefix(session.userId, provider));
  return json({ deleted });
}
