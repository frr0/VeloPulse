import type { Athlete, SportSettings, Wellness } from '../types/intervals';

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
};

/** The cycling settings of an athlete: the ones for Ride, or the first ones. */
export function rideSettings(settings: SportSettings[] | undefined): SportSettings | null {
  if (!Array.isArray(settings) || settings.length === 0) return null;
  return settings.find((s) => s.types?.includes('Ride')) ?? settings[0];
}

/**
 * The athlete as Intervals.icu sends it, with the profile values where the app
 * reads them. Intervals.icu keeps the resting HR in `icu_resting_hr`, the
 * weight also in `icu_weight`, and FTP and max HR in the settings of each sport.
 */
export function normalizeAthlete(raw: Athlete & Record<string, unknown>): Athlete {
  const ride = rideSettings(raw.sportSettings);
  return {
    ...raw,
    weight: num(raw.weight) ?? num(raw.icu_weight) ?? undefined,
    restingHR: num(raw.restingHR) ?? num(raw.icu_resting_hr) ?? undefined,
    maxHR: num(raw.maxHR) ?? num(ride?.max_hr) ?? undefined,
    ftp: num(raw.ftp) ?? num(ride?.ftp) ?? undefined,
  };
}

/** The most recent day with a value, scanning back from the last day. */
export function latestValue(
  wellness: Wellness[],
  pick: (w: Wellness) => unknown
): { value: number; day: string } | null {
  let best: { value: number; day: string } | null = null;
  for (const w of wellness) {
    const value = num(pick(w));
    if (value !== null && w.id && (!best || w.id > best.day)) best = { value, day: w.id };
  }
  return best;
}

/** eFTP of the last day Intervals.icu estimated it (cycling first). */
export function latestEftp(wellness: Wellness[]) {
  return latestValue(wellness, (w) => {
    const list = Array.isArray(w.sportInfo) ? w.sportInfo : [];
    return (list.find((s) => s.type === 'Ride' && num(s.eftp) !== null) ?? list.find((s) => num(s.eftp) !== null))?.eftp;
  });
}

export interface ProfileValues {
  ftp: number | null;
  maxHR: number | null;
  restingHR: number | null;
  weight: number | null;
  /** Kept from the last day a device sent it: watches do not measure it every day. */
  vo2max: { value: number; day: string | null } | null;
}

/**
 * The values of the profile from the connected service, completed with the
 * latest daily data: resting HR and weight of the last day that has them, and
 * the last VO2 max (it stays until a new one arrives).
 */
export function profileValues(athlete: Athlete | null, wellness: Wellness[]): ProfileValues {
  const vo2 = latestValue(wellness, (w) => w.vo2max);
  const athleteVo2 = num(athlete?.vo2max);
  return {
    ftp: num(athlete?.ftp),
    maxHR: num(athlete?.maxHR),
    restingHR: num(athlete?.restingHR) ?? latestValue(wellness, (w) => w.restingHR)?.value ?? null,
    weight: latestValue(wellness, (w) => w.weight)?.value ?? num(athlete?.weight),
    vo2max: vo2 ?? (athleteVo2 !== null ? { value: athleteVo2, day: null } : null),
  };
}
