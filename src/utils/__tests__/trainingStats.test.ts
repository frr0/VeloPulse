import { describe, expect, it } from 'vitest';
import type { Activity } from '../../types/intervals';
import {
  cadenceDistribution,
  detectClimbs,
  efficiencyPoints,
  elevationProfile,
  forecastForm,
  lastWeeks,
  meanMaxPower,
  normalizedPower,
  powerZoneSecs,
  weekStartOf,
  weeklyVolume,
  weeklyZones,
} from '../trainingStats';

const act = (over: Partial<Activity>): Activity =>
  ({ id: 'a', name: 'a', type: 'Ride', start_date_local: '2026-11-25T08:00:00', ...over }) as Activity;

describe('weeks', () => {
  it('starts a week on Monday', () => {
    expect(weekStartOf('2026-11-29')).toBe('2026-11-23'); // Sunday
    expect(weekStartOf('2026-11-23')).toBe('2026-11-23'); // Monday
  });
  it('lists the last weeks, oldest first', () => {
    expect(lastWeeks(3, new Date(2026, 10, 30))).toEqual(['2026-11-16', '2026-11-23', '2026-11-30']);
  });
});

describe('weeklyVolume', () => {
  it('sums the rides of each week and leaves other sports out', () => {
    const weeks = ['2026-11-16', '2026-11-23'];
    const rows = weeklyVolume(
      [
        act({ moving_time: 3600, distance: 30000, total_elevation_gain: 400, icu_training_load: 60 }),
        act({ id: 'b', start_date_local: '2026-11-29T08:00:00', moving_time: 1800, distance: 15000 }),
        act({ id: 'c', type: 'Run', moving_time: 3600, distance: 10000 }),
        act({ id: 'd', start_date_local: '2026-01-01T08:00:00', moving_time: 3600 }),
      ],
      weeks
    );
    expect(rows[0]).toMatchObject({ hours: 0, rides: 0 });
    expect(rows[1]).toMatchObject({ hours: 1.5, km: 45, climbM: 400, load: 60, rides: 2 });
  });
});

describe('zones', () => {
  it('reads the Intervals.icu power zone entries, without sweet spot', () => {
    const secs = powerZoneSecs({
      icu_zone_times: [
        { id: 'Z1', secs: 100 },
        { id: 'Z2', secs: 200 },
        { id: 'SS', secs: 999 },
        { id: 'Z3', secs: 300 },
      ],
    });
    expect(secs).toEqual([100, 200, 300]);
    expect(powerZoneSecs({ icu_zone_times: [5, 6] })).toEqual([5, 6]);
  });
  it('adds the hours of each zone per week', () => {
    const rows = weeklyZones(
      [act({ icu_hr_zone_times: [3600, 1800] }), act({ id: 'b', icu_hr_zone_times: [0, 1800, 360] })],
      ['2026-11-23'],
      'hr'
    );
    expect(rows[0].zones).toEqual([1, 1, 0.1]);
    expect(rows[0].total).toBeCloseTo(2.1);
  });
});

describe('efficiencyPoints', () => {
  it('uses normalized power over heart rate for rides of 45 minutes or more', () => {
    const pts = efficiencyPoints([
      act({ moving_time: 3600, weighted_average_watts: 210, average_heartrate: 140, decoupling: 3.2 }),
      act({ id: 'short', moving_time: 1200, weighted_average_watts: 300, average_heartrate: 150 }),
      act({ id: 'nohr', moving_time: 3600, weighted_average_watts: 200 }),
    ]);
    expect(pts).toHaveLength(1);
    expect(pts[0].ef).toBeCloseTo(1.5);
    expect(pts[0].decoupling).toBe(3.2);
  });
});

describe('forecastForm', () => {
  it('lets fitness and fatigue decay without load, and rise with it', () => {
    const rest = forecastForm({ day: '2026-11-30', ctl: 80, atl: 100 }, new Map(), 7);
    expect(rest[0].day).toBe('2026-12-01');
    expect(rest[0].tsb).toBeCloseTo(-20);
    expect(rest[6].atl).toBeLessThan(50);
    expect(rest[6].ctl).toBeGreaterThan(65);
    const big = forecastForm({ day: '2026-11-30', ctl: 80, atl: 80 }, new Map([['2026-12-01', 300]]), 1);
    expect(big[0].atl).toBeCloseTo(109.3, 1);
  });
});

