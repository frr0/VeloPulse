/**
 * Routes of the virtual worlds, without the FIT SDK: recording a session needs
 * them, and should not load the SDK, which only exporting a .FIT file uses.
 */
export type VirtualWorldId = 'valley' | 'newyork' | 'roma' | 'paris';

const DEG_TO_SEMICIRCLES = 2147483648 / 180;

/**
 * Closed-loop real-world GPS waypoints [lat, lon, altitudeMeters] for each virtual world.
 * Used to embed a realistic virtual ride map track into exported .FIT files
 * (recognized by Intervals.icu, Strava, Garmin Connect as Virtual Cycling).
 */
const VIRTUAL_WORLD_ROUTES: Record<VirtualWorldId, [number, number, number][]> = {
  // Dolomites / Cortina scenic valley loop (~5.6 km)
  valley: [
    [46.5368, 12.1355, 1224],
    [46.5415, 12.1420, 1245],
    [46.5480, 12.1475, 1272],
    [46.5535, 12.1410, 1288],
    [46.5520, 12.1305, 1265],
    [46.5455, 12.1255, 1240],
    [46.5390, 12.1290, 1228],
    [46.5368, 12.1355, 1224],
  ],
  // New York — Central Park Drive Loop (~9.7 km)
  newyork: [
    [40.7681, -73.9815, 25],
    [40.7736, -73.9712, 29],
    [40.7812, -73.9632, 34],
    [40.7905, -73.9565, 38],
    [40.7992, -73.9522, 42],
    [40.8002, -73.9585, 36],
    [40.7935, -73.9665, 32],
    [40.7850, -73.9735, 28],
    [40.7755, -73.9792, 26],
    [40.7681, -73.9815, 25],
  ],
  // Rome — Colosseum / Circo Massimo / Lungotevere loop (~6.0 km)
  roma: [
    [41.8902, 12.4922, 24],
    [41.8860, 12.4855, 20],
    [41.8888, 12.4788, 18],
    [41.8962, 12.4730, 19],
    [41.9012, 12.4765, 22],
    [41.8985, 12.4855, 28],
    [41.8945, 12.4915, 26],
    [41.8902, 12.4922, 24],
  ],
  // Paris — Champs-Élysées / Arc de Triomphe / Eiffel Tower / Seine loop (~6.4 km)
  paris: [
    [48.8656, 2.3212, 35],
    [48.8708, 2.3075, 42],
    [48.8738, 2.2950, 52],
    [48.8655, 2.2895, 38],
    [48.8584, 2.2945, 33],
    [48.8598, 2.3065, 32],
    [48.8620, 2.3175, 34],
    [48.8656, 2.3212, 35],
  ],
};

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

export function buildRouteSampler(world: VirtualWorldId) {
  const pts = VIRTUAL_WORLD_ROUTES[world];
  const cumDist: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const d = haversineMeters(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    cumDist.push(cumDist[i - 1] + d);
  }
  const totalLen = Math.max(1, cumDist[cumDist.length - 1]);

  return (
    distanceMeters: number
  ): { lat: number; lon: number; latSemi: number; lonSemi: number; altitude: number } => {
    const d = ((distanceMeters % totalLen) + totalLen) % totalLen;
    let idx = 0;
    while (idx < cumDist.length - 2 && cumDist[idx + 1] < d) {
      idx++;
    }
    const segLen = Math.max(0.001, cumDist[idx + 1] - cumDist[idx]);
    const frac = (d - cumDist[idx]) / segLen;
    const lat = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * frac;
    const lon = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * frac;
    const alt = pts[idx][2] + (pts[idx + 1][2] - pts[idx][2]) * frac;

    return {
      lat,
      lon,
      latSemi: Math.round(lat * DEG_TO_SEMICIRCLES),
      lonSemi: Math.round(lon * DEG_TO_SEMICIRCLES),
      altitude: Number(alt.toFixed(1)),
    };
  };
}
