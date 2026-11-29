/**
 * Activity streams (1 Hz telemetry), stored gzip-compressed in R2.
 *
 *   PUT    /api/streams/{provider}/{externalId}   body: ActivityStream[] (JSON)
 *   GET    /api/streams/{provider}/{externalId}
 *   DELETE /api/streams?provider={provider}       every stream of that provider
 *
 * All need the session JWT in the Authorization header. The user id comes from
 * that token only, never from the request, and is the first part of every key.
 */
import type { ConfiguredEnv, Env, R2Bucket } from './env';
import { bearerToken, json } from './http';
import { isExternalId, isStreamProvider, providerPrefix, streamKey, userPrefix } from './streamKeys';
import { SupabaseAdmin } from './supabase';

export const MAX_STREAM_BYTES = 5 * 1024 * 1024;
/** Most keys R2 lists or deletes in one call. */
const R2_BATCH = 1000;

type Session = { bucket: R2Bucket; db: SupabaseAdmin; userId: string };

async function openSession(request: Request, env: Env): Promise<Session | Response> {
  if (!env.STREAMS || !env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ error: 'Stream storage is not configured on this deployment.' }, 503);
  }
  // Only the Supabase values are needed here.
  const db = new SupabaseAdmin(env as ConfiguredEnv);
  const jwt = bearerToken(request);
  if (!jwt) return json({ error: 'Missing Authorization header.' }, 401);
  const userId = await db.userIdFromJwt(jwt);
  if (!userId) return json({ error: 'Invalid session.' }, 401);
  return { bucket: env.STREAMS, db, userId };
}

function isStreamList(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((s) => s !== null && typeof s === 'object' && typeof (s as { type?: unknown }).type === 'string')
  );
}

export async function handlePutStream(
  request: Request,
  env: Env,
  provider: string,
  externalId: string
): Promise<Response> {
  const session = await openSession(request, env);
  if (session instanceof Response) return session;
  if (!isStreamProvider(provider) || !isExternalId(externalId)) {
    return json({ error: 'Invalid provider or activity id.' }, 400);
  }

  const tooLarge = () => json({ error: 'Streams are too large.' }, 413);
  if (Number(request.headers.get('Content-Length')) > MAX_STREAM_BYTES) return tooLarge();
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_STREAM_BYTES) return tooLarge();

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return json({ error: 'Invalid JSON.' }, 400);
  }
  if (!isStreamList(parsed)) return json({ error: 'Expected a list of activity streams.' }, 400);

  // Streams exist only next to an activity row, so deleting the data finds them all.
  if (!(await session.db.activityExists(session.userId, provider, externalId))) {
    return json({ error: 'Activity not found.' }, 404);
  }

  const gzipped = await new Response(
    new Response(body).body!.pipeThrough(new CompressionStream('gzip'))
  ).arrayBuffer();
  await session.bucket.put(streamKey(session.userId, provider, externalId), gzipped, {
    httpMetadata: { contentType: 'application/json', contentEncoding: 'gzip' },
  });
  return json({ saved: true });
}

export async function handleGetStream(
  request: Request,
  env: Env,
  provider: string,
  externalId: string
): Promise<Response> {
  const session = await openSession(request, env);
  if (session instanceof Response) return session;
  if (!isStreamProvider(provider) || !isExternalId(externalId)) {
    return json({ error: 'Invalid provider or activity id.' }, 400);
  }

  const object = await session.bucket.get(streamKey(session.userId, provider, externalId));
  if (!object) return json({ error: 'Not found' }, 404);

  // `encodeBody: 'manual'`: the object is already gzipped, do not compress it again.
  return new Response(object.body, {
    headers: {
      'Content-Type': 'application/json',
      'Content-Encoding': 'gzip',
      'Cache-Control': 'private, max-age=31536000, immutable',
      // The browser cache must not hand one account's streams to another.
      Vary: 'Authorization',
    },
    encodeBody: 'manual',
  } as ResponseInit);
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
  if (env.STREAMS) await deletePrefix(env.STREAMS, userPrefix(userId));
}

export async function deleteStravaStreams(env: Env, userId: string, externalIds?: string[]): Promise<void> {
  if (!env.STREAMS) return;
  if (!externalIds) {
    await deletePrefix(env.STREAMS, providerPrefix(userId, 'strava'));
    return;
  }
  const keys = externalIds.filter(isExternalId).map((id) => streamKey(userId, 'strava', id));
  for (let i = 0; i < keys.length; i += R2_BATCH) await env.STREAMS.delete(keys.slice(i, i + R2_BATCH));
}

export async function handleDeleteStreams(request: Request, env: Env): Promise<Response> {
  const session = await openSession(request, env);
  if (session instanceof Response) return session;
  const provider = new URL(request.url).searchParams.get('provider');
  if (!isStreamProvider(provider)) return json({ error: 'Invalid provider.' }, 400);
  const deleted = await deletePrefix(session.bucket, providerPrefix(session.userId, provider));
  return json({ deleted });
}
