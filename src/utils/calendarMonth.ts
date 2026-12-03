/**
 * Month calendar: the weeks of a month, and each day's sessions. A planned
 * workout that was then ridden is shown once, as the activity that carried it out.
 */
import type { Activity, CalendarEvent } from '../types/intervals';
import { POWER_ZONES_CONFIG } from './zones';

/** Planned sessions keep one neutral colour: their load is only an estimate. */
export const PLANNED_COLOR = 'rgb(var(--c-slate-200))';

/** Training load (TSS) bands, coloured like the zones from grey to purple. */
export const LOAD_BANDS = [
  { max: 30, color: POWER_ZONES_CONFIG[0].color },
  { max: 60, color: POWER_ZONES_CONFIG[1].color },
  { max: 90, color: POWER_ZONES_CONFIG[2].color },
  { max: 120, color: POWER_ZONES_CONFIG[3].color },
  { max: 160, color: POWER_ZONES_CONFIG[4].color },
  { max: 220, color: POWER_ZONES_CONFIG[5].color },
  { max: Infinity, color: POWER_ZONES_CONFIG[6].color },
] as const;

export function loadColor(load: number | undefined): string {
  const value = load && load > 0 ? load : 0;
  return (LOAD_BANDS.find((b) => value < b.max) ?? LOAD_BANDS[LOAD_BANDS.length - 1]).color;
}

export type DayEntry =
  | { kind: 'activity'; activity: Activity; planned?: CalendarEvent }
  | { kind: 'planned'; event: CalendarEvent; missed: boolean };

export const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const dayOf = (dateLocal: string | undefined) => (dateLocal || '').split('T')[0];

/** The weeks (Monday first) covering `month` (0-11) of `year`, as YYYY-MM-DD days. */
export function monthWeeks(year: number, month: number): string[][] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const weekCount = Math.ceil((offset + daysInMonth) / 7);
  return Array.from({ length: weekCount }, (_, w) =>
    Array.from({ length: 7 }, (_, k) => isoDay(new Date(year, month, 1 - offset + w * 7 + k)))
  );
}

/**
 * Workouts and races are sessions. Notes, targets, sick days, holidays and the
 * other markers of the calendar are not; an event with no category counts only
 * when it names a sport.
 */
export const isSession = (ev: CalendarEvent): boolean => {
  const category = String(ev.category ?? '');
  if (!category) return Boolean(ev.type);
  return category === 'WORKOUT' || category.startsWith('RACE');
};

function sportKind(type: string | undefined): string {
  const lower = (type || 'ride').toLowerCase();
  if (/ride|cycl|bike|velo/.test(lower)) return 'ride';
  if (/run/.test(lower)) return 'run';
  if (/swim/.test(lower)) return 'swim';
  return lower;
}

/** A workout added from the Veloberg library (see services/plannedWorkouts). */
const isLibraryWorkout = (ev: CalendarEvent): boolean => String(ev.id).startsWith('lib-');

/**
 * Whether `act` carried out the planned `ev`. A library workout is ridden in
 * Ride Studio, whose session is named after it ("<workout> • <world>"): any
 * other ride that day (a road ride, another workout) did not carry it out.
 * Other planned sessions (Intervals.icu) take an activity of the same sport,
 * as Intervals.icu does.
 */
function carriesOut(act: Activity, ev: CalendarEvent): boolean {
  if (isLibraryWorkout(ev)) {
    const name = act.name ?? '';
    return String(act.id).startsWith('vp-local-') && (name === ev.name || name.startsWith(`${ev.name} • `));
  }
  return sportKind(act.type) === sportKind(ev.type);
}

/**
 * Each day's entries in `days`. A planned session is merged into the activity
 * that carried it out on the same day (see `carriesOut`); the ones left over
 * stay planned (missed when their day is over).
 */
