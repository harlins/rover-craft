export interface V2 { x: number; y: number }
export interface Seg { ax: number; ay: number; bx: number; by: number; limit?: boolean }

/** race: laps on a loop. stop: cross the line, then halt before touching the end barrier. combat: last one standing. */
export type MissionType = 'race' | 'stop' | 'combat';

export interface TrackDef {
  id: string;
  mission: MissionType;
  name: string;
  desc: string;
  level: 'Mudah' | 'Sedang' | 'Sulit';
  width: number;
  laps: number;
  theme: 'meadow' | 'desert' | 'dusk' | 'beach' | 'snow';
  /** Centre line; for combat the outline of the arena, clockwise seen from above. */
  points: [number, number][];
  /** stop missions: metres between the finish line and the end barrier. */
  zone?: number;
  /** Brick piles: position along the lap (0..1), lateral offset (m, + = right), size (m). */
  obstacles: { at: number; side: number; size: number }[];
  /** combat only: brick piles at fixed places [x, y, size, degrees]. */
  crates?: [number, number, number, number?][];
  /** combat only: starting places [x, y]; crafts face the middle. */
  spawns?: [number, number][];
}

export interface Track extends TrackDef {
  closed: boolean;
  arena: boolean;
  starts: { x: number; y: number; h: number }[];
  /** Sample index where crafts start, and where the finish line is painted. */
  startIdx: number;
  finishIdx: number;
  finishSeg: Seg;
  /** Evenly spaced centre line samples (loops do not repeat the first point). */
  center: V2[];
  spacing: number;
  length: number;
  walls: { left: V2[]; right: V2[] };
  boxes: { x: number; y: number; heading: number; size: number }[];
  segs: Seg[];
}

export const TRACKS: TrackDef[] = [
  {
    id: 'oval', mission: 'race', name: 'Lapangan Oval', level: 'Mudah', theme: 'meadow', width: 13, laps: 2,
    desc: 'Lebar dengan tikungan landai. Dua proximity sensor sudah cukup.',
    points: [[0, 0], [45, 0], [78, 12], [88, 40], [74, 66], [40, 72], [0, 66], [-34, 72], [-62, 58], [-68, 32], [-52, 6], [-25, 0]],
    obstacles: [],
  },
  {
    id: 'gurun', mission: 'race', name: 'Kelok Gurun', level: 'Sedang', theme: 'desert', width: 12, laps: 2,
    desc: 'Tikungan berganti arah terus. Craft yang terlalu kencang akan melebar.',
    points: [[0, 0], [35, 0], [62, 10], [66, 36], [48, 54], [50, 78], [76, 92], [74, 120], [44, 130], [14, 118], [6, 90], [-14, 72], [-40, 78], [-64, 64], [-62, 36], [-40, 22], [-28, 4]],
    obstacles: [],
  },
  {
    id: 'pabrik', mission: 'race', name: 'Gudang Bata', level: 'Sulit', theme: 'dusk', width: 12, laps: 2,
    desc: 'Tikungan rapat dan tumpukan bata di tengah jalan.',
    points: [[0, 0], [40, 0], [72, 4], [84, 26], [68, 44], [36, 42], [16, 54], [24, 76], [56, 80], [80, 94], [72, 118], [40, 124], [4, 116], [-20, 96], [-26, 66], [-46, 46], [-50, 18], [-30, 2]],
    obstacles: [
      { at: 0.09, side: 3.4, size: 2 },
      { at: 0.3, side: -3.2, size: 2 },
      { at: 0.55, side: 3.2, size: 2 },
      { at: 0.76, side: -3.4, size: 2 },
      { at: 0.9, side: 3.4, size: 2 },
    ],
  },
  {
    id: 'pantai', mission: 'race', name: 'Tanjung Pasir', level: 'Mudah', theme: 'beach', width: 14, laps: 2,
    desc: 'Satu lurusan panjang untuk adu top speed, lalu tikungan besar.',
    points: [[0, 0], [60, 0], [110, 4], [134, 26], [124, 54], [92, 60], [60, 50], [26, 54], [-8, 66], [-44, 60], [-60, 34], [-44, 8]],
    obstacles: [],
  },
  {
    id: 'salju', mission: 'race', name: 'Puncak Salju', level: 'Sulit', theme: 'snow', width: 10, laps: 2,
    desc: 'Jalur paling sempit dengan dua tikungan balik.',
    points: [[0, 0], [32, 0], [58, 8], [64, 30], [44, 42], [14, 38], [-8, 48], [-6, 70], [20, 78], [52, 74], [72, 88], [66, 112], [34, 118], [-4, 112], [-36, 100], [-48, 70], [-46, 36], [-30, 8]],
    obstacles: [],
  },
  {
    id: 'rem1', mission: 'stop', name: 'Garis Pertama', level: 'Mudah', theme: 'meadow', width: 12, laps: 1, zone: 20,
    desc: 'Lurus 90 meter. Berhenti di zona 18 meter setelah garis finish.',
    points: [[0, 0], [36, 0], [72, 0], [114, 0]],
    obstacles: [],
  },
  {
    id: 'rem2', mission: 'stop', name: 'Dermaga', level: 'Sedang', theme: 'beach', width: 12, laps: 1, zone: 16,
    desc: 'Dua tikungan, lalu dermaga dengan zona berhenti 14 meter.',
    points: [[0, 0], [36, 0], [62, 12], [74, 36], [92, 56], [120, 62], [160, 62]],
    obstacles: [],
  },
  {
    id: 'rem3', mission: 'stop', name: 'Bibir Tebing', level: 'Sulit', theme: 'dusk', width: 11, laps: 1, zone: 12,
    desc: 'Lurusan panjang mengundang ngebut, tapi zona berhentinya cuma 10 meter.',
    points: [[0, 0], [30, 0], [52, 14], [54, 40], [74, 58], [104, 58], [150, 58], [204, 58]],
    obstacles: [{ at: 0.45, side: -3, size: 2 }],
  },
];

