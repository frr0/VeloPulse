import { describe, expect, it } from 'vitest';
import {
  distanceMeters,
  findSectionEfforts,
  LatLng,
  routeMayContain,
  sectionShape,
} from '../sectionMatching';

// About 11.1 m per 0.0001 degree of latitude.
const north = (from: LatLng, metres: number): LatLng => [from[0] + metres / 111195, from[1]];
const east = (from: LatLng, metres: number): LatLng => [
  from[0],
  from[1] + metres / (111195 * Math.cos((from[0] * Math.PI) / 180)),
];

/** A straight line north, one sample every `step` metres. */
function line(from: LatLng, metres: number, step = 10): LatLng[] {
  const out: LatLng[] = [];
  for (let m = 0; m <= metres; m += step) out.push(north(from, m));
  return out;
}

const origin: LatLng = [45.5, 11.0];

describe('sectionShape', () => {
  it('measures and thins the selected points', () => {
    const { points, distanceM } = sectionShape(line(origin, 1000, 2));
    expect(distanceM).toBeGreaterThan(990);
    expect(distanceM).toBeLessThan(1010);
    expect(points.length).toBeLessThan(60);
    expect(distanceMeters(points[points.length - 1], north(origin, 1000))).toBeLessThan(1);
  });
});

describe('findSectionEfforts', () => {
  const section = sectionShape(line(north(origin, 500), 1000));

  it('times a ride that goes over the section', () => {
    const track = line(origin, 2000); // 10 m per sample
    const time = track.map((_, i) => i * 2); // 5 m/s
    const efforts = findSectionEfforts(section, track, time);
    expect(efforts).toHaveLength(1);
    expect(efforts[0].startSec).toBeCloseTo(100, -1);
    expect(efforts[0].durationSecs).toBeCloseTo(200, -1);
  });

  it('finds every lap', () => {
    const lap = line(origin, 2000);
    const back = [...lap].reverse();
    const track = [...lap, ...back, ...lap];
    const time = track.map((_, i) => i);
    expect(findSectionEfforts(section, track, time)).toHaveLength(2);
  });

  it('ignores the section ridden the other way', () => {
    const track = line(origin, 2000).reverse();
    expect(findSectionEfforts(section, track, track.map((_, i) => i))).toHaveLength(0);
  });

  it('ignores a ride that only touches both ends by another road', () => {
    const start = north(origin, 500);
    const detour: LatLng[] = [
      ...line(origin, 500),
      ...Array.from({ length: 50 }, (_, i) => east(start, i * 10)),
      ...Array.from({ length: 100 }, (_, i) => north(east(start, 500), i * 10)),
      ...Array.from({ length: 51 }, (_, i) => east(north(start, 1000), 500 - i * 10)),
    ];
    expect(findSectionEfforts(section, detour, detour.map((_, i) => i))).toHaveLength(0);
  });

  it('finds a pass recorded with sparse points (smart recording)', () => {
    // One point every 100 m, none of them within 40 m of either end.
    const track = line(north(origin, 50), 1900, 100);
    const time = track.map((_, i) => i * 10); // 10 m/s
    const efforts = findSectionEfforts(section, track, time);
    expect(efforts).toHaveLength(1);
    expect(efforts[0].startSec).toBeCloseTo(45, 0);
    expect(efforts[0].durationSecs).toBeCloseTo(100, 0);
  });

  it('skips samples without GPS', () => {
    const track: (LatLng | null)[] = line(origin, 2000);
    track[80] = null;
    track[81] = null;
    expect(findSectionEfforts(section, track, track.map((_, i) => i))).toHaveLength(1);
  });
});

describe('routeMayContain', () => {
  it('needs both ends near the coarse route', () => {
    const section = sectionShape(line(origin, 1000));
    expect(routeMayContain(line(origin, 3000, 200), section)).toBe(true);
    expect(routeMayContain(line(north(origin, 5000), 3000, 200), section)).toBe(false);
  });

  it('matches a coarse summary polyline whose vertices are far apart', () => {
    const section = sectionShape(line(north(origin, 800), 400));
    // Two vertices 3 km apart: neither vertex is within 500 m of the section,
    // but the segment between them runs right through it.
    const coarseRoute: LatLng[] = [origin, north(origin, 3000)];
    expect(routeMayContain(coarseRoute, section)).toBe(true);
  });
});
