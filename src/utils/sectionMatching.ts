/**
 * Saved sections: a stretch of road picked on an activity's charts, then looked
 * up in every other activity to time each pass over it.
 *
 * Pure geometry, no I/O: the tests drive it with hand-made tracks.
 */

export type LatLng = [number, number];

const EARTH_RADIUS_M = 6371000;
const toRad = (deg: number) => (deg * Math.PI) / 180;

export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathLength(points: LatLng[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distanceMeters(points[i - 1], points[i]);
  return total;
}

/** Keeps a point every `stepM` metres along the path (plus the last one). */
export function resamplePath(points: LatLng[], stepM: number): LatLng[] {
  if (points.length < 2) return points.slice();
  const out: LatLng[] = [points[0]];
  let sinceLast = 0;
  for (let i = 1; i < points.length; i++) {
    sinceLast += distanceMeters(points[i - 1], points[i]);
    if (sinceLast >= stepM) {
      out.push(points[i]);
      sinceLast = 0;
    }
  }
  const last = points[points.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/** The shape stored for a section: about one point every 25 m, at most 400. */
export function sectionShape(points: LatLng[]): { points: LatLng[]; distanceM: number } {
  const clean = points.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const distanceM = pathLength(clean);
  const step = Math.max(25, distanceM / 400);
  const shape = resamplePath(clean, step).map(
    ([lat, lng]) => [Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6] as LatLng
  );
  return { points: shape, distanceM };
}

export interface SectionEffort {
  /** Seconds from the start of the activity to the start of the pass. */
  startSec: number;
  /** Time to ride the section, in seconds (stops included, as on a stopwatch). */
  durationSecs: number;
}

/** How close a track must pass to the start and to the end, in metres. */
const ENDPOINT_RADIUS_M = 40;
/** How far from the section any of its points may be, in metres. */
const CORRIDOR_M = 60;

/**
 * Every pass over the section in one track. The track must cross near the start,
 * then near the end, without straying from the section in between and covering
 * about the same distance (a lap of something else does not count).
 */
export function findSectionEfforts(
  section: { points: LatLng[]; distanceM: number },
  track: (LatLng | null)[],
  timeSecs: number[]
): SectionEffort[] {
  const shape = section.points;
  if (shape.length < 2 || track.length < 2 || timeSecs.length !== track.length) return [];
  const start = shape[0];
  const end = shape[shape.length - 1];
  // A handful of check points along the section, start and end excluded.
  const checks: LatLng[] = [];
  const checkCount = Math.min(20, shape.length - 2);
  for (let c = 1; c <= checkCount; c++) {
    checks.push(shape[Math.round((c * (shape.length - 1)) / (checkCount + 1))]);
  }

  // Distance covered up to each sample, to compare with the section's length.
  const along: number[] = new Array(track.length).fill(0);
  let lastPoint: LatLng | null = null;
  for (let i = 0; i < track.length; i++) {
    const p = track[i];
    along[i] = i > 0 ? along[i - 1] : 0;
    if (p) {
      if (lastPoint) along[i] += distanceMeters(lastPoint, p);
      lastPoint = p;
    }
  }

  const efforts: SectionEffort[] = [];
  let i = 0;
  while (i < track.length) {
    const p = track[i];
    if (!p || distanceMeters(p, start) > ENDPOINT_RADIUS_M) {
      i++;
      continue;
    }
    // The closest sample of this approach to the start.
    let startIdx = i;
    let best = distanceMeters(p, start);
    let k = i + 1;
    while (k < track.length) {
      const q = track[k];
      if (!q) {
        k++;
        continue;
      }
      const d = distanceMeters(q, start);
      if (d > ENDPOINT_RADIUS_M) break;
      if (d < best) {
        best = d;
        startIdx = k;
      }
      k++;
    }

    // Then the closest sample to the end, before covering far more than the section.
    const maxAlong = along[startIdx] + section.distanceM * 1.5 + 200;
    let endIdx = -1;
    let endBest = Infinity;
    for (let j = startIdx + 1; j < track.length && along[j] <= maxAlong; j++) {
      const q = track[j];
      if (!q) continue;
      const d = distanceMeters(q, end);
      if (d <= ENDPOINT_RADIUS_M && d < endBest) {
        endBest = d;
        endIdx = j;
      } else if (endIdx >= 0 && d > ENDPOINT_RADIUS_M) {
        break;
      }
    }

    if (endIdx > startIdx && followsSection(track, startIdx, endIdx, checks)) {
      const covered = along[endIdx] - along[startIdx];
      if (covered >= section.distanceM * 0.8 && covered <= section.distanceM * 1.25 + 100) {
        efforts.push({
          startSec: timeSecs[startIdx],
          durationSecs: Math.max(0, timeSecs[endIdx] - timeSecs[startIdx]),
        });
        i = endIdx + 1;
        continue;
      }
    }
    i = k;
  }
  return efforts;
}

/** Each check point, in order, has a track sample near it between the two indexes. */
function followsSection(track: (LatLng | null)[], from: number, to: number, checks: LatLng[]): boolean {
  let cursor = from;
  for (const check of checks) {
    let found = false;
    for (let j = cursor; j <= to; j++) {
      const q = track[j];
      if (q && distanceMeters(q, check) <= CORRIDOR_M) {
        cursor = j;
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

/** Cheap check on a coarse route: does it pass near both ends of the section? */
export function routeMayContain(route: LatLng[], section: { points: LatLng[] }, slackM = 400): boolean {
  const start = section.points[0];
  const end = section.points[section.points.length - 1];
  return (
    route.some((p) => distanceMeters(p, start) <= slackM) && route.some((p) => distanceMeters(p, end) <= slackM)
  );
}
