#!/usr/bin/env python3
"""
Builds the real worlds of the 3D road: ground, land cover, buildings, trees and
the road, for every world in WORLDS.

Sources, all public and free, downloaded once into the cache directory:
- elevation: Terrarium tiles (AWS Open Data, Mapzen; SRTM, NED, EU-DEM and others)
- roads, buildings, trees, water, woods: OpenStreetMap via Overpass (ODbL)
- the route along real roads: OSRM on routing.openstreetmap.de (FOSSGIS)

Writes, for each world:
  src/assets/terrain/<world>.bin   heights, land cover, road, buildings, trees
and for all of them:
  src/services/fit/worldTracks.ts  GPS track and road profile (FIT file, trainer)

Needs Pillow and numpy. Run from the repository root:
  python3 scripts/build-world-terrain.py [world ...] [--cache DIR]
"""
import json
import math
import os
import struct
import sys
import time
import urllib.parse
import urllib.request
import zlib

import numpy as np
from PIL import Image

UA = {'User-Agent': 'veloberg-terrain-build/1.0'}
OVERPASS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
]

# route: 'osrm-<profile>' follows real roads through the waypoints (a loop back to
# the first one, or out and back when out_and_back); None joins them with curves.
WORLDS = {
    'valley': dict(
        waypoints=[(46.5368, 12.1355), (46.5415, 12.1420), (46.5480, 12.1475), (46.5535, 12.1410),
                   (46.5520, 12.1305), (46.5455, 12.1255), (46.5390, 12.1290)],
        route=None, near_step=20, near_pad=1250, far_half=8000, far_step=125,
        max_grade=0.10, smooth=300, building_radius=300, default_height=8, tall=None, track_step=50,
    ),
    'newyork': dict(
        # Central Park Drive, anticlockwise: East Drive north, West Drive south.
        waypoints=[(40.7672, -73.9767), (40.7684, -73.9758), (40.7703, -73.9712), (40.7758, -73.9673),
                   (40.7816, -73.9627), (40.7868, -73.957), (40.7925, -73.955), (40.796, -73.9542),
                   (40.7985, -73.9545), (40.7991, -73.9584), (40.7963, -73.9568), (40.7929, -73.9619),
                   (40.7885, -73.9656), (40.7845, -73.9672), (40.7817, -73.9694), (40.7776, -73.974),
                   (40.7731, -73.9765), (40.7694, -73.9799), (40.7679, -73.9789)],
        route='osrm-bike', near_step=20, near_pad=700, far_half=6000, far_step=150,
        max_grade=0.07, smooth=120, building_radius=450, default_height=24, tall=100, track_step=50,
    ),
    'paris': dict(
        # Concorde, Champs-Élysées, Étoile, Kléber, Trocadéro, Seine quays.
        waypoints=[(48.8656, 2.3212), (48.8675, 2.3150), (48.8722, 2.3000), (48.8738, 2.2950),
                   (48.8690, 2.2915), (48.8625, 2.2875), (48.8590, 2.2925), (48.8597, 2.2965),
                   (48.8613, 2.3040), (48.8623, 2.3100), (48.8637, 2.3196)],
        route='osrm-car', near_step=20, near_pad=700, far_half=7000, far_step=150,
        max_grade=0.06, smooth=120, building_radius=400, default_height=20, tall=90, track_step=50,
        landmarks={'eiffel': (48.85826, 2.29450), 'arc': (48.87378, 2.29504)},
    ),
    'iseran': dict(
        # Val d'Isère to the Col de l'Iseran (2764 m) and back down.
        waypoints=[(45.4485, 6.9795), (45.4170, 7.0306)], out_and_back=True,
        route='osrm-car', near_step=30, near_pad=1500, far_half=14000, far_step=180,
        max_grade=0.12, smooth=120, building_radius=250, default_height=10, tall=None, track_step=100,
    ),
    'ventoux': dict(
        # Bédoin, up through the forest and Chalet Reynard to the summit, down to
        # Malaucène, back to Bédoin.
        waypoints=[(44.1245, 5.1795), (44.1740, 5.2786), (44.1745, 5.1325)],
        route='osrm-car', near_step=40, near_pad=1200, far_half=16000, far_step=200,
        max_grade=0.13, smooth=120, building_radius=200, default_height=8, tall=None, track_step=100,
    ),
    'flanders': dict(
        # Oude Kwaremont, Paterberg and Koppenberg, all uphill, and back.
        waypoints=[(50.78097, 3.52571), (50.77605, 3.52401), (50.76872, 3.53071), (50.78265, 3.54399),
                   (50.78207, 3.54902), (50.81276, 3.57233), (50.81085, 3.57949), (50.8144, 3.5984),
                   (50.7900, 3.5500)],
        route='osrm-bike', near_step=25, near_pad=900, far_half=9000, far_step=150,
        max_grade=0.22, smooth=40, building_radius=300, default_height=7, tall=None, track_step=50,
    ),
}

