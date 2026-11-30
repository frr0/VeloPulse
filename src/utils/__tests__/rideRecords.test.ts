import { describe, expect, it } from 'vitest';
import type { Activity } from '../../types/intervals';
import { bestTimesOverDistances, rideTotals } from '../rideRecords';
import { LatLng } from '../sectionMatching';

// Due north along a meridian: 1e-4 degrees of latitude is about 11.1 m.
const METRES_PER_STEP = 11.12;

function track(speedsMs: number[]): { points: LatLng[]; times: number[] } {
  const points: LatLng[] = [[45, 11]];
  const times = [0];
  for (const v of speedsMs) {
    const prev = points[points.length - 1];
    // One sample per second, moving v metres.
    points.push([prev[0] + (v / METRES_PER_STEP) * 1e-4, 11]);
    times.push(times.length);
  }
  return { points, times };
}

describe('bestTimesOverDistances', () => {
  it('finds the fastest window, not the first one', () => {
    // 10 km at 8 m/s, then 10 km at 12.5 m/s.
    const { points, times } = track([...Array(1250).fill(8), ...Array(800).fill(12.5)]);
    const bests = bestTimesOverDistances(points, times, [10]);
    expect(bests[10]).toBeGreaterThanOrEqual(799);
    expect(bests[10]).toBeLessThanOrEqual(802);
  });

  it('leaves out distances longer than the ride', () => {
    const { points, times } = track(Array(1500).fill(10));
    const bests = bestTimesOverDistances(points, times, [10, 20]);
    expect(bests[10]).toBeDefined();
    expect(bests[20]).toBeUndefined();
  });

  it('ignores a GPS jump', () => {
    const { points, times } = track(Array(500).fill(10));
    // A 50 km teleport in one second must not make a 10 km record.
    points.splice(250, 0, [points[249][0] + 0.45, 11]);
    times.splice(250, 0, 249.5);
    expect(bestTimesOverDistances(points, times, [10])[10]).toBeUndefined();
  });
});

describe('rideTotals', () => {
  const act = (id: string, type: string, date: string, km: number, gain: number): Activity =>
    ({ id, name: id, type, start_date_local: date, distance: km * 1000, total_elevation_gain: gain }) as Activity;

  it('picks the longest ride, the most climbing and sums each year', () => {
    const totals = rideTotals([
      act('a', 'Ride', '2025-05-01T08:00:00', 120, 900),
      act('b', 'Ride', '2025-06-01T08:00:00', 80, 2100),
      act('c', 'VirtualRide', '2026-01-10T08:00:00', 40, 300),
      act('d', 'Run', '2026-02-10T08:00:00', 300, 5000),
    ]);
    expect(totals.longest?.id).toBe('a');
    expect(totals.mostClimbing?.id).toBe('b');
    expect(totals.years).toEqual([
      { year: 2026, km: 40, rides: 1 },
      { year: 2025, km: 200, rides: 2 },
    ]);
  });
});
