import * as THREE from 'three';

/**
 * The race day on the Alpine pass: fans along the road, thicker towards the
 * summit, behind crowd barriers near the top; signs and flags, names painted on
 * the road, the mountain prize arch at the pass, a TV motorbike ahead of the
 * breakaway and now and then a fan running beside the riders.
 *
 * The 'cross' variant is a cyclocross race in winter: fans in coats and
 * beanies all round the lap behind red and white course tape, barriers and the
 * finish arch at the line, team tents, and snow falling.
 *
 * Fans are grouped in short stretches of road, one draw call per part and
 * stretch, so only the stretches near the camera are drawn and only the fans
 * the riders are passing move.
 */

type Track = <T extends { dispose: () => void }>(item: T) => T;

export type RaceVariant = 'alps' | 'cross';

export interface AlpsRaceOptions {
  /** Alpine pass (default) or cyclocross course. */
  variant?: RaceVariant;
  scene: THREE.Scene;
  curve: THREE.CatmullRomCurve3;
  loopLength: number;
  roadHalfWidth: number;
  isNight: boolean;
  isEco: boolean;
  track: Track;
}

export interface AlpsRace {
  /** Whether the road at this distance has crowd barriers instead of the guard rail. */
  isFenced: (along: number) => boolean;
  /** Moves the fans near the riders, the TV motorbike and the running fan. */
  update: (timeSec: number, dtSec: number, playerAlong: number, speedMps: number) => void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Fan signs: cyclists past and present, and a few words for whoever is riding.
const SIGN_TEXTS = [
  'ALLEZ POGI!',
  'VINGO!',
  'FORZA PANTANI',
  'IL PIRATA VIVE',
  'GO REMCO',
  'WOUT!!',
  'ALLEZ ALAF',
  'FORZA PELLIZZARI',
  'CIPO RE LEONE',
  'EDDY 5 TOUR',
  'COPPI E BARTALI',
  'BIG MIG',
  'ALLEZ ROGLA',
  'VAI CICCONE',
  'ALE TIBERI',
  'CIAO MAMMA!',
  'PEDALA!',
  'SOLO 3 KM',
  'DOPO: BIRRA',
  'VELOBERG',
  'FTP +20 W',
  'NON MOLLARE',
  'ALLEZ ALLEZ',
  'JONAS!',
];
const CROSS_SIGN_TEXTS = [
  'WOUT!!',
  'MATHIEU!',
  'GO PIDCOCK',
  'ALLEZ PUCK',
  'FEM!',
  'HOP HOP HOP',
  'ALLEZ ALLEZ',
  'MODDER!',
  'FRIETEN NA',
  'VELOBERG CX',
  'NIET STOPPEN',
  'CIAO MAMMA!',
  'PEDALA!',
  'NOG 1 RONDE',
  'DOPO: BIRRA',
  'FTP +20 W',
  'SVEN NYS',
  'VAI FILIPPO',
  'GO TOM',
  'KOUD!',
  'NON MOLLARE',
  'ALLEZ SANNE',
  'CX IS LIFE',
  'JA JA JA',
];
const SIGN_BOARDS = ['#ffffff', '#fde047', '#f9a8d4', '#ffffff', '#bae6fd', '#fef3c7'];
const SIGN_INKS = ['#111827', '#b91c1c', '#1d4ed8', '#111827', '#065f46', '#7c2d12'];

type FlagPainter = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void;
const vertical = (colors: string[]): FlagPainter => (ctx, x, y, w, h) =>
  colors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(x + (w * i) / colors.length, y, w / colors.length + 1, h);
  });
const horizontal = (bands: [string, number][]): FlagPainter => (ctx, x, y, w, h) => {
  const total = bands.reduce((s, [, f]) => s + f, 0);
  let at = y;
  for (const [c, f] of bands) {
    ctx.fillStyle = c;
    ctx.fillRect(x, at, w, (h * f) / total + 1);
    at += (h * f) / total;
  }
};
const polkaDots = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#dc2626';
  for (let py = y + r * 1.4, row = 0; py < y + h; py += r * 3, row++) {
    for (let px = x + r * 1.4 + (row % 2) * r * 1.5; px < x + w; px += r * 3) {
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
};
const FLAGS: FlagPainter[] = [
  vertical(['#15803d', '#ffffff', '#dc2626']), // Italy
  vertical(['#1d4ed8', '#ffffff', '#dc2626']), // France
  vertical(['#111111', '#facc15', '#dc2626']), // Belgium
  horizontal([['#b91c1c', 1], ['#ffffff', 1], ['#1e3a8a', 1]]), // Netherlands
  horizontal([['#facc15', 2], ['#1d4ed8', 1], ['#dc2626', 1]]), // Colombia
  (ctx, x, y, w, h) => {
    // Denmark
    ctx.fillStyle = '#c8102e';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x + w * 0.3, y, w * 0.12, h);
    ctx.fillRect(x, y + h * 0.42, w, h * 0.16);
  },
  (ctx, x, y, w, h) => polkaDots(ctx, x, y, w, h, 9), // mountain jersey
  (ctx, x, y, w, h) => {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(x, y, w, h);
  },
];

const BANNER_TEXTS = ['VELOBERG', 'COL DU VELOBERG', 'FROMAGERIE DES ALPES', 'CAFFE SALITA', 'WATT & CO.'];
const BANNER_COLORS: [string, string][] = [
  ['#0f766e', '#ffffff'],
  ['#facc15', '#111827'],
  ['#1d4ed8', '#ffffff'],
  ['#7c2d12', '#fde68a'],
  ['#dc2626', '#ffffff'],
];
const CROSS_BANNER_TEXTS = ['VELOBERG CX', 'FRITUUR DE KOERS', 'MODDER & CO.', 'CAFE DEN BERG', 'WATT & CO.'];
const ROAD_TEXTS = ['POGI', 'VINGO', 'PANTANI', 'ALLEZ', 'FORZA', 'REMCO', 'VAI!', 'WOUT', 'MARCO', 'VELOBERG'];