describe('meanMaxPower and normalizedPower', () => {
  it('finds the best average over each duration', () => {
    const time = Array.from({ length: 600 }, (_, i) => i);
    const watts = time.map((s) => (s >= 100 && s < 160 ? 400 : 200));
    const curve = meanMaxPower(time, watts, [1, 60, 120, 600]);
    expect(curve).toEqual([
      { secs: 1, watts: 400 },
      { secs: 60, watts: 400 },
      { secs: 120, watts: 300 },
      { secs: 600, watts: 220 },
    ]);
  });
  it('counts a long gap as stopped', () => {
    const curve = meanMaxPower([0, 1, 100, 101], [300, 300, 300, 300], [60]);
    expect(curve[0].watts).toBeLessThan(20);
  });
  it('gives steady power as its normalized power', () => {
    const time = Array.from({ length: 1200 }, (_, i) => i);
    expect(normalizedPower(time, time.map(() => 250))).toBeCloseTo(250);
  });
});

describe('climbs', () => {
  it('finds a climb with its length, gain and VAM', () => {
    // 2 km flat, 3 km at 6%, 2 km descent; 10 m/s.
    const distance: number[] = [];
    const altitude: number[] = [];
    const time: number[] = [];
    for (let m = 0; m <= 7000; m += 10) {
      distance.push(m);
      time.push(m / 10);
      altitude.push(m < 2000 ? 100 : m < 5000 ? 100 + (m - 2000) * 0.06 : 280 - (m - 5000) * 0.05);
    }
    const profile = elevationProfile(distance, altitude, 50);
    const climbs = detectClimbs(profile, time);
    expect(climbs).toHaveLength(1);
    expect(climbs[0].lengthM).toBeGreaterThan(2700);
    expect(climbs[0].lengthM).toBeLessThan(3200);
    expect(climbs[0].avgGrade).toBeGreaterThan(5);
    expect(climbs[0].avgGrade).toBeLessThan(6.5);
    expect(climbs[0].vam).toBeGreaterThan(1900);
    expect(climbs[0].vam).toBeLessThan(2300);
  });
  it('keeps two climbs apart when a plateau separates them', () => {
    // false flat 3 km at 0.5%, climb 4 km at 5%, plateau 8 km, climb 4 km at 5%.
    const distance: number[] = [];
    const altitude: number[] = [];
    for (let m = 0; m <= 19000; m += 10) {
      distance.push(m);
      altitude.push(
        m < 3000 ? m * 0.005 : m < 7000 ? 15 + (m - 3000) * 0.05 : m < 15000 ? 215 : 215 + (m - 15000) * 0.05
      );
    }
    const climbs = detectClimbs(elevationProfile(distance, altitude, 50), distance);
    expect(climbs).toHaveLength(2);
    expect(climbs[0].startDistanceM).toBeGreaterThan(2500);
    expect(climbs[0].avgGrade).toBeGreaterThan(4.3);
  });
  it('ignores a flat ride', () => {
    const distance = Array.from({ length: 500 }, (_, i) => i * 20);
    const profile = elevationProfile(distance, distance.map((_, i) => 100 + (i % 3)), 50);
    expect(detectClimbs(profile, distance)).toEqual([]);
  });
});

describe('cadenceDistribution', () => {
  it('splits pedalling by 10 rpm and counts coasting', () => {
    const time = [0, 1, 2, 3, 4, 5];
    const res = cadenceDistribution(time, [90, 92, 85, 0, 0, 101]);
    expect(res.coastingSecs).toBe(2);
    expect(res.pedallingSecs).toBe(3);
    expect(res.bands.find((b) => b.from === 90)?.secs).toBe(1);
    expect(res.bands.find((b) => b.from === 80)?.secs).toBe(1);
    expect(res.bands.find((b) => b.from === 100)?.secs).toBe(1);
  });
});
