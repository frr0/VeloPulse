/**
 * Saved sections: storage (Supabase with an account, this device otherwise) and
 * the search for every pass over a section in the user's activities.
 */
import type { Activity, AuthCredentials } from '../types/intervals';
import { ACTIVITY_STREAM_TYPES, readActivitySeries } from '../utils/activityAnalysis';
import { getActivityRoute } from '../utils/polyline';
import {
  distanceMeters,
  findSectionEfforts,
  LatLng,
  routeMayContain,
  SectionEffort,
} from '../utils/sectionMatching';
import { ActivityStream, getActivityStreams } from './intervals/api';
import { getDemoActivityStreams } from './intervals/mockStreams';
import {
  isLocalVelobergActivity,
  loadCachedActivityStreams,
  scopedStorageKey,
  streamRefs,
} from './localWorkouts';
import { loadActivityStreams, loadStravaStreams, saveActivityStreams } from './supabase/database';
import { supabase } from './supabase/client';

export type SectionSport = 'ride' | 'run' | 'other';

export interface SavedSection {
  id: string;
  name: string;
  sport: SectionSport;
  points: LatLng[];
  distanceM: number;
  sourceActivityId: string | null;
  createdAt: string;
  /** Compact map of already-checked activities (`activityId -> passes`), synced across devices. */
  efforts?: Record<string, SectionEffort[]>;
}

/** Where sections are kept: the account's table, or this device. */
export type SectionStore = { kind: 'account'; userId: string } | { kind: 'device' };

export function sportOf(type: string | undefined): SectionSport {
  const lower = (type || '').toLowerCase();
  if (lower.includes('ride') || lower.includes('cycl') || lower.includes('bike')) return 'ride';
  if (lower.includes('run') || lower.includes('walk') || lower.includes('hike')) return 'run';
  return 'other';
}

// ---------------------------------------------------------------------------
// Storage
// ---------------------------------------------------------------------------

const DEVICE_KEY = 'velopulse_saved_sections';

