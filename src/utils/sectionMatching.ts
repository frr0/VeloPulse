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

/** Closest point of the segment a-b to p: its position on the segment (0..1) and the distance in metres. */
function closestOnSegment(a: LatLng, b: LatLng, p: LatLng): { t: number; d: number } {
  // Flat projection around p: exact enough over a few hundred metres.
  const mPerDegLat = (Math.PI / 180) * EARTH_RADIUS_M;
  const mPerDegLng = mPerDegLat * Math.cos(toRad(p[0]));
  const ax = (a[1] - p[1]) * mPerDegLng;
  const ay = (a[0] - p[0]) * mPerDegLat;
  const bx = (b[1] - p[1]) * mPerDegLng;
  const by = (b[0] - p[0]) * mPerDegLat;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
  return { t, d: Math.hypot(ax + t * dx, ay + t * dy) };
}

/**
 * Every pass over the section in one track. The track must cross near the start,
 * then near the end, without straying from the section in between and covering
 * about the same distance (a lap of something else does not count).
 *
 * Distances are taken from the segments between samples, not from the samples
 * alone: a device that records a point every few seconds (smart recording) can
 * leave 50-80 m between two points and step over the start or the end.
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

  // Only the samples with a position, with their time and the distance covered.
  const pts: LatLng[] = [];
  const times: number[] = [];
  const along: number[] = [];
  for (let i = 0; i < track.length; i++) {
    const p = track[i];
    if (!p) continue;
    along.push(pts.length > 0 ? along[along.length - 1] + distanceMeters(pts[pts.length - 1], p) : 0);
    pts.push(p);
    times.push(timeSecs[i]);
  }
  const segments = pts.length - 1;
  const at = (values: number[], seg: number, t: number) => values[seg] + t * (values[seg + 1] - values[seg]);

  const efforts: SectionEffort[] = [];
  let s = 0;
  while (s < segments) {
    const hit = closestOnSegment(pts[s], pts[s + 1], start);
    if (hit.d > ENDPOINT_RADIUS_M) {
      s++;
      continue;
    }
    // The closest point of this approach to the start.
    let startSeg = s;
    let startT = hit.t;
    let best = hit.d;
    let k = s + 1;
    while (k < segments) {
      const h = closestOnSegment(pts[k], pts[k + 1], start);
      if (h.d > ENDPOINT_RADIUS_M) break;
      if (h.d < best) {
        best = h.d;
        startSeg = k;
        startT = h.t;
      }
      k++;
    }
    const startAlong = at(along, startSeg, startT);

    // Then the closest point to the end, before covering far more than the section.
    // The end is looked for past half the section, so a loop (start = end) works too.
    const minAlong = startAlong + section.distanceM * 0.5;
    const maxAlong = startAlong + section.distanceM * 1.5 + 200;
    let endSeg = -1;
    let endT = 0;
    let endBest = Infinity;
    for (let j = startSeg; j < segments && along[j] <= maxAlong; j++) {
      const h = closestOnSegment(pts[j], pts[j + 1], end);
      if (at(along, j, h.t) < minAlong) continue;
      if (h.d <= ENDPOINT_RADIUS_M) {
        if (h.d < endBest) {
          endBest = h.d;
          endSeg = j;
          endT = h.t;
        }
      } else if (endSeg >= 0) {
        break;
      }
    }

    if (endSeg >= 0 && followsSection(pts, startSeg, endSeg, checks)) {
      const covered = at(along, endSeg, endT) - startAlong;
      if (covered >= section.distanceM * 0.8 && covered <= section.distanceM * 1.25 + 100) {
        const startSec = at(times, startSeg, startT);
        efforts.push({
          startSec,
          durationSecs: Math.max(0, at(times, endSeg, endT) - startSec),
        });
        s = endSeg + 1;
        continue;
      }
    }
    s = k;
  }
  return efforts;
}

/** Each check point, in order, lies near the track between the two segments. */
function followsSection(pts: LatLng[], fromSeg: number, toSeg: number, checks: LatLng[]): boolean {
  let cursor = fromSeg;
  for (const check of checks) {
    let found = false;
    for (let j = cursor; j <= toSeg; j++) {
      if (closestOnSegment(pts[j], pts[j + 1], check).d <= CORRIDOR_M) {
        cursor = j;
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

/** Cheap check on a coarse route: does any segment pass near both ends of the section? */
export function routeMayContain(route: LatLng[], section: { points: LatLng[] }, slackM = 1000): boolean {
  if (route.length === 0 || section.points.length < 2) return false;
  const start = section.points[0];
  const end = section.points[section.points.length - 1];
  const near = (target: LatLng): boolean => {
    if (route.length === 1) return distanceMeters(route[0], target) <= slackM;
    for (let i = 0; i < route.length - 1; i++) {
      if (closestOnSegment(route[i], route[i + 1], target).d <= slackM) return true;
    }
    return false;
  };
  return near(start) && near(end);
}
