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
import { loadActivityStreams, saveActivityStreams } from './supabase/database';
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
}

const fromRow = (row: SectionRow): SavedSection => ({
  id: row.id,
  name: row.name,
  sport: (['ride', 'run', 'other'].includes(row.sport) ? row.sport : 'other') as SectionSport,
  points: Array.isArray(row.points) ? row.points : [],
  distanceM: Number(row.distance_m) || 0,
  sourceActivityId: row.source_activity_id,
  createdAt: row.created_at,
});

export async function listSections(store: SectionStore): Promise<SavedSection[]> {
  if (store.kind === 'device' || !supabase) return readDevice();
  const { data, error } = await supabase
    .from('saved_sections')
    .select('id,name,sport,points,distance_m,source_activity_id,created_at')
    .eq('user_id', store.userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as SectionRow[]).map(fromRow);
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

const effortsKey = (sectionId: string) => scopedStorageKey(`velopulse_section_efforts_${sectionId}`);

type EffortCache = Record<string, SectionEffort[]>;

function readEfforts(sectionId: string): EffortCache {
  try {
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
}

/** The recorded streams of an activity, from the cheapest place that has them. */
export async function streamsFor(activity: Activity, ctx: SearchContext): Promise<ActivityStream[] | null> {
  if (ctx.credentials?.isDemo) return getDemoActivityStreams(activity.id);
  if (activity.velopulse_streams && activity.velopulse_streams.length > 0) return activity.velopulse_streams;
  const refs = streamRefs(activity);
  for (const ref of refs) {
    const cached = loadCachedActivityStreams(ref.id);
    if (cached) return cached;
  }
  if (ctx.withAccount) {
    for (const ref of refs) {
      const stored = await loadActivityStreams(ref.provider, ref.id);
      if (stored) return stored;
    }
  }
  const intervalsRef = refs.find((ref) => ref.provider === 'intervals');
  if (!ctx.credentials?.apiKey || !intervalsRef || isLocalVelobergActivity(activity.id)) return null;
  const result = await getActivityStreams(ctx.credentials.apiKey, intervalsRef.id, [...ACTIVITY_STREAM_TYPES]);
  if (result.status !== 'ok' || result.streams.length === 0) return null;
  // Kept in the account, like the activity page does, so the next search is quick.
  if (ctx.withAccount) {
    saveActivityStreams(intervalsRef.provider, intervalsRef.id, result.streams).catch(() => undefined);
  }
  return result.streams;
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
  signal: AbortSignal
): Promise<FoundEffort[]> {
  const candidates = candidateActivities(section, activities);
  const cache = readEfforts(section.id);
  const found: FoundEffort[] = [];
  const pending: Activity[] = [];
  for (const act of candidates) {
    const known = cache[act.id];
    if (known) known.forEach((effort) => found.push({ ...effort, activity: act }));
    else pending.push(act);
  }
  let checked = candidates.length - pending.length;
  onProgress([...found], checked, candidates.length);

  let next = 0;
  const worker = async () => {
    while (next < pending.length && !signal.aborted) {
      const act = pending[next++];
      let efforts: SectionEffort[] = [];
      try {
        const streams = await streamsFor(act, ctx);
        const series = streams ? readActivitySeries(streams) : null;
        if (series?.latlng && series.latlng.length === series.timeSecs.length) {
          efforts = findSectionEfforts(section, series.latlng, series.timeSecs);
        }
        // Remembered even when empty: that activity does not need checking again.
        cache[act.id] = efforts;
      } catch {
        // network trouble: not remembered, tried again next time
      }
      if (signal.aborted) return;
      efforts.forEach((effort) => found.push({ ...effort, activity: act }));
      checked++;
      onProgress([...found], checked, candidates.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  writeEfforts(section.id, cache);
  return found;
}
