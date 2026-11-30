/**
 * Training statistics over many activities (weekly volume, zones, daily load,
 * efficiency, form forecast) and over the streams of one ride (power curve,
 * climbs, gradient, cadence). Pure functions: no fetching, no React.
 */
import type { Activity } from '../types/intervals';
import { distanceMeters } from './sectionMatching';
import { isRide } from './rideRecords';

const DAY_MS = 86400000;

/** Local calendar day of an activity, "YYYY-MM-DD" (the date Intervals.icu shows). */
export const dayOf = (act: Pick<Activity, 'start_date_local'>) => (act.start_date_local || '').slice(0, 10);

const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Monday of the week of a day, "YYYY-MM-DD". */
export function weekStartOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  const shift = (date.getDay() + 6) % 7;
  date.setDate(date.getDate() - shift);
  return isoDay(date);
}

/** The Mondays of the last `count` weeks, oldest first, ending with the current week. */
export function lastWeeks(count: number, today = new Date()): string[] {
  const current = weekStartOf(isoDay(today));
  const [y, m, d] = current.split('-').map(Number);
  const out: string[] = [];
  for (let k = count - 1; k >= 0; k--) out.push(isoDay(new Date(y, m - 1, d - 7 * k)));
  return out;
}

// ---------------------------------------------------------------------------
// Weekly volume
// ---------------------------------------------------------------------------

export interface WeekVolume {
  week: string;
  hours: number;
  km: number;
  climbM: number;
  load: number;
  rides: number;
}

/** Hours, km, climbing and load of the rides of each week (indoor rides included). */
export function weeklyVolume(activities: Activity[], weeks: string[]): WeekVolume[] {
  const byWeek = new Map<string, WeekVolume>(
    weeks.map((week) => [week, { week, hours: 0, km: 0, climbM: 0, load: 0, rides: 0 }])
  );
  for (const act of activities) {
    if (!isRide(act.type) || !act.start_date_local) continue;
    const row = byWeek.get(weekStartOf(dayOf(act)));
    if (!row) continue;
    row.hours += (act.moving_time ?? 0) / 3600;
    row.km += (act.distance ?? 0) / 1000;
    row.climbM += act.total_elevation_gain ?? 0;
    row.load += act.icu_training_load ?? 0;
    row.rides += 1;
  }
  return weeks.map((w) => byWeek.get(w)!);
}

/** Average of the `size` values up to each index (fewer at the start). */
export function rollingAverage(values: number[], size: number): number[] {
  return values.map((_, i) => {
    const window = values.slice(Math.max(0, i - size + 1), i + 1);
    return window.reduce((a, b) => a + b, 0) / window.length;
  });
}

// ---------------------------------------------------------------------------
// Time in zones
// ---------------------------------------------------------------------------

/**
 * Seconds in each power zone, Z1 first. Intervals.icu sends `{ id: 'Z1', secs }`
 * entries (plus a sweet spot entry, `SS`, which overlaps Z3-Z4 and is left out);
 * older records carry plain numbers.
 */
export function powerZoneSecs(act: Pick<Activity, 'icu_zone_times'>): number[] {
  const raw = act.icu_zone_times;
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  raw.forEach((entry, i) => {
    if (typeof entry === 'number') {
      if (Number.isFinite(entry)) out[i] = entry;
      return;
    }
    if (!entry || typeof entry !== 'object') return;
    const match = /^Z(\d+)$/i.exec(entry.id ?? '');
    const secs = Number(entry.secs);
    if (match && Number.isFinite(secs)) out[Number(match[1]) - 1] = secs;
  });
  return Array.from({ length: out.length }, (_, i) => out[i] ?? 0);
}

export function hrZoneSecs(act: Pick<Activity, 'icu_hr_zone_times'>): number[] {
  const raw = act.icu_hr_zone_times;
  return Array.isArray(raw) ? raw.map((v) => (Number.isFinite(v) ? v : 0)) : [];
}

