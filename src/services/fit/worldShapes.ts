/**
 * The invented worlds of the road view. Each is a smooth closed loop defined by
 * a few sine waves, so the road has gentle curves, costs nothing to download and
 * is built in well under a millisecond.
 *
 * One shape feeds everything: the road drawn in 3D, the grade sent to the
 * trainer in free ride, and the GPS track written in exported rides.
 */
export type VirtualWorldId = 'valley' | 'alps' | 'coast' | 'city' | 'paris' | 'cross';

export const VIRTUAL_WORLDS: VirtualWorldId[] = ['valley', 'alps', 'coast', 'city', 'paris', 'cross'];

/** [harmonic, amplitude, phase in radians] */
type Wave = [number, number, number];

interface WorldSpec {
  /** Mean radius of the loop, in meters. */
  radius: number;
  /** Waves added to the radius, in meters, around the loop. */
  bends: Wave[];
  /** Waves of the altitude along the loop; their scale is set by maxGrade. */
  hills: Wave[];
  /** Steepest grade of the loop, in percent. */
  maxGrade: number;
  /** Altitude of the lowest point, in meters (written in the GPS track). */
  baseAltitude: number;
}

const SPECS: Record<VirtualWorldId, WorldSpec> = {
  // Rolling green hills: short climbs, never steep.
  valley: {
    radius: 430,
    bends: [[2, 38, 0.3], [3, 52, 1.1], [5, 16, 2.0]],
    hills: [[1, 1, 0.4], [2, 0.55, 1.9], [3, 0.35, 0.2]],
    maxGrade: 6,
    baseAltitude: 420,
  },
  // One long climb to a pass and the descent on the other side.
  alps: {
    radius: 860,
    bends: [[2, 90, 0.9], [3, 60, 0.1], [4, 30, 2.4], [7, 12, 1.0]],
    hills: [[1, 1, 0], [2, 0.22, 1.6]],
    maxGrade: 9,
    baseAltitude: 1450,
  },
  // Flat road by the sea.
  coast: {
    radius: 460,
    bends: [[2, 30, 1.4], [3, 44, 0.5], [6, 8, 0.0]],
    hills: [[2, 1, 0.7], [5, 0.3, 1.2]],
    maxGrade: 2,
    baseAltitude: 4,
  },
  // City blocks with a couple of gentle rises.
  city: {
    radius: 400,
    bends: [[4, 30, 0.0], [2, 26, 1.57]],
    hills: [[2, 1, 0.3], [3, 0.4, 2.2]],
    maxGrade: 3.5,
    baseAltitude: 35,
  },
  // Boulevards, almost flat, round the Eiffel tower.
  paris: {
    radius: 440,
    bends: [[3, 40, 0.6], [2, 30, 2.0], [5, 10, 1.1]],
    hills: [[1, 1, 1.0], [3, 0.3, 0.4]],
    maxGrade: 2.5,
    baseAltitude: 35,
  },
  // A cyclocross course in winter: tight bends and short, steep ramps.
  cross: {
    radius: 380,
    bends: [[3, 40, 0.2], [5, 34, 1.3], [8, 18, 0.6], [11, 9, 2.2]],
    hills: [[3, 1, 0.5], [7, 0.5, 1.2], [11, 0.3, 2.0]],
    maxGrade: 12,
    baseAltitude: 60,
  },
};

const SAMPLES = 720;

export interface WorldShape {
  /** Length of one lap on the ground, in meters. */
  loopMeters: number;
  /** Points round the loop in meters: x east, z south, y altitude above the lowest point. */
  points: { x: number; y: number; z: number }[];
  /** Altitude profile as [distance along the loop, altitude]; ends at loopMeters. */
  profile: [number, number][];
  /** Altitude of the lowest point, in meters. */
  baseAltitude: number;
  /** Farthest distance of the road from the centre, in meters. */
  maxRadius: number;
}

const wave = (waves: Wave[], a: number) => waves.reduce((sum, [k, amp, ph]) => sum + amp * Math.sin(k * a + ph), 0);

const cache = new Map<VirtualWorldId, WorldShape>();

export function worldShape(world: VirtualWorldId): WorldShape {
  const cached = cache.get(world);
  if (cached) return cached;
  const spec = SPECS[world] ?? SPECS.valley;

  // The plan of the loop.
  const xs: number[] = [];
  const zs: number[] = [];
  let maxRadius = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = (i / SAMPLES) * Math.PI * 2;
    const r = spec.radius + wave(spec.bends, a);
    maxRadius = Math.max(maxRadius, r);
    xs.push(Math.cos(a) * r);
    zs.push(Math.sin(a) * r);
  }
  const dist: number[] = [0];
  for (let i = 1; i <= SAMPLES; i++) {
    const j = i % SAMPLES;
    dist.push(dist[i - 1] + Math.hypot(xs[j] - xs[i - 1], zs[j] - zs[i - 1]));
  }
  const loopMeters = dist[SAMPLES];

  // Altitude along the distance ridden, scaled so the steepest point is maxGrade.
  const raw = dist.map((d) => wave(spec.hills, (d / loopMeters) * Math.PI * 2));
  let steepest = 0;
  for (let i = 1; i <= SAMPLES; i++) {
    steepest = Math.max(steepest, Math.abs(raw[i] - raw[i - 1]) / (dist[i] - dist[i - 1]));
  }
  const scale = steepest > 0 ? spec.maxGrade / 100 / steepest : 0;
  const lowest = Math.min(...raw);
  const heights = raw.map((h) => (h - lowest) * scale);

  const points = xs.map((x, i) => ({ x, y: heights[i], z: zs[i] }));
  const profile = dist.map((d, i): [number, number] => [d, spec.baseAltitude + heights[i]]);
  profile[SAMPLES][1] = profile[0][1];

  const shape = { loopMeters, points, profile, baseAltitude: spec.baseAltitude, maxRadius };
  cache.set(world, shape);
  return shape;
}

/** Where the invented worlds sit on the map: open ocean, far from any road. */
const ORIGIN_LAT = -20.5;
const ORIGIN_LON = -140.5;
const METERS_PER_DEG_LAT = 111_320;

/** The loop as [lat, lon] points, closed (the last point repeats the first). */
export function worldTrack(world: VirtualWorldId): [number, number][] {
  const { points } = worldShape(world);
  const metersPerDegLon = METERS_PER_DEG_LAT * Math.cos((ORIGIN_LAT * Math.PI) / 180);
  const track = points.map((p): [number, number] => [
    ORIGIN_LAT - p.z / METERS_PER_DEG_LAT,
    ORIGIN_LON + p.x / metersPerDegLon,
  ]);
  track.push(track[0]);
  return track;
}