export const ARENAS: TrackDef[] = [
  {
    id: 'alun', mission: 'combat', name: 'Alun-Alun', level: 'Mudah', theme: 'meadow', width: 0, laps: 1,
    desc: 'Terbuka dengan empat tumpukan bata. Radar jarang terhalang.',
    points: [[-28, -20], [28, -20], [28, 20], [-28, 20]], obstacles: [],
    crates: [[-11, -7, 3], [11, 7, 3], [-11, 8, 3], [11, -8, 3]],
    spawns: [[-23, -15], [23, 15], [-23, 15], [23, -15]],
  },
  {
    id: 'benteng', mission: 'combat', name: 'Benteng Gurun', level: 'Sedang', theme: 'desert', width: 0, laps: 1,
    desc: 'Benteng di tengah menutup pandangan. Musuh sering muncul dari balik sudut.',
    points: [[-20, -26], [20, -26], [32, -13], [32, 13], [20, 26], [-20, 26], [-32, 13], [-32, -13]], obstacles: [],
    crates: [[-3, -3, 4], [3, 3, 4], [-3, 3, 4], [3, -3, 4], [-17, 0, 3, 45], [17, 0, 3, 45], [0, -16, 3, 45], [0, 16, 3, 45]],
    spawns: [[-25, 0], [25, 0], [0, -22], [0, 22]],
  },
  {
    id: 'gang', mission: 'combat', name: 'Gang Bata', level: 'Sulit', theme: 'dusk', width: 0, laps: 1,
    desc: 'Sempit dan penuh bata. Senjata jarak dekat berbahaya di sini.',
    points: [[-24, -18], [24, -18], [24, 18], [-24, 18]], obstacles: [],
    crates: [[-13, -6, 4], [0, -9, 4], [13, -6, 4], [-13, 6, 4], [0, 9, 4], [13, 6, 4], [0, 0, 3, 45]],
    spawns: [[-20, -14], [20, 14], [20, -14], [-20, 14]],
  },
];

export const MAPS: TrackDef[] = [...TRACKS, ...ARENAS];

/** Split a closed outline into pieces of about 2 m, which is what the collision check expects. */
function outline(pts: [number, number][]): V2[] {
  return pts.flatMap(([ax, ay], i) => {
    const [bx, by] = pts[(i + 1) % pts.length];
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 2));
    return Array.from({ length: n }, (_, k) => ({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n }));
  });
}

