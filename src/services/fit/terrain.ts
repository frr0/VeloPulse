/**
 * Elevation of the virtual worlds. It gives the altitude written in the ride's
 * track and the road grade that, in free ride, sets the trainer's resistance
 * and the virtual speed. The profile is the one of the road drawn in 3D
 * (worldShapes.ts).
 */
import { worldShape, type VirtualWorldId } from './worldShapes';

/** [distance along the loop in meters, altitude in meters]; first and last altitude match. */
type ElevationProfile = [number, number][];

function profileOf(world: VirtualWorldId): ElevationProfile {
  return worldShape(world).profile;
}

/** Half the stretch of road the grade is measured on, so it ramps instead of jumping. */
const GRADE_HALF_WINDOW_METERS = 25;

export interface TerrainSampler {
  /** Length of one lap, in meters. */
  loopMeters: number;
  /** Altitude in meters at a distance ridden; laps repeat. */
  altitudeAt: (distanceMeters: number) => number;
  /** Road grade in percent at a distance ridden, rounded to 0.1. */
  gradeAt: (distanceMeters: number) => number;
}

/**
 * Builds the terrain of a world. The profile is stretched to `loopMeters`, the
 * length of the GPS loop, so the altitude matches the place on the map.
 */
export function buildTerrainSampler(world: VirtualWorldId, loopMeters: number): TerrainSampler {
  const profile = profileOf(world);
  const scale = loopMeters / profile[profile.length - 1][0];
  const dist = profile.map(([d]) => d * scale);
  const alt = profile.map(([, a]) => a);

  const altitudeAt = (distanceMeters: number): number => {
    const d = ((distanceMeters % loopMeters) + loopMeters) % loopMeters;
    let i = 0;
    let hi = dist.length - 2;
    while (i < hi) {
      const mid = (i + hi + 1) >> 1;
      if (dist[mid] <= d) i = mid;
      else hi = mid - 1;
    }
    const frac = (d - dist[i]) / Math.max(0.001, dist[i + 1] - dist[i]);
    return alt[i] + (alt[i + 1] - alt[i]) * frac;
  };

  const gradeAt = (distanceMeters: number): number => {
    const rise =
      altitudeAt(distanceMeters + GRADE_HALF_WINDOW_METERS) -
      altitudeAt(distanceMeters - GRADE_HALF_WINDOW_METERS);
    const grade = (rise / (2 * GRADE_HALF_WINDOW_METERS)) * 100;
    return Math.round(grade * 10) / 10 || 0;
  };

  return { loopMeters, altitudeAt, gradeAt };
}
