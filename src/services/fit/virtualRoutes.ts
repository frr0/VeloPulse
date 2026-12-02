/**
 * Routes of the virtual worlds, without the FIT SDK: recording a session needs
 * them, and should not load the SDK, which only exporting a .FIT file uses.
 */
export type { VirtualWorldId } from './worldShapes';

import { buildTerrainSampler, TerrainSampler } from './terrain';
import { worldTrack, type VirtualWorldId } from './worldShapes';

const DEG_TO_SEMICIRCLES = 2147483648 / 180;

/**
 * Closed-loop GPS track [lat, lon] of each world, embedded in exported .FIT files
 * (recognized by Intervals.icu, Strava, Garmin Connect as Virtual Cycling); the
 * altitude comes from the world's profile in terrain.ts.
 */
function routePoints(world: VirtualWorldId): [number, number][] {
  return worldTrack(world);
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Elevation and road grade of the world's loop, by distance ridden. */
export function buildWorldTerrain(world: VirtualWorldId): TerrainSampler {
  return buildTerrainSampler(world, routeCumulativeMeters(world).totalLen);
}

function routeCumulativeMeters(world: VirtualWorldId) {
  const pts = routePoints(world);
  const cumDist: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const d = haversineMeters(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    cumDist.push(cumDist[i - 1] + d);
  }
  return { pts, cumDist, totalLen: Math.max(1, cumDist[cumDist.length - 1]) };
}

export function buildRouteSampler(world: VirtualWorldId) {
  const { pts, cumDist, totalLen } = routeCumulativeMeters(world);
  const terrain = buildTerrainSampler(world, totalLen);

  return (
    distanceMeters: number
  ): { lat: number; lon: number; latSemi: number; lonSemi: number; altitude: number } => {
    const d = ((distanceMeters % totalLen) + totalLen) % totalLen;
    // Last point at or before d (binary search: tracks have hundreds of points).
    let lo = 0;
    let hi = cumDist.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (cumDist[mid] <= d) lo = mid;
      else hi = mid - 1;
    }
    const idx = lo;
    const segLen = Math.max(0.001, cumDist[idx + 1] - cumDist[idx]);
    const frac = (d - cumDist[idx]) / segLen;
    const lat = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * frac;
    const lon = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * frac;
    const alt = terrain.altitudeAt(distanceMeters);

    return {
      lat,
      lon,
      latSemi: Math.round(lat * DEG_TO_SEMICIRCLES),
      lonSemi: Math.round(lon * DEG_TO_SEMICIRCLES),
      altitude: Number(alt.toFixed(1)),
    };
  };
}