function buildArena(def: TrackDef): Track {
  const center = outline(def.points);
  const boxes = def.crates!.map(([x, y, size, deg = 0]) => ({ x, y, size, heading: (deg * Math.PI) / 180 }));
  const loops = [center, ...boxes.map((b) => {
    const [c, s, r] = [Math.cos(b.heading), Math.sin(b.heading), b.size / 2];
    return outline([[r, r], [-r, r], [-r, -r], [r, -r]].map(([u, v]) => [b.x + u * c - v * s, b.y + u * s + v * c]));
  })];
  const segs = loops.flatMap((l) => l.map((a, i) => {
    const b = l[(i + 1) % l.length];
    return { ax: a.x, ay: a.y, bx: b.x, by: b.y };
  }));
  return {
    ...def, closed: true, arena: true, center, boxes, segs, spacing: 2, length: center.length * 2, startIdx: 0, finishIdx: 0,
    finishSeg: { ax: 0, ay: 0, bx: 0, by: 0 }, walls: { left: center, right: [] },
    starts: def.spawns!.map(([x, y]) => ({ x, y, h: Math.atan2(-y, -x) })),
  };
}

/** Point in polygon, for arenas. */
export function insideArena(t: Track, x: number, y: number): boolean {
  let hit = false;
  t.points.forEach(([ax, ay], i) => {
    const [bx, by] = t.points[(i + 1) % t.points.length];
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) hit = !hit;
  });
  return hit;
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
}

function samplePath(pts: [number, number][], spacing: number, closed: boolean): { pts: V2[]; length: number } {
  const n = pts.length;
  const raw: V2[] = [];
  const at = (i: number): [number, number] => {
    if (closed) return pts[(i + n) % n];
    // Open paths continue straight past their ends.
    if (i < 0) return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
    if (i >= n) return [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]];
    return pts[i];
  };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 40; k++) raw.push({ x: catmull(a[0], b[0], c[0], d[0], k / 40), y: catmull(a[1], b[1], c[1], d[1], k / 40) });
  }
  raw.push(closed ? raw[0] : { x: pts[n - 1][0], y: pts[n - 1][1] });
  const cum = [0];
  for (let i = 1; i < raw.length; i++) cum.push(cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y));
  const length = cum[cum.length - 1];
  const count = Math.round(length / spacing);
  const out: V2[] = [];
  let j = 0;
  for (let i = 0; i < count; i++) {
    const s = (i / (closed ? count : count - 1)) * length;
    while (j < cum.length - 2 && cum[j + 1] < s) j++;
    const f = (s - cum[j]) / (cum[j + 1] - cum[j]);
    out.push({ x: raw[j].x + (raw[j + 1].x - raw[j].x) * f, y: raw[j].y + (raw[j + 1].y - raw[j].y) * f });
  }
  return { pts: out, length };
}