ZOOM = 13
ALT_BASE, ALT_SCALE = -100, 10   # stored = (altitude - ALT_BASE) * ALT_SCALE, uint16
ROAD_STEP = 10
ROAD_SINK = 1.2                  # ground under the road, hidden by the verges the app draws
XY_UNIT = 0.5                    # building and tree coordinates, int16 steps of 0.5 m

# Land cover of the detailed grid; the app colours each class.
LC = dict(natural=0, water=1, urban=2, forest=3, park=4, farmland=5, rock=6, glacier=7)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def fetch(url, data=None, timeout=180):
    req = urllib.request.Request(url, data=data, headers=UA)
    return urllib.request.urlopen(req, timeout=timeout).read()


def cached(cache, name, produce):
    path = os.path.join(cache, name)
    if not os.path.exists(path):
        body = produce()
        with open(path, 'wb') as f:
            f.write(body)
    with open(path, 'rb') as f:
        return f.read()


def overpass(cache, name, query):
    def produce():
        for attempt in range(9):
            url = OVERPASS[attempt % len(OVERPASS)]
            try:
                return fetch(url, urllib.parse.urlencode({'data': query}).encode(), timeout=240)
            except Exception as err:  # busy mirrors answer 429/504: try the next one
                log(f'  overpass {url}: {err}; retrying')
                time.sleep(6)
        raise SystemExit(f'overpass failed for {name}')
    return json.loads(cached(cache, name, produce))


class Frame:
    """Local metres round the route's centre: x east, z south (three.js)."""

    def __init__(self, lat0, lon0):
        self.lat0, self.lon0 = lat0, lon0
        self.my = 111132.0
        self.mx = 111320.0 * math.cos(math.radians(lat0))

    def xz(self, lat, lon):
        return (np.asarray(lon) - self.lon0) * self.mx, -(np.asarray(lat) - self.lat0) * self.my

    def latlon(self, x, z):
        return self.lat0 - np.asarray(z) / self.my, self.lon0 + np.asarray(x) / self.mx