const FONT = '"Arial Black", Impact, "Helvetica Neue", Arial, sans-serif';

function fitText(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number, maxW: number, maxH: number) {
  let size = maxH;
  ctx.font = `900 ${size}px ${FONT}`;
  const w = ctx.measureText(text).width;
  if (w > maxW) {
    size = Math.floor((size * maxW) / w);
    ctx.font = `900 ${size}px ${FONT}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + size * 0.04);
}

/** A texture of cells laid out in a grid, and planes that show one cell each. */
function makeAtlas(cols: number, rows: number, cellW: number, cellH: number, track: Track) {
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d')!;
  const texture = track(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const cell = (index: number) => ({ x: (index % cols) * cellW, y: Math.floor(index / cols) * cellH, w: cellW, h: cellH });
  const plane = (index: number, w: number, h: number) => {
    const geo = track(new THREE.PlaneGeometry(w, h));
    const col = index % cols;
    const row = Math.floor(index / cols);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (col + uv.getX(i)) / cols, (rows - row - 1 + uv.getY(i)) / rows);
    }
    return geo;
  };
  return { ctx, texture, cell, plane };
}

const SKIN = [0xf1c7a5, 0xe0ac87, 0xc68a5e, 0x8d5a3b, 0xf5d4bb];
const SHIRTS = [
  0xfacc15, 0xfacc15, 0xdc2626, 0xffffff, 0x16a34a, 0x2563eb, 0xf97316, 0xf97316, 0xec4899, 0x0ea5e9, 0x111827,
  0x84cc16, 0xa855f7,
];
const PANTS = [0x1e3a8a, 0x1f2937, 0x334155, 0x78716c, 0xd6c6a5, 0x111827];
// Winter coats at the cyclocross: mostly dark, some bright, a few in team colours.
const COATS = [
  0x1f2937, 0x111827, 0x334155, 0x7f1d1d, 0x14532d, 0x1e3a8a, 0x57534e, 0xfacc15, 0xdc2626, 0xf97316, 0x0ea5e9,
  0xf8fafc, 0x4c1d95,
];
const BEANIES = [0xdc2626, 0xfacc15, 0x111827, 0xf8fafc, 0x2563eb, 0x16a34a, 0xf97316, 0xec4899];
const HAT_AT = new THREE.Matrix4().makeTranslation(0, 1.66, 0);

// Fan parts, in the fan's own frame: feet at 0, facing +Z.
const LEGS_AT = new THREE.Matrix4().makeTranslation(0, 0.43, 0);
const TORSO_AT = new THREE.Matrix4().makeTranslation(0, 1.13, 0);
const HEAD_AT = new THREE.Matrix4().makeTranslation(0, 1.58, 0);
const SHOULDER_Y = 1.38;
const SHOULDER_X = 0.27;
const ARM_LEN = 0.6;

const KIND_CALM = 0;
const KIND_CHEER = 1;
const KIND_SIGN = 2;
const KIND_FLAG = 3;

interface Fan {
  along: number;
  chunk: number;
  slot: number;
  base: THREE.Matrix4;
  kind: number;
  phase: number;
  rate: number;
  item: number; // sign or flag type
  itemSlot: number;
}

interface Chunk {
  hats: THREE.InstancedMesh | null;
  legs: THREE.InstancedMesh;
  torsos: THREE.InstancedMesh;
  heads: THREE.InstancedMesh;
  arms: THREE.InstancedMesh;
  start: number;
  end: number;
  first: number;
  count: number;
}

const CHUNK_METERS = 60;

export function createAlpsRace(opts: AlpsRaceOptions): AlpsRace {
  const { scene, curve, loopLength, roadHalfWidth: rhw, isNight, isEco, track } = opts;
  const cross = opts.variant === 'cross';
  const signTexts = cross ? CROSS_SIGN_TEXTS : SIGN_TEXTS;
  const bannerTexts = cross ? CROSS_BANNER_TEXTS : BANNER_TEXTS;
  const rand = seededRandom(cross ? 1931 : 2642);
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const right = new THREE.Vector3();
  const frameAt = (along: number) => {
    const u = (((along % loopLength) + loopLength) % loopLength) / loopLength;
    curve.getPointAt(u, pos);
    curve.getTangentAt(u, tan).normalize();
    right.crossVectors(tan, up).normalize();
    return u;
  };
  const wrap = (d: number) => {
    let x = d % loopLength;
    if (x > loopLength / 2) x -= loopLength;
    if (x < -loopLength / 2) x += loopLength;
    return x;
  };

  // How high each stretch of road is, 0 at the bottom of the loop, 1 at the pass.
  const STEP = 4;
  const heights: number[] = [];
  let minY = Infinity;
  let maxY = -Infinity;
  let summitAlong = 0;
  for (let d = 0; d < loopLength; d += STEP) {
    frameAt(d);
    heights.push(pos.y);
    if (pos.y < minY) minY = pos.y;
    if (pos.y > maxY) {
      maxY = pos.y;
      summitAlong = d;
    }
  }
  const heightAt = (along: number) => {
    const d = ((along % loopLength) + loopLength) % loopLength;
    return (heights[Math.min(heights.length - 1, Math.floor(d / STEP))] - minY) / Math.max(1, maxY - minY);
  };
  // Cyclocross: the finish line is at the start of the lap, with barriers either side.
  const finishAlong = 0;
  const nearFinish = (along: number) => Math.abs(wrap(along - finishAlong)) < 70;
  const isFenced = (along: number) => (cross ? nearFinish(along) : heightAt(along) > 0.8);

  // The ground beside the road, as the terrain mesh draws it (see buildRoadAndTerrain).
  const groundAt = (u: number, side: number, offset: number) => {
    // The cyclocross ground is flat for the first 18 m beside the course.
    if (cross) return -0.05;
    const edge = rhw - 0.1;
    if (offset <= edge) return -0.05;
    const c = side > 0 ? 5 : 2;
    const angle = u * Math.PI * 2;
    const hill = (18 - rhw) / 92;
    const undulation = Math.sin(angle * 7 + c * 1.3) * 4.5 + Math.cos(angle * 11 - c * 0.9) * 2.5;
    const h18 = hill * hill * 70 + undulation * hill - 0.3;
    return -0.05 + (h18 + 0.05) * Math.min(1, (offset - edge) / (18 - edge));
  };

  // ---- Textures ----------------------------------------------------------
  // Signs and flags: 256x128 cells, 4 x 8.
  const small = makeAtlas(4, 8, 256, 128, track);
  signTexts.forEach((text, i) => {
    const { x, y, w, h } = small.cell(i);
    const ctx = small.ctx;
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = SIGN_BOARDS[i % SIGN_BOARDS.length];
    ctx.fillRect(x + 5, y + 5, w - 10, h - 10);
    ctx.fillStyle = SIGN_INKS[i % SIGN_INKS.length];
    fitText(ctx, text, x + w / 2, y + h / 2, w - 26, 62);
  });
  const flagBase = signTexts.length;
  FLAGS.forEach((paint, i) => {
    const { x, y, w, h } = small.cell(flagBase + i);
    paint(small.ctx, x, y, w, h);
  });
  small.texture.needsUpdate = true;
  const smallMat = track(
    new THREE.MeshLambertMaterial({ map: small.texture, side: THREE.DoubleSide, alphaTest: 0.5 })
  );

  // Barrier banners, the arch and road writing: 512x128 cells, 2 x 8.
  const wide = makeAtlas(2, 8, 512, 128, track);
  bannerTexts.forEach((text, i) => {
    const { x, y, w, h } = wide.cell(i);
    const [bg, ink] = BANNER_COLORS[i];
    wide.ctx.fillStyle = bg;
    wide.ctx.fillRect(x, y, w, h);
    wide.ctx.fillStyle = ink;
    fitText(wide.ctx, text, x + w / 2, y + h / 2, w - 40, 78);
  });
  const archCell = bannerTexts.length;
  {
    const { x, y, w, h } = wide.cell(archCell);
    if (cross) {
      // Chequered ends, the race name in the middle.
      const sq = 16;
      for (let cy = 0; cy < h; cy += sq) {
        for (let cx = 0; cx < w; cx += sq) {
          wide.ctx.fillStyle = (cx / sq + cy / sq) % 2 === 0 ? '#111827' : '#f8fafc';
          wide.ctx.fillRect(x + cx, y + cy, sq, sq);
        }
      }
      wide.ctx.fillStyle = '#0f766e';
      wide.ctx.fillRect(x + 64, y + 12, w - 128, h - 24);
      wide.ctx.fillStyle = '#ffffff';
      fitText(wide.ctx, 'VELOBERG CX  FINISH', x + w / 2, y + h / 2, w - 160, 64);
    } else {
      polkaDots(wide.ctx, x, y, w, h, 11);
      wide.ctx.fillStyle = 'rgba(255,255,255,0.85)';
      wide.ctx.fillRect(x + 24, y + 22, w - 48, h - 44);
      wide.ctx.fillStyle = '#b91c1c';
      fitText(wide.ctx, 'GRAN PREMIO DELLA MONTAGNA', x + w / 2, y + h / 2, w - 70, 60);
    }
  }
  const roadBase = archCell + 1;
  ROAD_TEXTS.forEach((text, i) => {
    const { x, y, w, h } = wide.cell(roadBase + i);
    wide.ctx.fillStyle = i % 4 === 3 ? '#fde047' : '#f8fafc';
    fitText(wide.ctx, text, x + w / 2, y + h / 2, w - 30, 120);
  });
  wide.texture.needsUpdate = true;
  const wideMat = track(
    new THREE.MeshLambertMaterial({
      map: wide.texture,
      alphaTest: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // ---- Crowd barriers on the last part of the climb and the top -----------
  const barrierStep = 2.5;
  const barrierSlots: { along: number; side: number }[] = [];
  for (let d = 0; d < loopLength; d += barrierStep) {
    if (isFenced(d)) for (const side of [1, -1]) barrierSlots.push({ along: d, side });
  }
  const barrierOffset = rhw + 0.65;
  const frames = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.05, 1.05, barrierStep - 0.08)),
    track(new THREE.MeshLambertMaterial({ color: isNight ? 0x64748b : 0xd1d5db })),
    barrierSlots.length
  );
  const bannerGeos = bannerTexts.map((_, i) => wide.plane(i, barrierStep - 0.12, 0.62));
  const bannerSlots: number[][] = bannerTexts.map(() => []);
  barrierSlots.forEach((slot, i) => bannerSlots[Math.floor(slot.along / (barrierStep * 4)) % bannerTexts.length].push(i));
  const banners = bannerGeos.map((geo, k) => new THREE.InstancedMesh(geo, wideMat, bannerSlots[k].length));
  const bannerCounts = bannerTexts.map(() => 0);
  barrierSlots.forEach((slot, i) => {
    const u = frameAt(slot.along + barrierStep / 2);
    const x = pos.x + right.x * slot.side * barrierOffset;
    const z = pos.z + right.z * slot.side * barrierOffset;
    const y = pos.y + groundAt(u, slot.side, barrierOffset);
    dummy.position.set(x, y + 0.6, z);
    dummy.rotation.set(0, Math.atan2(tan.x, tan.z), 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    frames.setMatrixAt(i, dummy.matrix);
    const k = Math.floor(slot.along / (barrierStep * 4)) % bannerTexts.length;
    dummy.position.set(x - right.x * slot.side * 0.035, y + 0.62, z - right.z * slot.side * 0.035);
    dummy.rotation.set(0, Math.atan2(-right.x * slot.side, -right.z * slot.side), 0);
    dummy.updateMatrix();
    banners[k].setMatrixAt(bannerCounts[k]++, dummy.matrix);
  });
  frames.instanceMatrix.needsUpdate = true;
  scene.add(frames);
  banners.forEach((b) => {
    b.instanceMatrix.needsUpdate = true;
    scene.add(b);
  });

  // ---- Fans --------------------------------------------------------------
  const fans: Fan[] = [];
  const fanStep = isEco ? 1.9 : 1.05;
  const signCounts = signTexts.map(() => 0);
  const flagCounts = FLAGS.map(() => 0);
  for (let d = 0; d < loopLength; d += fanStep) {
    const h = heightAt(d);
    const fenced = isFenced(d);
    // Pass: thicker towards the top. Cyclocross: all round the lap, more on the
    // ramps and packed at the finish.
    const density = cross
      ? fenced
        ? 0.97
        : 0.5 + smoothstep(0.45, 0.95, h) * 0.35 + Math.sin(d / 37) * 0.08
      : 0.04 + smoothstep(0.28, 0.86, h) * 0.92;
    for (const side of [1, -1]) {
      const rowsHere = density > 0.85 && !isEco ? 3 : density > 0.55 ? 2 : 1;
      for (let row = 0; row < rowsHere; row++) {
        const chance = row === 0 ? density : row === 1 ? density - 0.4 : 0.45;
        if (rand() > chance) continue;
        const along = d + rand() * fanStep * 0.8;
        const offset = (cross ? rhw + 1.2 : fenced ? rhw + 1.15 : rhw + 1.25) + row * 0.85 + rand() * 0.35;
        const u = frameAt(along);
        const y = pos.y + groundAt(u, side, offset) - 0.05;
        // Facing the road, turned a little towards the riders coming up.
        const fx = -right.x * side * 0.85 - tan.x * 0.5;
        const fz = -right.z * side * 0.85 - tan.z * 0.5;
        dummy.position.set(pos.x + right.x * side * offset, y, pos.z + right.z * side * offset);
        dummy.rotation.set(0, Math.atan2(fx, fz) + (rand() - 0.5) * 0.5, 0);
        dummy.scale.set(1, 0.92 + rand() * 0.16, 1);
        dummy.updateMatrix();
        const roll = rand();
        const kind = roll < 0.13 ? KIND_SIGN : roll < 0.21 ? KIND_FLAG : roll < 0.55 ? KIND_CHEER : KIND_CALM;
        let item = 0;
        let itemSlot = 0;
        if (kind === KIND_SIGN) {
          item = Math.floor(rand() * signTexts.length);
          itemSlot = signCounts[item]++;
        } else if (kind === KIND_FLAG) {
          item = Math.floor(rand() * FLAGS.length);
          itemSlot = flagCounts[item]++;
        }
        fans.push({
          along,
          chunk: 0,
          slot: 0,
          base: dummy.matrix.clone(),
          kind,
          phase: rand() * Math.PI * 2,
          rate: 0.8 + rand() * 0.5,
          item,
          itemSlot,
        });
      }
    }
  }
  fans.sort((a, b) => a.along - b.along);

  const legsGeo = track(new THREE.BoxGeometry(0.34, 0.86, 0.24));
  const torsoGeo = track(new THREE.BoxGeometry(0.46, 0.58, 0.28));
  const headGeo = track(new THREE.SphereGeometry(0.125, 8, 6));
  const hatGeo = cross ? track(new THREE.CylinderGeometry(0.115, 0.13, 0.14, 8)) : null;
  const armGeo = track(new THREE.BoxGeometry(0.09, ARM_LEN, 0.09));
  armGeo.translate(0, -ARM_LEN / 2, 0); // pivots at the shoulder
  const fanMat = track(new THREE.MeshLambertMaterial());
  const signGeos = signTexts.map((_, i) => small.plane(i, 1.0, 0.5));
  const signs = signGeos.map((geo, i) => new THREE.InstancedMesh(geo, smallMat, Math.max(1, signCounts[i])));
  const flagGeos = FLAGS.map((_, i) => {
    const geo = small.plane(flagBase + i, 0.95, 0.6);
    geo.translate(0.475, 0, 0); // hangs from the pole
    return geo;
  });
  const flags = flagGeos.map((geo, i) => new THREE.InstancedMesh(geo, smallMat, Math.max(1, flagCounts[i])));
  const flagTotal = flagCounts.reduce((s, n) => s + n, 0);
  const poles = new THREE.InstancedMesh(
    track(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 4)),
    track(new THREE.MeshLambertMaterial({ color: 0x78716c })),
    Math.max(1, flagTotal)
  );
  const poleIndex = new Map<Fan, number>();
  signs.forEach((m, i) => (m.count = signCounts[i]));
  flags.forEach((m, i) => (m.count = flagCounts[i]));
  poles.count = flagTotal;

  // Group fans by stretch of road.
  const chunks: Chunk[] = [];
  for (let first = 0; first < fans.length; ) {
    const chunkIndex = Math.floor(fans[first].along / CHUNK_METERS);
    let last = first;
    while (last < fans.length && Math.floor(fans[last].along / CHUNK_METERS) === chunkIndex) last++;
    const n = last - first;
    const chunk: Chunk = {
      hats: hatGeo ? new THREE.InstancedMesh(hatGeo, fanMat, n) : null,
      legs: new THREE.InstancedMesh(legsGeo, fanMat, n),
      torsos: new THREE.InstancedMesh(torsoGeo, fanMat, n),
      heads: new THREE.InstancedMesh(headGeo, fanMat, n),
      arms: new THREE.InstancedMesh(armGeo, fanMat, n * 2),
      start: chunkIndex * CHUNK_METERS,
      end: (chunkIndex + 1) * CHUNK_METERS,
      first,
      count: n,
    };
    for (let k = 0; k < n; k++) {
      const fan = fans[first + k];
      fan.chunk = chunks.length;
      fan.slot = k;
      const shirt = cross ? COATS[Math.floor(rand() * COATS.length)] : SHIRTS[Math.floor(rand() * SHIRTS.length)];
      chunk.hats?.setColorAt(k, color.setHex(BEANIES[Math.floor(rand() * BEANIES.length)]));
      chunk.torsos.setColorAt(k, color.setHex(shirt));
      chunk.arms.setColorAt(k * 2, color);
      chunk.arms.setColorAt(k * 2 + 1, color);
      chunk.legs.setColorAt(k, color.setHex(PANTS[Math.floor(rand() * PANTS.length)]));
      chunk.heads.setColorAt(k, color.setHex(SKIN[Math.floor(rand() * SKIN.length)]));
    }
    chunks.push(chunk);
    first = last;
  }
  let poleCount = 0;
  for (const fan of fans) if (fan.kind === KIND_FLAG) poleIndex.set(fan, poleCount++);

  // Places one fan: bob lifts them, arm angles 0 hanging down, PI straight up.
  const m = new THREE.Matrix4();
  const part = new THREE.Matrix4();
  const rot = new THREE.Matrix4();
  const lift = new THREE.Matrix4();
  const poseFan = (fan: Fan, bob: number, leftArm: number, rightArm: number, wave: number) => {
    const chunk = chunks[fan.chunk];
    lift.makeTranslation(0, bob, 0);
    m.multiplyMatrices(fan.base, lift);
    chunk.legs.setMatrixAt(fan.slot, part.multiplyMatrices(m, LEGS_AT));
    chunk.torsos.setMatrixAt(fan.slot, part.multiplyMatrices(m, TORSO_AT));
    chunk.heads.setMatrixAt(fan.slot, part.multiplyMatrices(m, HEAD_AT));
    chunk.hats?.setMatrixAt(fan.slot, part.multiplyMatrices(m, HAT_AT));
    part.makeTranslation(-SHOULDER_X, SHOULDER_Y, 0).multiply(rot.makeRotationZ(-leftArm));
    chunk.arms.setMatrixAt(fan.slot * 2, part.premultiply(m));
    part.makeTranslation(SHOULDER_X, SHOULDER_Y, 0).multiply(rot.makeRotationZ(rightArm));
    chunk.arms.setMatrixAt(fan.slot * 2 + 1, part.premultiply(m));
    if (fan.kind === KIND_SIGN) {
      part.makeTranslation(0, SHOULDER_Y + ARM_LEN + 0.2, 0.1);
      signs[fan.item].setMatrixAt(fan.itemSlot, part.premultiply(m));
    } else if (fan.kind === KIND_FLAG) {
      // Pole in the raised right hand, flag at its top.
      const hx = SHOULDER_X + Math.sin(rightArm) * ARM_LEN;
      const hy = SHOULDER_Y - Math.cos(rightArm) * ARM_LEN;
      part.makeTranslation(hx, hy + 0.55, 0.05);
      poles.setMatrixAt(poleIndex.get(fan)!, part.premultiply(m));
      part.makeTranslation(hx, hy + 1.1, 0.05).multiply(rot.makeRotationY(wave));
      flags[fan.item].setMatrixAt(fan.itemSlot, part.premultiply(m));
    }
  };

  // Rest pose, and how they move when the riders pass (excite 0-1).
  const animateFan = (fan: Fan, t: number, excite: number) => {
    const s = t * fan.rate + fan.phase;
    switch (fan.kind) {
      case KIND_CHEER: {
        const pump = Math.sin(s * 7);
        poseFan(fan, Math.max(0, pump) * 0.22 * excite, 2.5 + pump * 0.45 * excite, 2.5 - pump * 0.45 * excite, 0);
        break;
      }
      case KIND_SIGN:
        poseFan(fan, Math.max(0, Math.sin(s * 5)) * 0.12 * excite, 2.95, 2.95, 0);
        break;
      case KIND_FLAG:
        poseFan(fan, 0, 0.3 + Math.sin(s * 2) * 0.2 * excite, 2.75 + Math.sin(s * 4) * 0.12 * excite, Math.sin(s * 4.5) * (0.25 + 0.6 * excite));
        break;
      default:
        poseFan(fan, 0, 0.12 + Math.sin(s * 6) * 0.1 * excite, 0.12 - Math.sin(s * 6) * 0.1 * excite, 0);
    }
  };

  for (const fan of fans) animateFan(fan, 0, 0);
  const chunkMeshes = (chunk: Chunk) =>
    chunk.hats ? [chunk.legs, chunk.torsos, chunk.heads, chunk.arms, chunk.hats] : [chunk.legs, chunk.torsos, chunk.heads, chunk.arms];
  for (const chunk of chunks) {
    for (const mesh of chunkMeshes(chunk)) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
  }
  for (const mesh of [...signs, ...flags, poles]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }

  // ---- Names painted on the road on the way up -----------------------------
  const roadGeos = ROAD_TEXTS.map((_, i) => wide.plane(roadBase + i, 3.2, 6));
  // Seen almost edge on, the letters thin out in the smaller mipmaps: blended,
  // not cut out, or they would vanish a few meters ahead.
  const paintMat = track(
    new THREE.MeshLambertMaterial({
      map: wide.texture,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const basis = new THREE.Matrix4();
  const normal = new THREE.Vector3();
  for (let d = 30, k = 0; !cross && d < loopLength; d += 60 + ((d * 7) % 35)) {
    const h = heightAt(d);
    if (h < 0.3) continue;
    frameAt(d);
    // Climbing side only: the road goes up ahead.
    if (tan.y <= 0.004) continue;
    const lateral = (k % 3 === 0 ? 0 : k % 3 === 1 ? 0.4 : -0.4) * rhw;
    normal.crossVectors(right, tan).normalize();
    basis.makeBasis(right, tan, normal);
    basis.setPosition(pos.x + right.x * lateral, pos.y + 0.1, pos.z + right.z * lateral);
    const mesh = new THREE.Mesh(roadGeos[(k * 7) % ROAD_TEXTS.length], paintMat);
    basis.decompose(mesh.position, mesh.quaternion, mesh.scale);
    scene.add(mesh);
    k++;
  }

  // ---- Mountain prize arch at the pass, finish arch on the cross course ----
  {
    frameAt(cross ? finishAlong : summitAlong);
    const span = rhw + 1.0;
    const pillarMat = track(new THREE.MeshLambertMaterial({ color: 0xdc2626 }));
    const pillarGeo = track(new THREE.BoxGeometry(0.45, 5.6, 0.45));
    for (const side of [1, -1]) {
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(pos.x + right.x * side * span, pos.y + 2.8, pos.z + right.z * side * span);
      scene.add(pillar);
    }
    const bannerGeo = wide.plane(archCell, span * 2, 1.3);
    for (const facing of [-1, 1]) {
      const banner = new THREE.Mesh(bannerGeo, wideMat);
      banner.position.set(pos.x + tan.x * facing * 0.04, pos.y + 5.0, pos.z + tan.z * facing * 0.04);
      banner.rotation.set(0, Math.atan2(tan.x * facing, tan.z * facing), 0);
      scene.add(banner);
    }
  }

  // ---- TV motorbike ahead of the breakaway --------------------------------
  const moto = new THREE.Group();
  {
    const dark = track(new THREE.MeshLambertMaterial({ color: 0x1f2937 }));
    const white = track(new THREE.MeshLambertMaterial({ color: 0xf8fafc }));
    const jacket = track(new THREE.MeshLambertMaterial({ color: 0xfacc15 }));
    const tire = track(new THREE.TorusGeometry(0.3, 0.08, 6, 14));
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      moto.add(mesh);
      return mesh;
    };
    for (const z of [0.75, -0.75]) add(tire, dark, 0, 0.38, z).rotation.y = Math.PI / 2;
    add(track(new THREE.BoxGeometry(0.42, 0.45, 1.4)), white, 0, 0.72, 0);
    add(track(new THREE.BoxGeometry(0.5, 0.3, 0.5)), dark, 0, 1.05, -0.62); // top case
    add(track(new THREE.BoxGeometry(0.44, 0.6, 0.3)), jacket, 0, 1.35, 0.25); // pilot
    add(track(new THREE.SphereGeometry(0.15, 8, 6)), white, 0, 1.8, 0.27);
    add(track(new THREE.BoxGeometry(0.44, 0.6, 0.3)), jacket, 0, 1.45, -0.25); // camera operator, facing back
    add(track(new THREE.SphereGeometry(0.15, 8, 6)), dark, 0, 1.9, -0.27);
    add(track(new THREE.BoxGeometry(0.2, 0.24, 0.55)), dark, 0.2, 1.82, -0.45); // camera on the shoulder
    if (!cross) scene.add(moto);
  }

  // ---- A fan running beside the riders -----------------------------------
  const runner = new THREE.Group();
  const runnerShirt = track(new THREE.MeshLambertMaterial({ color: 0xdc2626 }));
  const runnerLegs: THREE.Mesh[] = [];
  const runnerArms: THREE.Mesh[] = [];
  {
    const legGeo = track(new THREE.BoxGeometry(0.15, 0.86, 0.15));
    legGeo.translate(0, -0.43, 0);
    const shorts = track(new THREE.MeshLambertMaterial({ color: 0x111827 }));
    const skin = track(new THREE.MeshLambertMaterial({ color: SKIN[1] }));
    for (const x of [-0.1, 0.1]) {
      const leg = new THREE.Mesh(legGeo, shorts);
      leg.position.set(x, 0.86, 0);
      runner.add(leg);
      runnerLegs.push(leg);
    }
    const torso = new THREE.Mesh(torsoGeo, runnerShirt);
    torso.position.y = 1.13;
    runner.add(torso);
    const head = new THREE.Mesh(headGeo, skin);
    head.position.y = 1.58;
    runner.add(head);
    for (const x of [-SHOULDER_X, SHOULDER_X]) {
      const arm = new THREE.Mesh(armGeo, runnerShirt);
      arm.position.set(x, SHOULDER_Y, 0);
      runner.add(arm);
      runnerArms.push(arm);
    }
    // A big flag held up in the right hand.
    const flag = new THREE.Mesh(flagGeos[6], smallMat);
    flag.scale.set(1.3, 1.3, 1);
    flag.position.set(0, -ARM_LEN - 0.1, 0);
    flag.rotation.set(Math.PI, 0, 0);
    runnerArms[1].add(flag);
    runner.visible = false;
    scene.add(runner);
  }
  const runnerColors = [0xdc2626, 0xf97316, 0x16a34a, 0x2563eb, 0xfacc15];
  const runnerState = { active: false, along: 0, startedAt: 0, nextAlong: 400, running: false };

  // ---- Cyclocross: course tape, team tents, falling snow -------------------
  if (cross) {
    // Red and white tape on stakes all round the lap, except where the barriers are.
    const tapeStep = isEco ? 6 : 4;
    const tapeOffset = rhw + 0.7;
    const slots: { along: number; side: number }[] = [];
    for (let d = 0; d < loopLength; d += tapeStep) {
      if (!isFenced(d) && !isFenced(d + tapeStep)) for (const side of [1, -1]) slots.push({ along: d, side });
    }
    const stakes = new THREE.InstancedMesh(
      track(new THREE.BoxGeometry(0.06, 1.0, 0.06)),
      track(new THREE.MeshLambertMaterial({ color: isNight ? 0x57534e : 0xa8a29e })),
      slots.length
    );
    const tape = new THREE.InstancedMesh(
      track(new THREE.BoxGeometry(0.015, 0.07, 1)),
      track(new THREE.MeshLambertMaterial()),
      slots.length
    );
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    slots.forEach((slot, i) => {
      frameAt(slot.along);
      a.set(pos.x + right.x * slot.side * tapeOffset, pos.y, pos.z + right.z * slot.side * tapeOffset);
      frameAt(slot.along + tapeStep);
      b.set(pos.x + right.x * slot.side * tapeOffset, pos.y, pos.z + right.z * slot.side * tapeOffset);
      dummy.position.set(a.x, a.y + 0.45, a.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stakes.setMatrixAt(i, dummy.matrix);
      // Sags a little between the stakes.
      dummy.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.82, (a.z + b.z) / 2);
      dummy.lookAt(b.x, b.y + 0.82, b.z);
      dummy.scale.set(1, 1, a.distanceTo(b));
      dummy.updateMatrix();
      tape.setMatrixAt(i, dummy.matrix);
      tape.setColorAt(i, color.setHex(Math.floor(slot.along / tapeStep) % 2 === 0 ? 0xdc2626 : 0xf8fafc));
    });
    stakes.instanceMatrix.needsUpdate = true;
    tape.instanceMatrix.needsUpdate = true;
    if (tape.instanceColor) tape.instanceColor.needsUpdate = true;
    scene.add(stakes, tape);

    // Team tents behind the crowd: a roof on four legs.
    const tentAlongs: { along: number; side: number }[] = [];
    for (let d = 40; d < loopLength; d += 110 + rand() * 90) tentAlongs.push({ along: d, side: rand() > 0.5 ? 1 : -1 });
    const roofs = new THREE.InstancedMesh(
      track(new THREE.ConeGeometry(2.3, 1.1, 4)),
      track(new THREE.MeshLambertMaterial({ flatShading: true })),
      tentAlongs.length
    );
    const tentLegs = new THREE.InstancedMesh(
      track(new THREE.BoxGeometry(0.07, 2.1, 0.07)),
      track(new THREE.MeshLambertMaterial({ color: 0x9ca3af })),
      tentAlongs.length * 4
    );
    const tentColors = [0x0f766e, 0xdc2626, 0x1d4ed8, 0xfacc15, 0x111827, 0xf97316];
    tentAlongs.forEach((tent, i) => {
      frameAt(tent.along);
      const off = rhw + 7 + rand() * 3;
      const cx = pos.x + right.x * tent.side * off;
      const cz = pos.z + right.z * tent.side * off;
      const yaw = Math.atan2(tan.x, tan.z) + Math.PI / 4;
      dummy.position.set(cx, pos.y + 2.55, cz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      roofs.setMatrixAt(i, dummy.matrix);
      roofs.setColorAt(i, color.setHex(tentColors[i % tentColors.length]));
      for (let k = 0; k < 4; k++) {
        const ang = yaw + (k * Math.PI) / 2;
        dummy.position.set(cx + Math.sin(ang) * 1.6, pos.y + 1.0, cz + Math.cos(ang) * 1.6);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        tentLegs.setMatrixAt(i * 4 + k, dummy.matrix);
      }
    });
    roofs.instanceMatrix.needsUpdate = true;
    if (roofs.instanceColor) roofs.instanceColor.needsUpdate = true;
    tentLegs.instanceMatrix.needsUpdate = true;
    scene.add(roofs, tentLegs);
  }

  // Snow falling round the riders: a box of flakes that follows them.
  const snow = cross
    ? (() => {
        const count = isEco ? 700 : 1600;
        const span = 60;
        const height = 26;
        const flakes = new Float32Array(count * 3);
        const drift = new Float32Array(count);
        for (let i = 0; i < count; i++) {
          flakes[i * 3] = (rand() - 0.5) * span;
          flakes[i * 3 + 1] = rand() * height;
          flakes[i * 3 + 2] = (rand() - 0.5) * span;
          drift[i] = rand() * Math.PI * 2;
        }
        const geo = track(new THREE.BufferGeometry());
        const attr = new THREE.BufferAttribute(flakes, 3);
        attr.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('position', attr);
        const points = new THREE.Points(
          geo,
          track(
            new THREE.PointsMaterial({
              color: 0xffffff,
              map: flakeTexture(),
              alphaTest: 0.05,
              size: 0.12,
              transparent: true,
              opacity: isNight ? 0.6 : 0.9,
              depthWrite: false,
            })
          )
        );
        points.frustumCulled = false;
        scene.add(points);
        // A soft round flake instead of a square.
        function flakeTexture() {
          const canvas = document.createElement('canvas');
          canvas.width = canvas.height = 32;
          const ctx = canvas.getContext('2d')!;
          const g = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
          g.addColorStop(0, 'rgba(255,255,255,1)');
          g.addColorStop(0.5, 'rgba(255,255,255,0.8)');
          g.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, 32, 32);
          return track(new THREE.CanvasTexture(canvas));
        }
        let clock = 0;
        // Brings a value into [-size/2, size/2).
        const wrapIn = (v: number, size: number) => ((((v + size / 2) % size) + size) % size) - size / 2;
        return {
          update: (dt: number, playerAlong: number) => {
            clock += dt;
            // Flakes stay where they are in the world and wrap round a box
            // centred a little ahead of the riders, so the riders move through them.
            frameAt(playerAlong + span * 0.3);
            const cx = pos.x;
            const cz = pos.z;
            const floor = pos.y - 2;
            for (let i = 0; i < count; i++) {
              const j = i * 3;
              let x = flakes[j] + Math.sin(clock * 0.8 + drift[i]) * dt * 0.3;
              let y = flakes[j + 1] - dt * (1.1 + (i % 5) * 0.12);
              let z = flakes[j + 2];
              x = cx + wrapIn(x - cx, span);
              z = cz + wrapIn(z - cz, span);
              y = floor + height / 2 + wrapIn(y - floor - height / 2, height);
              flakes[j] = x;
              flakes[j + 1] = y;
              flakes[j + 2] = z;
            }
            attr.needsUpdate = true;
          },
        };
      })()
    : null;

  // ---- Every frame -------------------------------------------------------
  const visibleBehind = 30;
  const visibleAhead = isEco ? 260 : 340;
  const animBehind = 8;
  const animAhead = isEco ? 45 : 75;
  const update = (t: number, dt: number, playerAlong: number, speedMps: number) => {
    // Which stretches are drawn, and the fans the riders are passing.
    for (const chunk of chunks) {
      const near = wrap(chunk.end - playerAlong);
      const far = wrap(chunk.start - playerAlong);
      const shown = near > -visibleBehind && far < visibleAhead;
      for (const mesh of chunkMeshes(chunk)) mesh.visible = shown;
      if (!shown || near < -animBehind || far > animAhead) continue;
      for (let k = 0; k < chunk.count; k++) {
        const fan = fans[chunk.first + k];
        const delta = wrap(fan.along - playerAlong);
        if (delta < -animBehind || delta > animAhead) continue;
        animateFan(fan, t, 1 - Math.min(1, Math.abs(delta) / animAhead) ** 2);
      }
      for (const mesh of chunkMeshes(chunk)) mesh.instanceMatrix.needsUpdate = true;
    }
    for (const mesh of signs) mesh.instanceMatrix.needsUpdate = true;
    for (const mesh of flags) mesh.instanceMatrix.needsUpdate = true;
    poles.instanceMatrix.needsUpdate = true;

    if (snow) snow.update(dt, playerAlong);
    if (cross) return;

    // The motorbike keeps ahead of the group.
    const motoAlong = playerAlong + 15 + Math.sin(t * 0.17) * 3;
    frameAt(motoAlong);
    moto.position.set(pos.x + right.x * 0.1 * rhw, pos.y + 0.08, pos.z + right.z * 0.1 * rhw);
    moto.lookAt(moto.position.x + tan.x, moto.position.y + tan.y, moto.position.z + tan.z);

    // The running fan: waits by the road, sprints beside the riders for a few
    // seconds, then gives up. Not where the barriers are.
    if (!runnerState.active && wrap(runnerState.nextAlong - playerAlong) < 40 && wrap(runnerState.nextAlong - playerAlong) > 20) {
      const h = heightAt(runnerState.nextAlong);
      if (h > 0.3 && !isFenced(runnerState.nextAlong)) {
        runnerState.active = true;
        runnerState.running = false;
        runnerState.along = runnerState.nextAlong;
        runnerShirt.color.setHex(runnerColors[Math.floor(rand() * runnerColors.length)]);
      } else {
        runnerState.nextAlong += 150;
      }
    }
    if (runnerState.active) {
      const delta = wrap(runnerState.along - playerAlong);
      if (!runnerState.running && delta < 5) {
        runnerState.running = true;
        runnerState.startedAt = t;
      }
      const runFor = t - runnerState.startedAt;
      let runSpeed = 0;
      if (runnerState.running) {
        // Keeps pace for six seconds, then slows down and drops back.
        runSpeed = runFor < 6 ? speedMps * 1.02 : speedMps * Math.max(0, 1 - (runFor - 6) * 0.5);
        runnerState.along += runSpeed * dt;
      }
      frameAt(runnerState.along);
      const lateral = -(rhw - 0.35);
      runner.position.set(pos.x + right.x * lateral, pos.y + 0.08, pos.z + right.z * lateral);
      if (runnerState.running) {
        runner.lookAt(runner.position.x + tan.x, runner.position.y, runner.position.z + tan.z);
      } else {
        runner.lookAt(runner.position.x - tan.x, runner.position.y, runner.position.z - tan.z);
      }
      const stride = runSpeed > 0.3 ? Math.sin(t * 11) : 0;
      runnerLegs[0].rotation.x = stride * 0.7;
      runnerLegs[1].rotation.x = -stride * 0.7;
      runnerArms[0].rotation.set(-stride * 0.8, 0, -0.2);
      runnerArms[1].rotation.set(0, 0, 2.9 + Math.sin(t * 6) * 0.15);
      runner.position.y += runSpeed > 0.3 ? Math.abs(stride) * 0.08 : Math.max(0, Math.sin(t * 7)) * 0.2;
      runner.visible = true;
      if (delta < -12) {
        runnerState.active = false;
        runner.visible = false;
        runnerState.nextAlong = runnerState.along + 350 + rand() * 500;
      }
    }
  };

  return { isFenced, update };
}
