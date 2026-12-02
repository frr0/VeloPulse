import { describe, expect, it } from 'vitest';
import { buildWorldTerrain, buildRouteSampler } from '../../services/fit/virtualRoutes';
import type { VirtualWorldId } from '../../services/fit/virtualRoutes';

const WORLDS: VirtualWorldId[] = ['valley', 'newyork', 'paris', 'iseran', 'ventoux', 'flanders'];

function stats(world: VirtualWorldId) {
  const terrain = buildWorldTerrain(world);
  let max = -Infinity;
  let climb = 0;
  let top = -Infinity;
  let prev = terrain.altitudeAt(0);
  for (let d = 0; d <= terrain.loopMeters; d += 10) {
    max = Math.max(max, terrain.gradeAt(d));
    const alt = terrain.altitudeAt(d);
    if (alt > prev) climb += alt - prev;
    top = Math.max(top, alt);
    prev = alt;
  }
  return { max, climb, top, km: terrain.loopMeters / 1000 };
}

describe('virtual world terrain', () => {
  it.each(WORLDS)('%s: a lap ends at the altitude it started from', (world) => {
    const terrain = buildWorldTerrain(world);
    expect(terrain.altitudeAt(terrain.loopMeters)).toBeCloseTo(terrain.altitudeAt(0), 5);
    expect(terrain.altitudeAt(terrain.loopMeters + 300)).toBeCloseTo(terrain.altitudeAt(300), 5);
  });

  it.each(WORLDS)('%s: the grade ramps instead of jumping', (world) => {
    const terrain = buildWorldTerrain(world);
    for (let d = 0; d < terrain.loopMeters; d += 1) {
      expect(Math.abs(terrain.gradeAt(d + 1) - terrain.gradeAt(d))).toBeLessThanOrEqual(0.6);
    }
  });

  it('cities are gentle, with short ramps only', () => {
    for (const world of ['newyork', 'paris'] as const) {
      const s = stats(world);
      expect(s.max).toBeLessThan(7);
      expect(s.climb / s.km).toBeLessThan(15);
    }
  });

  it('the mountains climb as the real roads do', () => {
    const valley = stats('valley');
    expect(valley.max).toBeGreaterThanOrEqual(9);
    expect(valley.climb).toBeGreaterThan(150);

    // Val d'Isère (1850 m) to the Col de l'Iseran (2764 m) and back.
    const iseran = stats('iseran');
    expect(iseran.top).toBeGreaterThan(2700);
    expect(iseran.climb).toBeGreaterThan(850);

    // Bédoin (~300 m) to the summit (1909 m), down to Malaucène, back to Bédoin.
    const ventoux = stats('ventoux');
    expect(ventoux.top).toBeGreaterThan(1850);
    expect(ventoux.climb).toBeGreaterThan(1600);
  });

  it('Flanders has short, very steep walls', () => {
    const flanders = stats('flanders');
    expect(flanders.max).toBeGreaterThanOrEqual(14);
    expect(flanders.top).toBeLessThan(150);
  });

  it('writes the terrain altitude in the GPS track', () => {
    const terrain = buildWorldTerrain('valley');
    const sample = buildRouteSampler('valley');
    expect(sample(2500).altitude).toBeCloseTo(terrain.altitudeAt(2500), 1);
  });
});
