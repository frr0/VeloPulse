import { describe, expect, it } from 'vitest';
import { buildWorldTerrain, buildRouteSampler } from '../../services/fit/virtualRoutes';
import { VIRTUAL_WORLDS, worldShape, type VirtualWorldId } from '../../services/fit/worldShapes';

const WORLDS: VirtualWorldId[] = VIRTUAL_WORLDS;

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

  it('each world has its character: flat coast, gentle city, rolling valley, a real climb in the Alps', () => {
    const coast = stats('coast');
    const city = stats('city');
    const valley = stats('valley');
    const alps = stats('alps');
    expect(coast.max).toBeLessThanOrEqual(2.1);
    expect(city.max).toBeLessThanOrEqual(3.6);
    expect(stats('paris').max).toBeLessThanOrEqual(2.6);
    expect(valley.max).toBeGreaterThan(4.5);
    expect(valley.max).toBeLessThanOrEqual(6.1);
    expect(alps.max).toBeGreaterThan(8);
    expect(alps.max).toBeLessThanOrEqual(9.1);
    expect(alps.climb).toBeGreaterThan(100);
    expect(alps.climb).toBeGreaterThan(2.5 * valley.climb);
    // Cyclocross: short, steep ramps on a short lap.
    const cross = stats('cross');
    expect(cross.max).toBeGreaterThan(10);
    expect(cross.max).toBeLessThanOrEqual(12.1);
    expect(cross.km).toBeLessThan(3);
  });

  it.each(WORLDS)('%s: the GPS loop is as long as the road drawn in 3D', (world) => {
    const shape = worldShape(world);
    const terrain = buildWorldTerrain(world);
    expect(Math.abs(terrain.loopMeters - shape.loopMeters) / shape.loopMeters).toBeLessThan(0.01);
    expect(shape.loopMeters).toBeGreaterThan(2000);
  });

  it('writes the terrain altitude in the GPS track', () => {
    const terrain = buildWorldTerrain('valley');
    const sample = buildRouteSampler('valley');
    expect(sample(2500).altitude).toBeCloseTo(terrain.altitudeAt(2500), 1);
  });
});
