/** Pure calculations behind the ride records (see services/records.ts). */
import type { Activity } from '../types/intervals';
import { distanceMeters, LatLng } from './sectionMatching';

/** Same rule as the saved stretches: a cycling activity of any kind. */
export function isRide(type: string | undefined): boolean {
  const lower = (type || '').toLowerCase();
  return lower.includes('ride') || lower.includes('cycl') || lower.includes('bike');
}

/** Distances of the speed records, in kilometres. */
export const RECORD_DISTANCES_KM = [10, 20, 30, 40, 50, 80, 100, 160, 200];

/** A GPS jump faster than this between two samples is a glitch, not riding. */
const MAX_SAMPLE_SPEED_MS = 120 / 3.6;

/** Best time in seconds for each distance (km) the ride covers. */
export type DistanceBests = Record<number, number>;

/**
 * Shortest time to ride each distance within one track: a window sliding over
 * the cumulative distance. Stops count, as on a stopwatch.
 */
export function bestTimesOverDistances(
  track: (LatLng | null)[],
  timeSecs: number[],
  distancesKm: number[] = RECORD_DISTANCES_KM
): DistanceBests {
  const n = Math.min(track.length, timeSecs.length);
  const cum: number[] = new Array(n).fill(0);
  let last: LatLng | null = null;
  let lastTime = 0;
  for (let i = 0; i < n; i++) {
    cum[i] = i > 0 ? cum[i - 1] : 0;
    const p = track[i];
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    if (last) {
      const step = distanceMeters(last, p);
      const dt = timeSecs[i] - lastTime;
      if (dt > 0 && step / dt <= MAX_SAMPLE_SPEED_MS) cum[i] += step;
    }
    last = p;
    lastTime = timeSecs[i];
  }
  const total = n > 0 ? cum[n - 1] : 0;
  const bests: DistanceBests = {};
  for (const km of distancesKm) {
    const target = km * 1000;
    if (total < target) continue;
    let best = Infinity;
    let j = 0;
    for (let i = 0; i < n; i++) {
      if (j < i) j = i;
      while (j < n && cum[j] - cum[i] < target) j++;
      if (j >= n) break;
      const secs = timeSecs[j] - timeSecs[i];
      if (secs > 0 && secs < best) best = secs;
    }
    if (Number.isFinite(best)) bests[km] = Math.round(best);
  }
  return bests;
}

export interface RideTotals {
  longest: Activity | null;
  mostClimbing: Activity | null;
  /** Kilometres ridden per year, the latest year first. */
  years: { year: number; km: number; rides: number }[];
}

export function rideTotals(activities: Activity[]): RideTotals {
  const rides = activities.filter((act) => isRide(act.type));
  let longest: Activity | null = null;
  let mostClimbing: Activity | null = null;
  const years = new Map<number, { km: number; rides: number }>();
  for (const act of rides) {
    if ((act.distance ?? 0) > (longest?.distance ?? 0)) longest = act;
    if ((act.total_elevation_gain ?? 0) > (mostClimbing?.total_elevation_gain ?? 0)) mostClimbing = act;
    const year = new Date(act.start_date_local).getFullYear();
    if (!Number.isFinite(year)) continue;
    const entry = years.get(year) ?? { km: 0, rides: 0 };
    entry.km += (act.distance ?? 0) / 1000;
    entry.rides += 1;
    years.set(year, entry);
  }
  return {
    longest,
    mostClimbing,
    years: [...years.entries()]
      .map(([year, v]) => ({ year, km: v.km, rides: v.rides }))
      .sort((a, b) => b.year - a.year),
  };
}
