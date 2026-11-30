import { describe, expect, it } from 'vitest';
import { latestEftp, normalizeAthlete, profileValues } from '../athleteProfile';
import type { Athlete, Wellness } from '../../types/intervals';

describe('normalizeAthlete', () => {
  it('reads the Intervals.icu fields', () => {
    const raw = {
      id: 'i1',
      name: 'A',
      icu_weight: 71.5,
      icu_resting_hr: 47,
      sportSettings: [
        { types: ['Run'], ftp: 0, max_hr: 195 },
        { types: ['Ride', 'VirtualRide'], ftp: 287, max_hr: 188 },
      ],
    } as unknown as Athlete & Record<string, unknown>;
    expect(normalizeAthlete(raw)).toMatchObject({ weight: 71.5, restingHR: 47, ftp: 287, maxHR: 188 });
  });

  it('keeps values already set', () => {
    const raw = { id: '1', name: 'A', ftp: 250, weight: 70, sportSettings: [{ types: ['Ride'], ftp: 300 }] } as Athlete &
      Record<string, unknown>;
    expect(normalizeAthlete(raw)).toMatchObject({ ftp: 250, weight: 70 });
  });
});

describe('profileValues', () => {
  const wellness = [
    { id: '2026-11-01', vo2max: 54, weight: 72, restingHR: 48 },
    { id: '2026-11-10', vo2max: 55, weight: 71 },
    { id: '2026-11-20', weight: 70.4 },
    { id: '2026-11-21', sportInfo: [{ type: 'Ride', eftp: 291 }] },
  ] as Wellness[];

  it('keeps the last VO2 max until a new one arrives', () => {
    expect(profileValues(null, wellness).vo2max).toEqual({ value: 55, day: '2026-11-10' });
    expect(profileValues({ id: '1', name: 'A', vo2max: 50 }, []).vo2max).toEqual({ value: 50, day: null });
  });

  it('completes the profile with the latest daily values', () => {
    const v = profileValues({ id: '1', name: 'A', ftp: 280 }, wellness);
    expect(v).toMatchObject({ ftp: 280, maxHR: null, restingHR: 48, weight: 70.4 });
  });

  it('finds the latest eFTP', () => {
    expect(latestEftp(wellness)).toEqual({ value: 291, day: '2026-11-21' });
  });
});