export function tangentAt(center: V2[], i: number): V2 {
  const n = center.length;
  // Paths whose ends are far apart are open: clamp instead of wrapping.
  const closed = Math.hypot(center[0].x - center[n - 1].x, center[0].y - center[n - 1].y) < 4;
  const a = center[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
  const b = center[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
}

const cache = new Map<string, Track>();

export function getTrack(id: string): Track {
  const hit = cache.get(id);
  if (hit) return hit;
  const def = MAPS.find((t) => t.id === id);
  if (!def) throw new Error(`Track tidak dikenal: ${id}`);
  if (def.mission === 'combat') {
    const arena = buildArena(def);
    cache.set(id, arena);
    return arena;
  }
  const closed = def.mission === 'race';
  const { pts: center, length } = samplePath(def.points, 2, closed);
  const spacing = length / (closed ? center.length : center.length - 1);
  const half = def.width / 2;

  const offset = (side: number) =>
    center
      .map((p, i) => {
        const t = tangentAt(center, i);
        return { x: p.x - t.y * side, y: p.y + t.x * side };
      })
      // On tight inner bends the offset curve folds over itself; drop the folded part.
      .filter((q) => center.every((c) => Math.hypot(c.x - q.x, c.y - q.y) > half - 0.15));

  const walls = { left: offset(-half), right: offset(half) };
  const boxes = def.obstacles.map((o) => {
    const i = Math.floor(o.at * center.length);
    const t = tangentAt(center, i);
    return { x: center[i].x - t.y * o.side, y: center[i].y + t.x * o.side, heading: Math.atan2(t.y, t.x), size: o.size };
  });

  const segs: Seg[] = [];
  const chain = (pts: V2[], close: boolean) => {
    for (let i = 0; i < pts.length - (close ? 0 : 1); i++) {
      const b = pts[(i + 1) % pts.length];
      segs.push({ ax: pts[i].x, ay: pts[i].y, bx: b.x, by: b.y });
    }
  };
  const loop = (pts: V2[]) => chain(pts, true);
  chain(walls.left, closed);
  chain(walls.right, closed);
  if (!closed) {
    const [l0, r0, l1, r1] = [walls.left[0], walls.right[0], walls.left.at(-1)!, walls.right.at(-1)!];
    segs.push({ ax: l0.x, ay: l0.y, bx: r0.x, by: r0.y });
    segs.push({ ax: l1.x, ay: l1.y, bx: r1.x, by: r1.y, limit: true });
  }
  for (const b of boxes) {
    const [c, s, r] = [Math.cos(b.heading), Math.sin(b.heading), b.size / 2];
    loop([[r, r], [-r, r], [-r, -r], [r, -r]].map(([u, v]) => ({ x: b.x + u * c - v * s, y: b.y + u * s + v * c })));
  }

  const startIdx = closed ? 0 : 3;
  const finishIdx = closed ? 0 : center.length - 1 - Math.round(def.zone! / spacing);
  const fp = center[finishIdx];
  const ft = tangentAt(center, finishIdx);
  const finishSeg = { ax: fp.x + ft.y * half, ay: fp.y - ft.x * half, bx: fp.x - ft.y * half, by: fp.y + ft.x * half };
  const track: Track = { ...def, closed, arena: false, starts: [], startIdx, finishIdx, finishSeg, center, spacing, length, walls, boxes, segs };
  cache.set(id, track);
  return track;
}

export function raycast(segs: Seg[], ox: number, oy: number, dx: number, dy: number, range: number): number {
  let best = Infinity;
  for (const s of segs) {
    const ex = s.bx - s.ax;
    const ey = s.by - s.ay;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = s.ax - ox;
    const wy = s.ay - oy;
    const t = (wx * ey - wy * ex) / den;
    const u = (wx * dy - wy * dx) / den;
    if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
  }
  return best <= range ? best : Infinity;
}

export function rayCircle(ox: number, oy: number, dx: number, dy: number, cx: number, cy: number, r: number): number {
  const b = (cx - ox) * dx + (cy - oy) * dy;
  const d2 = (cx - ox) ** 2 + (cy - oy) ** 2 - b * b;
  if (d2 > r * r) return Infinity;
  const t = b - Math.sqrt(r * r - d2);
  return t >= 0 ? t : b >= 0 ? 0 : Infinity;
}

/** Project onto the centre line near sample `hint`. Returns fractional sample index and lateral offset (+ = right). */
export function project(track: Track, x: number, y: number, hint: number, window = 10): { i: number; side: number } {
  const n = track.center.length;
  let best = { d: Infinity, i: hint, side: 0 };
  for (let k = -window; k <= window; k++) {
    let i = Math.floor(hint) + k;
    if (track.closed) i = ((i % n) + n) % n;
    else if (i < 0 || i >= n - 1) continue;
    const a = track.center[i];
    const b = track.center[(i + 1) % n];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const l2 = ex * ex + ey * ey;
    const f = Math.max(0, Math.min(1, ((x - a.x) * ex + (y - a.y) * ey) / l2));
    const px = x - (a.x + ex * f);
    const py = y - (a.y + ey * f);
    const d = Math.hypot(px, py);
    if (d < best.d) best = { d, i: i + f, side: Math.sign(ex * py - ey * px) * d };
  }
  return { i: track.closed ? best.i % n : best.i, side: best.side };
}