function readDevice(): SavedSection[] {
  try {
    const raw = localStorage.getItem(scopedStorageKey(DEVICE_KEY));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeDevice(sections: SavedSection[]): void {
  try {
    localStorage.setItem(scopedStorageKey(DEVICE_KEY), JSON.stringify(sections));
  } catch {
    // storage full or blocked: the section lives until the page is closed
  }
}

interface SectionRow {
  id: string;
  name: string;
  sport: string;
  points: LatLng[];
  distance_m: number | string;
  source_activity_id: string | null;
  created_at: string;
  efforts?: Record<string, SectionEffort[]> | null;
}

const fromRow = (row: SectionRow): SavedSection => ({
  id: row.id,
  name: row.name,
  sport: (['ride', 'run', 'other'].includes(row.sport) ? row.sport : 'other') as SectionSport,
  points: Array.isArray(row.points) ? row.points : [],
  distanceM: Number(row.distance_m) || 0,
  sourceActivityId: row.source_activity_id,
  createdAt: row.created_at,
  efforts:
    row.efforts && typeof row.efforts === 'object' && !Array.isArray(row.efforts)
      ? row.efforts
      : undefined,
});

// Tracks whether the deployed Supabase table already has the `efforts` jsonb column (migration 0013).
let effortsColumnSupported = true;

export async function listSections(store: SectionStore): Promise<SavedSection[]> {
  if (store.kind === 'device' || !supabase) return readDevice();
  if (effortsColumnSupported) {
    const { data, error } = await supabase
      .from('saved_sections')
      .select('id,name,sport,points,distance_m,source_activity_id,created_at,efforts')
      .eq('user_id', store.userId)
      .order('created_at', { ascending: false });
    if (!error) return (data as SectionRow[]).map(fromRow);
    // Graceful fallback before migration 0013 is applied in Supabase.
    if (!/efforts/i.test(error.message || '')) throw error;
    effortsColumnSupported = false;
  }
  const { data, error } = await supabase
    .from('saved_sections')
    .select('id,name,sport,points,distance_m,source_activity_id,created_at')
    .eq('user_id', store.userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as SectionRow[]).map(fromRow);
}

/** Saves the compact checked-activities cache onto the section row so other devices skip re-scanning. */
async function saveSectionEfforts(store: SectionStore | undefined, sectionId: string, cache: EffortCache): Promise<void> {
  if (!store || store.kind !== 'account' || !supabase || !effortsColumnSupported) return;
  try {
    const { error } = await supabase
      .from('saved_sections')
      .update({ efforts: cache })
      .eq('id', sectionId)
      .eq('user_id', store.userId);
    if (error && /efforts/i.test(error.message || '')) {
      effortsColumnSupported = false;
    }
  } catch {
    // localStorage still keeps the cache on this device
  }
}

export async function createSection(
  store: SectionStore,
  section: Omit<SavedSection, 'id' | 'createdAt'>
): Promise<SavedSection> {
  if (store.kind === 'device' || !supabase) {
    const saved: SavedSection = {
      ...section,
      id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
    };
    writeDevice([saved, ...readDevice()]);
    return saved;
  }
  const { data, error } = await supabase
    .from('saved_sections')
    .insert({
      user_id: store.userId,
      name: section.name,
      sport: section.sport,
      points: section.points,
      distance_m: Math.round(section.distanceM * 10) / 10,
      source_activity_id: section.sourceActivityId,
    })
    .select('id,name,sport,points,distance_m,source_activity_id,created_at')
    .single();
  if (error) throw error;
  return fromRow(data as SectionRow);
}

export async function deleteSection(store: SectionStore, id: string): Promise<void> {
  forgetEfforts(id);
  if (store.kind === 'device' || !supabase) {
    writeDevice(readDevice().filter((s) => s.id !== id));
    return;
  }
  const { error } = await supabase.from('saved_sections').delete().eq('id', id).eq('user_id', store.userId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Passes found so far, per section, so a second visit only checks new activities
// ---------------------------------------------------------------------------

// v2: the first version also remembered activities whose streams could not be
// read, as if they had no pass, and matched only the recorded points.
// v3: Strava activities are read from Strava; v2 had them all without passes.
const effortsKey = (sectionId: string) => scopedStorageKey(`velopulse_section_efforts_v3_${sectionId}`);
const oldEffortsKeys = (sectionId: string) =>
  ['', 'v2_'].map((v) => scopedStorageKey(`velopulse_section_efforts_${v}${sectionId}`));
/**
 * Marks the copy kept on the section row (shared across devices) as v3: an
 * older copy is ignored. Never an activity id, so it never matches one.
 */
const EFFORTS_VERSION_MARK = '_v3';

type EffortCache = Record<string, SectionEffort[]>;

function readEfforts(sectionId: string): EffortCache {
  try {
    for (const key of oldEffortsKeys(sectionId)) localStorage.removeItem(key);
    const raw = localStorage.getItem(effortsKey(sectionId));
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeEfforts(sectionId: string, cache: EffortCache): void {
  try {
    localStorage.setItem(effortsKey(sectionId), JSON.stringify(cache));
  } catch {
    // not kept: the next visit searches again
  }
}

function forgetEfforts(sectionId: string): void {
  try {
    localStorage.removeItem(effortsKey(sectionId));
    for (const key of oldEffortsKeys(sectionId)) localStorage.removeItem(key);
  } catch {
    // nothing to do
  }
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export interface SearchContext {
  credentials: AuthCredentials | null;
  withAccount: boolean;
  /** The signed-in account, when `withAccount`: its stored activities are part of the history. */
  userId?: string;
}

/** Activities Intervals.icu had no streams for, in this session. */
const noIntervalsStreams = new Set<string>();
/** Strava activities without streams (manual entries), in this session. */
const noStravaStreams = new Set<string>();
/** Concurrent fetches for the same activity share one network request. */
const inFlightStreams = new Map<string, Promise<ActivityStream[] | null>>();
/**
 * Strava allows about 100 reads every 15 minutes: when it (or the Worker) says
 * to wait, every search waits until then instead of asking again.
 */
let stravaPausedUntil = 0;

/** When Strava streams can be read again (epoch ms), or null when they can now. */
export function stravaStreamsResumeAt(): number | null {
  return stravaPausedUntil > Date.now() ? stravaPausedUntil : null;
}

/** Clears the in-session stream lookup caches (for tests). */
export function clearStreamsSessionCache(): void {
  noIntervalsStreams.clear();
  noStravaStreams.clear();
  inFlightStreams.clear();
  stravaPausedUntil = 0;
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });

/**
 * Streams of a Strava activity, read from Strava and kept in the account so it
 * is asked for once. Over Strava's rate limit a search (`signal`) waits for
 * the next window; without a search to wait for, null (try again later).
 */
async function fromStrava(id: string, signal?: AbortSignal): Promise<ActivityStream[] | null> {
  for (;;) {
    const wait = stravaPausedUntil - Date.now();
    if (wait > 0) {
      if (!signal || signal.aborted) return null;
      await sleep(wait, signal);
      if (signal.aborted) return null;
    }
    const result = await loadStravaStreams(id);
    if (result.status === 'wait') {
      stravaPausedUntil = Math.max(stravaPausedUntil, Date.now() + result.seconds * 1000);
      continue;
    }
    if (result.status === 'none') {
      noStravaStreams.add(id);
      return [];
    }
    if (result.status === 'failed') return null;
    saveActivityStreams('strava', id, result.streams).catch(() => undefined);
    return result.streams;
  }
}

async function fetchStreamsFor(
  activity: Activity,
  ctx: SearchContext,
  signal?: AbortSignal
): Promise<ActivityStream[] | null> {
  if (ctx.credentials?.isDemo) return getDemoActivityStreams(activity.id);
  if (activity.velopulse_streams && activity.velopulse_streams.length > 0) return activity.velopulse_streams;
  const refs = streamRefs(activity);
  for (const ref of refs) {
    const cached = await loadCachedActivityStreams(ref.id);
    if (cached) return cached;
  }
  // Strava is asked through the Worker, so only with an account.
  const stravaRef = ctx.withAccount ? refs.find((ref) => ref.provider === 'strava') : undefined;
  const stravaLeft = Boolean(stravaRef && !noStravaStreams.has(stravaRef.id));
  // A Strava id is not asked to Intervals.icu when Strava itself can be asked:
  // Intervals.icu does not export the streams of what it imported from Strava.
  const intervalsRef = refs.find((ref) => ref.provider === 'intervals') ?? (stravaRef ? undefined : refs[0]);
  const intervalsLeft = Boolean(intervalsRef && !noIntervalsStreams.has(intervalsRef.id));
  if (!intervalsLeft && !stravaLeft) return intervalsRef || stravaRef ? [] : null;
  if (ctx.withAccount) {
    for (const ref of refs) {
      const stored = await loadActivityStreams(ref.provider, ref.id);
      if (stored) return stored;
    }
  }
  if (isLocalVelobergActivity(activity.id)) return null;

  // As on the activity page: the Intervals.icu record, or else the activity's own id
  // (Intervals.icu also knows the rides it imported from Garmin).
  let intervalsFailed = false;
  if (ctx.credentials?.apiKey && intervalsRef && intervalsLeft) {
    const result = await getActivityStreams(ctx.credentials.apiKey, intervalsRef.id, [...ACTIVITY_STREAM_TYPES]);
    if (result.status === 'ok' && result.streams.length > 0) {
      // Kept in the account, like the activity page does, so the next search is quick.
      if (ctx.withAccount) {
        saveActivityStreams(intervalsRef.provider, intervalsRef.id, result.streams).catch(() => undefined);
      }
      return result.streams;
    }
    // 422 (e.g. Strava-imported activity whose streams Intervals.icu cannot export),
    // 404 (not found) and a confirmed empty answer are permanent: never asked again.
    if (result.status === 'ok' || result.statusCode === 422 || result.statusCode === 404) {
      noIntervalsStreams.add(intervalsRef.id);
    } else {
      // Transient failure (rate limit / network / auth): not cached by the callers.
      intervalsFailed = true;
    }
  }
  if (stravaRef && stravaLeft) return fromStrava(stravaRef.id, signal);
  if (intervalsFailed) return null;
  return intervalsRef && noIntervalsStreams.has(intervalsRef.id) ? [] : null;
}

/**
 * The order to read rides in: first the ones that do not need Strava (stored
 * streams, an Intervals.icu copy), since Strava sends about 100 rides every 15
 * minutes and a search waiting for it would hold up the rest; then by `rank`,
 * higher first; otherwise as given.
 */
export function streamReadOrder(activities: Activity[], ctx: SearchContext, rank?: (act: Activity) => number): Activity[] {
  const needsStrava = (act: Activity) =>
    ctx.withAccount &&
    !(act.velopulse_streams && act.velopulse_streams.length > 0) &&
    !streamRefs(act).some((ref) => ref.provider !== 'strava');
  return activities
    .map((act, i) => ({ act, i, strava: needsStrava(act) ? 1 : 0, rank: rank ? rank(act) : 0 }))
    .sort((a, b) => a.strava - b.strava || b.rank - a.rank || a.i - b.i)
    .map((entry) => entry.act);
}

/** The recorded streams of an activity, from the cheapest place that has them. */
export function streamsFor(
  activity: Activity,
  ctx: SearchContext,
  signal?: AbortSignal
): Promise<ActivityStream[] | null> {
  const existing = inFlightStreams.get(activity.id);
  if (existing) return existing;
  const promise = fetchStreamsFor(activity, ctx, signal).finally(() => {
    if (inFlightStreams.get(activity.id) === promise) {
      inFlightStreams.delete(activity.id);
    }
  });
  inFlightStreams.set(activity.id, promise);
  return promise;
}

/** Activities that could contain the section, judged without downloading anything. */
export function candidateActivities(section: SavedSection, activities: Activity[]): Activity[] {
  const start = section.points[0];
  if (!start) return [];
  return activities.filter((act) => {
    if (!act.id || act.trainer) return false;
    const type = (act.type || '').toLowerCase();
    if (type.includes('virtual')) return false;
    if (sportOf(act.type) !== section.sport) return false;
    if (act.distance && act.distance < section.distanceM * 0.8) return false;
    const route = getActivityRoute(act);
    if (route.length > 1) return routeMayContain(route, section);
    // No route: at least the start must be within reach of the section.
    if (act.start_latlng && act.distance) {
      return distanceMeters(act.start_latlng, start) <= act.distance + 1000;
    }
    return true;
  });
}

export interface FoundEffort extends SectionEffort {
  activity: Activity;
}

/**
 * Every pass over the section in the given activities. Calls `onProgress` as
 * activities are checked; stops early when `signal` is aborted.
 */
export async function searchEfforts(
  section: SavedSection,
  activities: Activity[],
  ctx: SearchContext,
  onProgress: (found: FoundEffort[], checked: number, total: number) => void,
  signal: AbortSignal,
  store?: SectionStore
): Promise<FoundEffort[]> {
  const candidates = candidateActivities(section, activities);
  // Merge account-synced passes (from other devices) with this device's local cache.
  const synced = section.efforts && EFFORTS_VERSION_MARK in section.efforts ? section.efforts : {};
  const cache: EffortCache = { ...synced, ...readEfforts(section.id), [EFFORTS_VERSION_MARK]: [] };
  const found: FoundEffort[] = [];
  const pending: Activity[] = [];
  for (const act of candidates) {
    const known = cache[act.id];
    if (known) known.forEach((effort) => found.push({ ...effort, activity: act }));
    else pending.push(act);
  }
  let checked = candidates.length - pending.length;
  onProgress([...found], checked, candidates.length);

  if (pending.length === 0) return found;
  const queue = streamReadOrder(pending, ctx);

  let next = 0;
  let dirty = false;
  let sinceSave = 0;
  const worker = async () => {
    while (next < queue.length && !signal.aborted) {
      const act = queue[next++];
      let efforts: SectionEffort[] = [];
      try {
        const streams = await streamsFor(act, ctx, signal);
        // Streams that could not be read (rate limit, network) return null and
        // are not remembered; confirmed-empty streams return [] and are cached.
        if (streams !== null) {
          const series = streams.length > 0 ? readActivitySeries(streams) : null;
          if (series?.latlng && series.latlng.length === series.timeSecs.length) {
            efforts = findSectionEfforts(section, series.latlng, series.timeSecs);
          }
          // Remembered even when empty: that activity does not need checking again.
          cache[act.id] = efforts;
          dirty = true;
          if (++sinceSave >= 5) {
            sinceSave = 0;
            writeEfforts(section.id, cache);
          }
        }
      } catch {
        // network trouble: not remembered, tried again next time
      }
      if (signal.aborted) return;
      efforts.forEach((effort) => found.push({ ...effort, activity: act }));
      checked++;
      onProgress([...found], checked, candidates.length);
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    if (dirty) {
      writeEfforts(section.id, cache);
      section.efforts = cache;
      void saveSectionEfforts(store, section.id, cache);
    }
  }
  return found;
}