export function calendarEntries(
  activities: Activity[],
  events: CalendarEvent[],
  days: string[],
  today: string
): Map<string, DayEntry[]> {
  const wanted = new Set(days);
  const actsByDay = new Map<string, Activity[]>();
  for (const act of activities) {
    const day = dayOf(act.start_date_local);
    if (!wanted.has(day)) continue;
    const list = actsByDay.get(day) ?? [];
    list.push(act);
    actsByDay.set(day, list);
  }
  const plannedByDay = new Map<string, CalendarEvent[]>();
  for (const ev of events) {
    const day = dayOf(ev.start_date_local);
    if (!wanted.has(day) || !isSession(ev)) continue;
    const list = plannedByDay.get(day) ?? [];
    list.push(ev);
    plannedByDay.set(day, list);
  }

  const result = new Map<string, DayEntry[]>();
  for (const day of days) {
    const acts = [...(actsByDay.get(day) ?? [])].sort((a, b) =>
      a.start_date_local.localeCompare(b.start_date_local)
    );
    const planned = plannedByDay.get(day) ?? [];
    const pairedWith = new Map<Activity, CalendarEvent>();
    const leftover: CalendarEvent[] = [];
    for (const ev of planned) {
      const match = acts.find((a) => !pairedWith.has(a) && carriesOut(a, ev));
      if (match) pairedWith.set(match, ev);
      else leftover.push(ev);
    }
    // Marked completed by the calendar service: carried out by any activity left that day.
    const unpaired: CalendarEvent[] = [];
    for (const ev of leftover) {
      const match = ev.completed ? acts.find((a) => !pairedWith.has(a)) : undefined;
      if (match) pairedWith.set(match, ev);
      else unpaired.push(ev);
    }
    const entries: DayEntry[] = [
      ...acts.map((activity): DayEntry => ({ kind: 'activity', activity, planned: pairedWith.get(activity) })),
      ...unpaired.map((event): DayEntry => ({ kind: 'planned', event, missed: day < today && !event.completed })),
    ];
    if (entries.length > 0) result.set(day, entries);
  }
  return result;
}

/** Ids of the planned sessions, up to `today`, that an activity carried out. */
export function doneEventIds(activities: Activity[], events: CalendarEvent[], today: string): Set<string> {
  const days = [...new Set(events.map((ev) => dayOf(ev.start_date_local)))].filter((d) => d && d <= today);
  const done = new Set<string>();
  for (const entries of calendarEntries(activities, events, days, today).values()) {
    for (const e of entries) if (e.kind === 'activity' && e.planned) done.add(String(e.planned.id));
  }
  return done;
}

/** The athlete's thresholds, to estimate the load of rides that do not carry one. */
export interface LoadThresholds {
  ftp?: number;
  lthr?: number;
  maxHR?: number;
}

export type LoadSource = 'given' | 'power' | 'hr' | 'none';

/**
 * Load of an activity: the one from the service, else from power (TSS), else
 * from heart rate (hrTSS against the threshold heart rate) when there are no watts.
 */
export function activityLoad(activity: Activity, th: LoadThresholds = {}): { value: number; source: LoadSource } {
  if (activity.icu_training_load && activity.icu_training_load > 0) {
    return { value: Math.round(activity.icu_training_load), source: 'given' };
  }
  const hours = (activity.moving_time ?? activity.elapsed_time ?? 0) / 3600;
  if (hours <= 0) return { value: 0, source: 'none' };
  const watts = activity.weighted_average_watts || activity.average_watts;
  if (watts && watts > 0 && th.ftp && th.ftp > 0) {
    return { value: Math.round(hours * (watts / th.ftp) ** 2 * 100), source: 'power' };
  }
  const hr = activity.average_heartrate;
  if (hr && hr > 0) {
    const lthr = th.lthr && th.lthr > 0 ? th.lthr : th.maxHR && th.maxHR > 0 ? th.maxHR * 0.9 : 170;
    return { value: Math.round(hours * (hr / lthr) ** 2 * 100), source: 'hr' };
  }
  return { value: 0, source: 'none' };
}

/** Load of an entry: measured (or estimated) for activities, planned for the rest. */
export const entryLoad = (entry: DayEntry, th: LoadThresholds = {}): number =>
  entry.kind === 'activity' ? activityLoad(entry.activity, th).value : Math.round(entry.event.load ?? 0);