class Dem:
    def __init__(self, cache, frame, half_x, half_z):
        lat_n, lon_w = frame.latlon(-half_x, -half_z)
        lat_s, lon_e = frame.latlon(half_x, half_z)
        n = 2 ** ZOOM
        self.tx0, self.ty0 = int((lon_w + 180) / 360 * n), int(self._ty(lat_n))
        tx1, ty1 = int((lon_e + 180) / 360 * n), int(self._ty(lat_s))
        self.frame = frame
        self.mosaic = np.zeros(((ty1 - self.ty0 + 1) * 256, (tx1 - self.tx0 + 1) * 256), np.float32)
        for tx in range(self.tx0, tx1 + 1):
            for ty in range(self.ty0, ty1 + 1):
                cached(cache, f'dem_{ZOOM}_{tx}_{ty}.png', lambda: fetch(
                    f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{tx}/{ty}.png'))
                path = os.path.join(cache, f'dem_{ZOOM}_{tx}_{ty}.png')
                rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
                self.mosaic[(ty - self.ty0) * 256:(ty - self.ty0 + 1) * 256,
                            (tx - self.tx0) * 256:(tx - self.tx0 + 1) * 256] = (
                    rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768)

    @staticmethod
    def _ty(lat):
        return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** ZOOM

    def at(self, x, z):
        lat, lon = self.frame.latlon(np.asarray(x, float), np.asarray(z, float))
        n = 2 ** ZOOM
        px = ((lon + 180) / 360 * n - self.tx0) * 256
        py = ((1 - np.arcsinh(np.tan(np.radians(lat))) / np.pi) / 2 * n - self.ty0) * 256
        m = self.mosaic
        x0 = np.clip(np.floor(px).astype(int), 0, m.shape[1] - 2)
        y0 = np.clip(np.floor(py).astype(int), 0, m.shape[0] - 2)
        fx, fy = np.clip(px - x0, 0, 1), np.clip(py - y0, 0, 1)
        return (m[y0, x0] * (1 - fx) * (1 - fy) + m[y0, x0 + 1] * fx * (1 - fy)
                + m[y0 + 1, x0] * (1 - fx) * fy + m[y0 + 1, x0 + 1] * fx * fy)


def route_latlon(cache, name, cfg):
    pts = cfg['waypoints']
    if cfg['route'] is None:
        return None
    profile = cfg['route'].split('-')[1]
    stops = pts if cfg.get('out_and_back') else pts + [pts[0]]
    coords = ';'.join(f'{lon},{lat}' for lat, lon in stops)
    url = (f'https://routing.openstreetmap.de/routed-{profile}/route/v1/driving/{coords}'
           '?overview=full&geometries=geojson')
    data = json.loads(cached(cache, f'route_{name}.json', lambda: fetch(url)))
    line = [(lat, lon) for lon, lat in data['routes'][0]['geometry']['coordinates']]
    if cfg.get('out_and_back'):
        line = line + line[-2:0:-1]
    elif line[0] == line[-1]:
        line = line[:-1]
    return line


def resample_loop(x, z, step):
    closed_x, closed_z = np.append(x, x[0]), np.append(z, z[0])
    seg = np.hypot(np.diff(closed_x), np.diff(closed_z))
    keep = np.concatenate([[True], seg > 0.01])
    closed_x, closed_z = closed_x[keep], closed_z[keep]
    cum = np.concatenate([[0], np.cumsum(np.hypot(np.diff(closed_x), np.diff(closed_z)))])
    count = max(8, int(round(cum[-1] / step)))
    s = np.arange(count) * (cum[-1] / count)
    return np.interp(s, cum, closed_x), np.interp(s, cum, closed_z), cum[-1]


def periodic_smooth(v, half):
    if half < 1:
        return v
    k = np.ones(2 * half + 1) / (2 * half + 1)
    return np.convolve(np.concatenate([v[-half:], v, v[:half]]), k, 'valid')


def grade_limit(y, step, max_grade):
    """Lowers what rises too fast and raises what drops too fast (cuts, embankments)."""
    limit = max_grade * step
    n = y.size
    for _ in range(300):
        before = y.copy()
        for order in (range(n), range(n - 1, -1, -1)):
            for i in order:
                for nb in (y[i - 1], y[(i + 1) % n]):
                    if y[i] - nb > limit:
                        y[i] = (y[i] + nb) / 2 + limit / 2
                    elif nb - y[i] > limit:
                        y[i] = (y[i] + nb) / 2 - limit / 2
        if np.abs(y - before).max() < 1e-3:
            break
    return y


class RoadIndex:
    """Nearest road point for many query points, through square cells."""

    def __init__(self, rx, rz, cell):
        self.rx, self.rz, self.cell = rx, rz, cell
        self.bins = {}
        for i, key in enumerate(zip(np.floor(rx / cell).astype(int), np.floor(rz / cell).astype(int))):
            self.bins.setdefault(key, []).append(i)

    def nearest(self, x, z):
        """Distance to and index of the nearest road point; inf past one cell."""
        x, z = np.asarray(x, float).ravel(), np.asarray(z, float).ravel()
        dist = np.full(x.size, np.inf)
        idx = np.zeros(x.size, int)
        keys = np.stack([np.floor(x / self.cell), np.floor(z / self.cell)], 1).astype(int)
        order = np.lexsort((keys[:, 1], keys[:, 0]))
        ks = keys[order]
        breaks = np.flatnonzero(np.any(np.diff(ks, axis=0) != 0, axis=1)) + 1
        for group in np.split(order, breaks):
            kx, kz = keys[group[0]]
            cand = [i for dx in (-1, 0, 1) for dz in (-1, 0, 1) for i in self.bins.get((kx + dx, kz + dz), ())]
            if not cand:
                continue
            cand = np.array(cand)
            d2 = (x[group, None] - self.rx[None, cand]) ** 2 + (z[group, None] - self.rz[None, cand]) ** 2
            j = np.argmin(d2, axis=1)
            dist[group] = np.sqrt(d2[np.arange(group.size), j])
            idx[group] = cand[j]
        return dist, idx


def rasterize(segments, xs, zs):
    """Even-odd fill of a soup of polygon edges (rings in any order) on grid rows."""
    mask = np.zeros((zs.size, xs.size), bool)
    if len(segments) == 0:
        return mask
    s = np.asarray(segments)
    x1, z1, x2, z2 = s[:, 0], s[:, 1], s[:, 2], s[:, 3]
    for r, zr in enumerate(zs):
        hit = (z1 <= zr) != (z2 <= zr)
        if not hit.any():
            continue
        t = (zr - z1[hit]) / (z2[hit] - z1[hit])
        cross = np.sort(x1[hit] + t * (x2[hit] - x1[hit]))
        inside = np.searchsorted(cross, xs, side='right') % 2 == 1
        mask[r] = inside
    return mask


def element_edges(el, frame):
    """Edges of an area: a closed way, or every member way of a multipolygon."""
    lines = []
    if el['type'] == 'way' and 'geometry' in el:
        lines.append(el['geometry'])
    elif el['type'] == 'relation':
        for m in el.get('members', []):
            if m.get('type') == 'way' and 'geometry' in m:
                lines.append(m['geometry'])
    edges = []
    for g in lines:
        lat = np.array([p['lat'] for p in g])
        lon = np.array([p['lon'] for p in g])
        x, z = frame.xz(lat, lon)
        edges.extend(zip(x[:-1], z[:-1], x[1:], z[1:]))
    return edges


def parse_height(tags, default):
    for key in ('height', 'building:height'):
        v = tags.get(key)
        if v:
            try:
                return float(v.replace('m', '').replace(',', '.').strip())
            except ValueError:
                pass
    lv = tags.get('building:levels')
    if lv:
        try:
            return float(lv.split(';')[0]) * 3.2 + 2
        except ValueError:
            pass
    return default


def build(name, cfg, cache):
    log(f'[{name}]')
    rng = np.random.default_rng(zlib.crc32(name.encode()))
    wp = np.array(cfg['waypoints'])
    line = route_latlon(cache, name, cfg)
    pts = np.array(line) if line is not None else wp
    frame = Frame(float(pts[:, 0].mean()), float(pts[:, 1].mean()))
    px, pz = frame.xz(pts[:, 0], pts[:, 1])

    if line is None:  # waypoints joined by curves (Chaikin)
        p = np.stack([px, pz], 1)
        for _ in range(4):
            nxt = np.roll(p, -1, axis=0)
            p = np.stack([0.75 * p + 0.25 * nxt, 0.25 * p + 0.75 * nxt], axis=1).reshape(-1, 2)
        px, pz = p[:, 0], p[:, 1]

    rx, rz, loop_len = resample_loop(px, pz, ROAD_STEP)
    if line is not None:  # round street corners a little
        rx, rz = periodic_smooth(rx, 2), periodic_smooth(rz, 2)
        rx, rz, loop_len = resample_loop(rx, rz, ROAD_STEP)
    count = rx.size
    step = loop_len / count

    # Grids: the detailed one covers the route and a margin, the far one the horizon.
    pad, ns = cfg['near_pad'], cfg['near_step']
    nx0, nx1 = math.floor((rx.min() - pad) / ns) * ns, math.ceil((rx.max() + pad) / ns) * ns
    nz0, nz1 = math.floor((rz.min() - pad) / ns) * ns, math.ceil((rz.max() + pad) / ns) * ns
    near_xs = np.arange(nx0, nx1 + ns / 2, ns)
    near_zs = np.arange(nz0, nz1 + ns / 2, ns)
    fh, fs = cfg['far_half'], cfg['far_step']
    far_axis = np.arange(-fh, fh + fs / 2, fs)
    reach = max(fh, abs(nx0), abs(nx1), abs(nz0), abs(nz1)) + 300
    dem = Dem(cache, frame, reach, reach)

    # Road altitude: the ground under the road, smoothed, held to max_grade.
    ground = dem.at(rx, rz)
    road_y = periodic_smooth(ground, max(1, int(cfg['smooth'] / step)))
    road_y = periodic_smooth(road_y, 2)
    road_y = grade_limit(road_y, step, cfg['max_grade'])

    # Ground meets the road.
    road_flat = max(20, 1.6 * ns)
    road_blend = road_flat + 180
    index = RoadIndex(rx, rz, road_blend)

    def conformed(gx, gz):
        h = dem.at(gx, gz).ravel()
        d, j = index.nearest(gx, gz)
        t = np.clip((d - road_flat) / (road_blend - road_flat), 0, 1)
        w = np.where(np.isfinite(d), 1 - t * t * (3 - 2 * t), 0)
        return (h * (1 - w) + (road_y[j] - ROAD_SINK) * w).reshape(np.shape(gx))

    ngx, ngz = np.meshgrid(near_xs, near_zs)
    near_h = conformed(ngx, ngz)
    fgx, fgz = np.meshgrid(far_axis, far_axis)
    far_h = conformed(fgx, fgz)
    inside = (fgx > nx0 + fs) & (fgx < nx1 - fs) & (fgz > nz0 + fs) & (fgz < nz1 - fs)
    far_h[inside] -= 25  # under the detailed grid

    # OpenStreetMap: land cover over the detailed grid, buildings and trees by the road.
    lat_n, lon_w = frame.latlon(nx0, nz0)
    lat_s, lon_e = frame.latlon(nx1, nz1)
    bbox = f'{lat_s:.5f},{lon_w:.5f},{lat_n:.5f},{lon_e:.5f}'
    cover = overpass(cache, f'osm_cover_{name}.json', f'''[out:json][timeout:200];
(
  nwr["natural"~"^(water|wood|scree|bare_rock|glacier|grassland|heath)$"]({bbox});
  nwr["waterway"="riverbank"]({bbox});
  nwr["landuse"~"^(forest|reservoir|basin|grass|meadow|village_green|recreation_ground|farmland|orchard|vineyard|residential|commercial|retail|industrial)$"]({bbox});
  nwr["leisure"~"^(park|garden|golf_course|pitch)$"]({bbox});
);
out geom;''')
    classes = {k: [] for k in LC}
    for el in cover['elements']:
        if el['type'] == 'node':
            continue
        t = el.get('tags', {})
        nat, lu, le = t.get('natural'), t.get('landuse'), t.get('leisure')
        if nat == 'water' or t.get('waterway') == 'riverbank' or lu in ('reservoir', 'basin'):
            cls = 'water'
        elif nat == 'glacier':
            cls = 'glacier'
        elif nat in ('scree', 'bare_rock'):
            cls = 'rock'
        elif nat == 'wood' or lu == 'forest':
            cls = 'forest'
        elif lu in ('farmland', 'orchard', 'vineyard'):
            cls = 'farmland'
        elif le or lu in ('grass', 'meadow', 'village_green', 'recreation_ground') or nat in ('grassland', 'heath'):
            cls = 'park'
        else:
            cls = 'urban'
        classes[cls].extend(element_edges(el, frame))
    landcover = np.zeros(ngx.shape, np.uint8)
    for cls in ('urban', 'farmland', 'park', 'forest', 'rock', 'glacier', 'water'):  # later wins
        landcover[rasterize(classes[cls], near_xs, near_zs)] = LC[cls]

    # Buildings within building_radius of the road (plus the tallest ones in town).
    trace = np.stack(frame.latlon(rx[::15], rz[::15]), 1)
    around = ','.join(f'{la:.5f},{lo:.5f}' for la, lo in trace)
    r = cfg['building_radius']
    tall = ''
    if cfg['tall']:
        tall = f'way["building"]["height"~"^[0-9]{{3,}}"]({frame.latlon(fh, fh)[0]:.4f},{frame.latlon(-fh, -fh)[1]:.4f},{frame.latlon(-fh, -fh)[0]:.4f},{frame.latlon(fh, fh)[1]:.4f});'
    bq = overpass(cache, f'osm_buildings_{name}.json', f'''[out:json][timeout:200];
(
  way["building"](around:{r},{around});
  {tall}
  node["natural"="tree"](around:{r},{around});
);
out geom tags;''')
    buildings = []
    tree_pts = []
    seen = set()
    landmark_xz = [frame.xz(*p) for p in cfg.get('landmarks', {}).values()]
    for el in bq['elements']:
        if el['type'] == 'node':
            tree_pts.append(frame.xz(el['lat'], el['lon']))
            continue
        if el['id'] in seen or 'geometry' not in el:
            continue
        seen.add(el['id'])
        g = el['geometry']
        if len(g) < 4:
            continue
        x, z = frame.xz(np.array([p['lat'] for p in g]), np.array([p['lon'] for p in g]))
        if x[0] == x[-1] and z[0] == z[-1]:
            x, z = x[:-1], z[:-1]
        if x.size < 3 or x.size > 200:
            continue
        cx, cz = x.mean(), z.mean()
        if any(math.hypot(cx - lx, cz - lz) < 80 for lx, lz in landmark_xz):
            continue  # the app draws the landmark itself
        if abs(cx) > 16000 or abs(cz) > 16000:
            continue
        hgt = parse_height(el.get('tags', {}), cfg['default_height'] * (0.75 + rng.random() * 0.5))
        buildings.append((x, z, max(3.0, min(hgt, 600.0))))
    # Not on the road itself.
    if buildings:
        cxs = np.array([b[0].mean() for b in buildings])
        czs = np.array([b[1].mean() for b in buildings])
        d, _ = RoadIndex(rx, rz, 50).nearest(cxs, czs)
        buildings = [b for b, dd in zip(buildings, d) if dd > 7]

    # Trees: mapped ones, plus open park land in cities, away from buildings and road.
    trees = np.array(tree_pts).reshape(-1, 2)
    if trees.size:
        d, _ = RoadIndex(rx, rz, 50).nearest(trees[:, 0], trees[:, 1])
        trees = trees[~(d < 7)]
    if len(trees) > 4000:
        trees = trees[rng.choice(len(trees), 4000, replace=False)]

    # Binary: JSON header, then arrays on 4-byte boundaries.
    lm = {k: [round(float(v), 1) for v in frame.xz(*p)] for k, p in cfg.get('landmarks', {}).items()}
    b_meta = np.array([(b[0].size, round(b[2] * 10)) for b in buildings], '<u2').reshape(-1, 2)
    b_xy = np.concatenate([np.stack([b[0], b[1]], 1) for b in buildings]) if buildings else np.zeros((0, 2))
    header = {
        'world': name,
        'origin': [frame.lat0, frame.lon0],
        'altBase': ALT_BASE, 'altScale': ALT_SCALE, 'xyUnit': XY_UNIT,
        'near': {'nx': int(near_xs.size), 'nz': int(near_zs.size), 'x0': float(nx0), 'z0': float(nz0), 'step': ns},
        'far': {'n': int(far_axis.size), 'x0': float(-fh), 'z0': float(-fh), 'step': fs},
        'roadCount': int(count),
        'buildings': int(len(buildings)), 'buildingVertices': int(len(b_xy)),
        'trees': int(len(trees)),
        'landmarks': lm,
        'landCover': LC,
    }
    enc = lambda h: np.clip(np.round((h - ALT_BASE) * ALT_SCALE), 0, 65535).astype('<u2')
    parts = [
        enc(near_h).tobytes(),
        landcover.astype(np.uint8).tobytes(),
        enc(far_h).tobytes(),
        np.stack([rx, road_y, rz], 1).astype('<f4').tobytes(),
        b_meta.tobytes(),
        np.round(b_xy / XY_UNIT).astype('<i2').tobytes(),
        np.round(trees / XY_UNIT).astype('<i2').tobytes(),
    ]
    head = json.dumps(header, separators=(',', ':')).encode()
    out = bytearray(struct.pack('<I', len(head)) + head)
    for p in parts:
        out += b'\0' * (-len(out) % 4)
        out += p
    os.makedirs('src/assets/terrain', exist_ok=True)
    with open(f'src/assets/terrain/{name}.bin', 'wb') as f:
        f.write(out)

    # Track and profile for the FIT file and the trainer.
    ts = max(1, int(cfg['track_step'] / step))
    lat, lon = frame.latlon(rx[::ts], rz[::ts])
    g = np.diff(np.append(road_y, road_y[0])) / step * 100
    climb = np.clip(np.diff(np.append(road_y, road_y[0])), 0, None).sum()
    log(f'  loop {loop_len / 1000:.2f} km, climb {climb:.0f} m, max {g.max():.1f}%, min {g.min():.1f}%, '
        f'alt {road_y.min():.0f}-{road_y.max():.0f} m; near {near_xs.size}x{near_zs.size}, '
        f'far {far_axis.size}^2, {len(buildings)} buildings, {len(trees)} trees, {len(out) / 1024:.0f} KB')
    return {
        'track': [v for pair in zip(np.round(lat, 6), np.round(lon, 6)) for v in pair],
        'profile': [v for i in range(0, count, ts) for v in (round(i * step), round(float(road_y[i]), 1))]
        + [round(loop_len), round(float(road_y[0]), 1)],
    }


def main():
    args = sys.argv[1:]
    cache = 'node_modules/.cache/world-terrain'
    if '--cache' in args:
        i = args.index('--cache')
        cache = args[i + 1]
        del args[i:i + 2]
    os.makedirs(cache, exist_ok=True)
    names = args or list(WORLDS)

    tracks_path = 'src/services/fit/worldTracks.ts'
    tracks = {}
    if os.path.exists(tracks_path):  # keep the worlds not rebuilt this time
        src = open(tracks_path).read()
        start = src.index('= ') + 2
        tracks = json.loads(src[start:src.rindex(';')])
    for name in names:
        tracks[name] = build(name, WORLDS[name], cache)

    body = json.dumps({k: tracks[k] for k in WORLDS if k in tracks}, separators=(',', ':'))
    with open(tracks_path, 'w') as f:
        f.write('// Generated by scripts/build-world-terrain.py from OpenStreetMap roads and\n'
                '// Terrarium elevation. Do not edit by hand.\n\n'
                '/** Per world: track as [lat, lon, ...] round the loop, and the road profile as\n'
                ' *  [metres along the loop, altitude, ...], ending at the loop length. */\n'
                'export const WORLD_TRACKS: Record<string, { track: number[]; profile: number[] }> = '
                + body + ';\n')


if __name__ == '__main__':
    main()
