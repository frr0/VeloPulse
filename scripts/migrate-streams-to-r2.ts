/**
 * One-off migration: moves `raw_data.velopulse_streams` of every activity to R2.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/migrate-streams-to-r2.ts --dry-run
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/migrate-streams-to-r2.ts
 *
 * Needs Node 22.18 or newer and a `wrangler login`. Safe to run again: a row is
 * cleared only after its upload succeeded, and cleared rows are not read again.
 *
 * Options: --dry-run (counts and sizes only), --local (wrangler's local R2, for tests).
 */
import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import { isExternalId, isStreamProvider, streamKey } from '../worker/streamKeys.ts';

/** Must match `[[r2_buckets]]` in wrangler.toml. */
const BUCKET = 'veloberg-streams';
const JURISDICTION = 'eu';
const PAGE_SIZE = 100;

interface Row {
  id: string;
  user_id: string;
  provider: string;
  external_id: string;
  updated_at: string;
  raw_data: Record<string, unknown>;
}

export interface MigrationOptions {
  supabaseUrl: string;
  serviceKey: string;
  dryRun: boolean;
  upload: (key: string, gzipped: Uint8Array) => Promise<void>;
  log?: (line: string) => void;
}

export interface MigrationResult {
  found: number;
  uploaded: number;
  cleared: number;
  skipped: number;
  failed: number;
  jsonBytes: number;
  gzipBytes: number;
}

export async function migrateStreams(options: MigrationOptions): Promise<MigrationResult> {
  const { supabaseUrl, serviceKey, dryRun, upload, log = console.log } = options;
  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };
  const rest = async (query: string, init: RequestInit = {}) => {
    const res = await fetch(`${supabaseUrl}/rest/v1/activities?${query}`, {
      ...init,
      headers: { ...headers, ...init.headers },
    });
    if (!res.ok) throw new Error(`Supabase ${init.method ?? 'GET'} failed (${res.status}) ${await res.text()}`);
    return res;
  };

  const result: MigrationResult = {
    found: 0,
    uploaded: 0,
    cleared: 0,
    skipped: 0,
    failed: 0,
    jsonBytes: 0,
    gzipBytes: 0,
  };
  let after: string | null = null;

  for (;;) {
    // Keyset paging: a row that is skipped or fails is not read twice in one run.
    const res = await rest(
      'select=id,user_id,provider,external_id,updated_at,raw_data' +
        '&raw_data->velopulse_streams=not.is.null' +
        `&order=id.asc&limit=${PAGE_SIZE}` +
        (after ? `&id=gt.${after}` : '')
    );
    const rows = (await res.json()) as Row[];
    if (rows.length === 0) break;
    after = rows[rows.length - 1].id;

    for (const row of rows) {
      result.found++;
      try {
        const { velopulse_streams: streams, ...remaining } = row.raw_data;
        const hasStreams = Array.isArray(streams) && streams.length > 0;
        if (hasStreams && (!isStreamProvider(row.provider) || !isExternalId(row.external_id))) {
          log(`skipped ${row.id}: provider or external_id not accepted by the stream storage`);
          result.skipped++;
          continue;
        }

        if (hasStreams) {
          const text = JSON.stringify(streams);
          const gzipped = gzipSync(text);
          result.jsonBytes += Buffer.byteLength(text);
          result.gzipBytes += gzipped.byteLength;
          if (dryRun) continue;
          await upload(streamKey(row.user_id, row.provider as never, row.external_id), gzipped);
          result.uploaded++;
        } else if (dryRun) {
          continue;
        }

        // Only after the upload. `updated_at` makes the write conditional: a row
        // changed meanwhile (a sync) is left alone and picked up by the next run.
        const patched = await rest(
          `id=eq.${row.id}&updated_at=eq.${encodeURIComponent(row.updated_at)}&select=id`,
          {
            method: 'PATCH',
            headers: { Prefer: 'return=representation' },
            body: JSON.stringify({ raw_data: remaining }),
          }
        );
        if (((await patched.json()) as unknown[]).length) result.cleared++;
        else {
          log(`skipped ${row.id}: changed during the migration, run again`);
          result.skipped++;
        }
      } catch (err) {
        log(`failed ${row.id}: ${(err as Error).message}`);
        result.failed++;
      }
    }
    log(`read ${result.found} activities with streams...`);
  }
  return result;
}

function wranglerUpload(local: boolean): MigrationOptions['upload'] {
  const run = promisify(execFile);
  return async (key, gzipped) => {
    const dir = await mkdtemp(join(tmpdir(), 'streams-'));
    try {
      const file = join(dir, 'object.json.gz');
      await writeFile(file, gzipped);
      await run('npx', [
        'wrangler', 'r2', 'object', 'put', `${BUCKET}/${key}`,
        '--file', file,
        '--content-type', 'application/json',
        '--content-encoding', 'gzip',
        '--jurisdiction', JURISDICTION,
        local ? '--local' : '--remote',
      ]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  };
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function main() {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => a !== '--dry-run' && a !== '--local');
  // A mistyped --dry-run must not start the real migration.
  if (unknown.length) throw new Error(`Unknown option: ${unknown.join(' ')}`);
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  const dryRun = args.includes('--dry-run');

  const result = await migrateStreams({
    supabaseUrl: SUPABASE_URL.replace(/\/+$/, ''),
    serviceKey: SUPABASE_SERVICE_ROLE_KEY,
    dryRun,
    upload: wranglerUpload(args.includes('--local')),
  });

  console.log(`\n${dryRun ? 'DRY RUN, nothing was changed' : 'Done'}`);
  console.log(`activities with streams: ${result.found}`);
  console.log(`streams in the database: ${mb(result.jsonBytes)} of JSON, ${mb(result.gzipBytes)} gzipped in R2`);
  if (!dryRun) console.log(`uploaded: ${result.uploaded}, rows cleared: ${result.cleared}`);
  console.log(`skipped: ${result.skipped}, failed: ${result.failed}`);
  if (result.failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