export interface WeekZones {
  week: string;
  /** Hours in each zone, Z1 first. */
  zones: number[];
  total: number;
}

export function weeklyZones(activities: Activity[], weeks: string[], kind: 'power' | 'hr'): WeekZones[] {
  const byWeek = new Map<string, number[]>(weeks.map((w) => [w, []]));
  for (const act of activities) {
    if (!act.start_date_local) continue;
    const bucket = byWeek.get(weekStartOf(dayOf(act)));
    if (!bucket) continue;
    const secs = kind === 'power' ? powerZoneSecs(act) : hrZoneSecs(act);
    secs.forEach((s, i) => {
      bucket[i] = (bucket[i] ?? 0) + s / 3600;
    });
  }
  return weeks.map((week) => {
    const zones = byWeek.get(week)!;
    const filled = Array.from({ length: zones.length }, (_, i) => zones[i] ?? 0);
    return { week, zones: filled, total: filled.reduce((a, b) => a + b, 0) };
  });
}

// ---------------------------------------------------------------------------
// Daily load (calendar)
// ---------------------------------------------------------------------------

export interface DayLoad {
  day: string;
  load: number;
  hours: number;
  activities: Activity[];
}

/** Load and hours of every activity, summed per day. */
export function dailyLoad(activities: Activity[]): Map<string, DayLoad> {
  const map = new Map<string, DayLoad>();
  for (const act of activities) {
    if (!act.start_date_local) continue;
    const day = dayOf(act);
    const row = map.get(day) ?? { day, load: 0, hours: 0, activities: [] };
    row.load += act.icu_training_load ?? 0;
    row.hours += (act.moving_time ?? 0) / 3600;
    row.activities.push(act);
    map.set(day, row);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Aerobic efficiency over time
// ---------------------------------------------------------------------------

export interface EfficiencyPoint {
  day: string;
  activity: Activity;
  /** Normalized power / average heart rate. */
  ef: number;
  /** Aerobic decoupling, %, when Intervals.icu computed it. */
  decoupling: number | null;
}

/** Rides of at least 45 minutes with power and heart rate. */
export function efficiencyPoints(activities: Activity[], minSecs = 2700): EfficiencyPoint[] {
  const out: EfficiencyPoint[] = [];
  for (const act of activities) {
    if (!isRide(act.type) || (act.moving_time ?? 0) < minSecs) continue;
    const np = act.weighted_average_watts ?? act.average_watts;
    const hr = act.average_heartrate;
    const ef =
      typeof act.icu_efficiency_factor === 'number' && act.icu_efficiency_factor > 0
        ? act.icu_efficiency_factor
        : np && hr && hr > 60
        ? np / hr
        : null;
    if (ef === null || !Number.isFinite(ef)) continue;
    const decoupling = typeof act.decoupling === 'number' && Number.isFinite(act.decoupling) ? act.decoupling : null;
    out.push({ day: dayOf(act), activity: act, ef, decoupling });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

// ---------------------------------------------------------------------------
// Form forecast
// ---------------------------------------------------------------------------

export interface ForecastDay {
  day: string;
  ctl: number;
  atl: number;
  tsb: number;
  load: number;
}

/**
 * Fitness (CTL), fatigue (ATL) and form (TSB) of the coming days, from today's
 * values and the planned load of each day, with the 42 and 7 day exponential
 * averages Intervals.icu uses. Form is yesterday's fitness minus fatigue.
 */
export function forecastForm(
  start: { day: string; ctl: number; atl: number },
  plannedLoad: Map<string, number>,
  days: number
): ForecastDay[] {
  const kCtl = 1 - Math.exp(-1 / 42);
  const kAtl = 1 - Math.exp(-1 / 7);
  let { ctl, atl } = start;
  const [y, m, d] = start.day.split('-').map(Number);
  const out: ForecastDay[] = [];
  for (let k = 1; k <= days; k++) {
    const day = isoDay(new Date(y, m - 1, d + k));
    const load = plannedLoad.get(day) ?? 0;
    const tsb = ctl - atl;
    ctl += (load - ctl) * kCtl;
    atl += (load - atl) * kAtl;
    out.push({ day, ctl, atl, tsb, load });
  }
  return out;
}

// ---------------------------------------------------------------------------
// One ride: power curve
// ---------------------------------------------------------------------------

export const RIDE_CURVE_SECS = [1, 2, 3, 5, 8, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 420, 600, 900, 1200, 1800, 2700, 3600, 5400, 7200, 10800, 14400];

/**
 * Best average power over each duration, on a 1-second grid. A sample holds
 * until the next one, a gap longer than 10 s counts as 0 W (stopped).
 */
export function meanMaxPower(
  timeSecs: number[],
  watts: (number | null)[],
  durations: number[] = RIDE_CURVE_SECS
): { secs: number; watts: number }[] {
  const n = Math.min(timeSecs.length, watts.length);
  if (n < 2) return [];
  const t0 = timeSecs[0];
  const total = Math.round(timeSecs[n - 1] - t0) + 1;
  if (total < 2 || total > 24 * 3600) return [];
  const grid = new Float64Array(total);
  for (let i = 0; i < n; i++) {
    const w = watts[i];
    if (w === null || !Number.isFinite(w) || w < 0) continue;
    const from = Math.round(timeSecs[i] - t0);
    const next = i + 1 < n ? Math.round(timeSecs[i + 1] - t0) : from + 1;
    const to = Math.min(total, next - from > 10 ? from + 1 : next);
    for (let s = Math.max(0, from); s < to; s++) grid[s] = w;
  }
  const prefix = new Float64Array(total + 1);
  for (let s = 0; s < total; s++) prefix[s + 1] = prefix[s] + grid[s];
  const out: { secs: number; watts: number }[] = [];
  for (const secs of durations) {
    if (secs > total) break;
    let best = 0;
    for (let s = secs; s <= total; s++) {
      const avg = (prefix[s] - prefix[s - secs]) / secs;
      if (avg > best) best = avg;
    }
    if (best > 0) out.push({ secs, watts: Math.round(best) });
  }
  return out;
}

/** Normalized power: 30 s rolling average, to the 4th power, averaged, 4th root. */
export function normalizedPower(timeSecs: number[], watts: (number | null)[]): number | null {
  const n = Math.min(timeSecs.length, watts.length);
  if (n < 30) return null;
  const t0 = timeSecs[0];
  const total = Math.round(timeSecs[n - 1] - t0) + 1;
  if (total < 60) return null;
  const grid = new Float64Array(total);
  for (let i = 0; i < n; i++) {
    const w = watts[i];
    if (w === null || !Number.isFinite(w)) continue;
    const from = Math.round(timeSecs[i] - t0);
    const next = i + 1 < n ? Math.round(timeSecs[i + 1] - t0) : from + 1;
    const to = Math.min(total, next - from > 10 ? from + 1 : next);
    for (let s = Math.max(0, from); s < to; s++) grid[s] = w;
  }
  let sum = 0;
  let acc = 0;
  let count = 0;
  for (let s = 0; s < total; s++) {
    sum += grid[s];
    if (s >= 30) sum -= grid[s - 30];
    if (s >= 29) {
      acc += (sum / 30) ** 4;
      count++;
    }
  }
  return count > 0 ? (acc / count) ** 0.25 : null;
}

// ---------------------------------------------------------------------------
// One ride: distance, gradient and climbs
// ---------------------------------------------------------------------------

/** Distance from the start at every sample, in metres: GPS when present, else speed (km/h). */
export function cumulativeDistance(
  timeSecs: number[],
  latlng: ([number, number] | null)[] | null | undefined,
  speedKmh: (number | null)[] | null | undefined
): number[] | null {
  const n = timeSecs.length;
  if (latlng && latlng.length === n && latlng.filter(Boolean).length > n * 0.5) {
    const out = new Array<number>(n).fill(0);
    let prev: [number, number] | null = null;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const p = latlng[i];
      if (p && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
        if (prev) {
          const step = distanceMeters(prev, p);
          const dt = Math.max(1, timeSecs[i] - (timeSecs[i - 1] ?? timeSecs[i]));
          // A jump faster than 120 km/h is a GPS glitch.
          if (step / dt < 33) sum += step;
        }
        prev = p;
      }
      out[i] = sum;
    }
    return sum > 0 ? out : null;
  }
  if (speedKmh && speedKmh.length === n) {
    const out = new Array<number>(n).fill(0);
    let sum = 0;
    for (let i = 1; i < n; i++) {
      const v = speedKmh[i];
      const dt = timeSecs[i] - timeSecs[i - 1];
      if (v !== null && Number.isFinite(v) && dt > 0 && dt < 30) sum += (v / 3.6) * dt;
      out[i] = sum;
    }
    return sum > 0 ? out : null;
  }
  return null;
}

export interface ProfilePoint {
  /** Sample index at this point. */
  index: number;
  distanceM: number;
  altitude: number;
  /** Gradient, %, of the step that ends here. */
  grade: number;
}

/**
 * The altitude every `stepM` metres, smoothed, with the gradient of each step.
 * Needs at least two steps of distance and altitude.
 */
export function elevationProfile(
  distance: number[],
  altitude: (number | null)[],
  stepM = 50
): ProfilePoint[] {
  const n = Math.min(distance.length, altitude.length);
  const raw: ProfilePoint[] = [];
  let nextAt = 0;
  for (let i = 0; i < n; i++) {
    const alt = altitude[i];
    if (alt === null || !Number.isFinite(alt)) continue;
    if (distance[i] >= nextAt) {
      raw.push({ index: i, distanceM: distance[i], altitude: alt, grade: 0 });
      nextAt = distance[i] + stepM;
    }
  }
  if (raw.length < 3) return [];
  // Altimeters jump by a metre or two: average over five points (about 250 m).
  const smooth = raw.map((p, i) => {
    const window = raw.slice(Math.max(0, i - 2), i + 3);
    return { ...p, altitude: window.reduce((a, q) => a + q.altitude, 0) / window.length };
  });
  for (let i = 1; i < smooth.length; i++) {
    const dx = smooth[i].distanceM - smooth[i - 1].distanceM;
    smooth[i].grade = dx > 0 ? ((smooth[i].altitude - smooth[i - 1].altitude) / dx) * 100 : 0;
  }
  smooth[0].grade = smooth[1].grade;
  return smooth;
}

export interface Climb {
  startIndex: number;
  endIndex: number;
  startDistanceM: number;
  lengthM: number;
  gainM: number;
  avgGrade: number;
  /** Steepest 200 m, %. */
  maxGrade: number;
  durationSecs: number;
  /** Metres climbed per hour. */
  vam: number;
}

/**
 * The climbs of a ride: stretches that keep going up (a dip of up to 10 m, or a
 * fifth of what was gained, does not end them), at least 500 m long, 25 m of
 * gain and 3% on average.
 */
export function detectClimbs(profile: ProfilePoint[], timeSecs: number[]): Climb[] {
  const climbs: Climb[] = [];
  let i = 0;
  while (i < profile.length - 1) {
    // Start at a low point that goes up next.
    if (profile[i + 1].altitude <= profile[i].altitude) {
      i++;
      continue;
    }
    let start = i;
    let top = i;
    for (let j = i + 1; j < profile.length; j++) {
      if (profile[j].altitude > profile[top].altitude) top = j;
      const gained = profile[top].altitude - profile[start].altitude;
      const drop = profile[top].altitude - profile[j].altitude;
      // A real dip, or a kilometre without getting higher (a plateau between two climbs), ends it.
      if (drop > Math.max(10, gained * 0.2) || profile[j].distanceM - profile[top].distanceM > 1000) break;
    }
    // A long false flat before the climb is not part of it: start where it gets to 2%.
    while (start < top) {
      let m = start;
      while (m < top && profile[m].distanceM - profile[start].distanceM < 200) m++;
      const dx = profile[m].distanceM - profile[start].distanceM;
      if (dx > 0 && ((profile[m].altitude - profile[start].altitude) / dx) * 100 >= 2) break;
      start++;
    }
    const a = profile[start];
    const b = profile[top];
    const lengthM = b.distanceM - a.distanceM;
    const gainM = b.altitude - a.altitude;
    if (lengthM >= 500 && gainM >= 25 && (gainM / lengthM) * 100 >= 3) {
      let maxGrade = 0;
      for (let k = start; k <= top; k++) {
        let m = k;
        while (m < top && profile[m].distanceM - profile[k].distanceM < 200) m++;
        const dx = profile[m].distanceM - profile[k].distanceM;
        if (dx >= 150) maxGrade = Math.max(maxGrade, ((profile[m].altitude - profile[k].altitude) / dx) * 100);
      }
      const durationSecs = Math.max(1, (timeSecs[b.index] ?? 0) - (timeSecs[a.index] ?? 0));
      climbs.push({
        startIndex: a.index,
        endIndex: b.index,
        startDistanceM: a.distanceM,
        lengthM,
        gainM,
        avgGrade: (gainM / lengthM) * 100,
        maxGrade: Math.max(maxGrade, (gainM / lengthM) * 100),
        durationSecs,
        vam: (gainM / durationSecs) * 3600,
      });
      i = top;
    } else {
      i++;
    }
  }
  return climbs;
}

/** Colour of a gradient, from flat to very steep (descents grey). */
export function gradeColor(grade: number): string {
  if (grade < -1) return '#64748B';
  if (grade < 3) return '#6DD58C';
  if (grade < 6) return '#FACC15';
  if (grade < 9) return '#FB923C';
  if (grade < 12) return '#F87171';
  return '#C084FC';
}

export const GRADE_BANDS = [
  { label: '< 3%', color: '#6DD58C' },
  { label: '3-6%', color: '#FACC15' },
  { label: '6-9%', color: '#FB923C' },
  { label: '9-12%', color: '#F87171' },
  { label: '> 12%', color: '#C084FC' },
];

// ---------------------------------------------------------------------------
// One ride: cadence
// ---------------------------------------------------------------------------

export interface CadenceBand {
  from: number;
  to: number;
  secs: number;
}

/** Time pedalling in each 10 rpm band, and time coasting (cadence 0 while moving). */
export function cadenceDistribution(
  timeSecs: number[],
  cadence: (number | null)[]
): { bands: CadenceBand[]; coastingSecs: number; pedallingSecs: number } {
  const bands: CadenceBand[] = [];
  for (let from = 40; from < 130; from += 10) bands.push({ from, to: from + 10, secs: 0 });
  let coastingSecs = 0;
  let pedallingSecs = 0;
  const n = Math.min(timeSecs.length, cadence.length);
  for (let i = 1; i < n; i++) {
    const dt = timeSecs[i] - timeSecs[i - 1];
    if (!(dt > 0 && dt <= 10)) continue;
    const c = cadence[i];
    if (c === null || !Number.isFinite(c)) continue;
    if (c < 20) {
      coastingSecs += dt;
      continue;
    }
    pedallingSecs += dt;
    const k = Math.min(bands.length - 1, Math.max(0, Math.floor((c - 40) / 10)));
    bands[k].secs += dt;
  }
  return { bands, coastingSecs, pedallingSecs };
}

/** Whole days from day a to day b ("YYYY-MM-DD"). */
export const daysBetween = (a: string, b: string) =>
  Math.round((new Date(`${b}T00:00:00`).getTime() - new Date(`${a}T00:00:00`).getTime()) / DAY_MS);
