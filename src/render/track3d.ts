import * as THREE from 'three';
import { mulberry32 } from '../sim/logic';
import { insideArena, tangentAt, type Track, type V2 } from '../sim/track';
import { plastic } from './parts3d';

export const THEMES: Record<Track['theme'], { sky: string; ground: string; wall: [string, string]; tree: string[]; trunk: string; road: string }> = {
  meadow: { sky: '#bfe3f5', ground: '#6db353', wall: ['#d7263d', '#f5f7f8'], tree: ['#2e8b45', '#3fa857'], trunk: '#8a5a33', road: '#4a525a' },
  desert: { sky: '#f8dfb6', ground: '#e2ab62', wall: ['#0a6ebd', '#f5f7f8'], tree: ['#4f9a4a', '#5dae55'], trunk: '#4f9a4a', road: '#5a4f49' },
  dusk: { sky: '#e9a58c', ground: '#6d7fa3', wall: ['#f2b705', '#23292f'], tree: ['#c2553b', '#a8452f'], trunk: '#a8452f', road: '#3c4250' },
  beach: { sky: '#a9e2f2', ground: '#efd79b', wall: ['#12a5a0', '#f5f7f8'], tree: ['#2f9e5c', '#46b571'], trunk: '#a9743f', road: '#565d64' },
  snow: { sky: '#d3e4f2', ground: '#eef3f7', wall: ['#0a6ebd', '#d7263d'], tree: ['#2c6e57', '#f7fafc'], trunk: '#7a5236', road: '#59636d' },
};

function studTexture(color: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = color;
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = 'rgba(0,0,0,.13)';
  x.beginPath(); x.arc(69, 70, 38, 0, 7); x.fill();
  x.fillStyle = color;
  x.beginPath(); x.arc(64, 64, 38, 0, 7); x.fill();
  x.strokeStyle = 'rgba(255,255,255,.22)';
  x.lineWidth = 5;
  x.beginPath(); x.arc(64, 64, 36, Math.PI * 0.95, Math.PI * 1.65); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function patternTexture(draw: (x: CanvasRenderingContext2D) => void, w = 64, h = 64) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.anisotropy = 8;
  return t;
}

/** Flat strip following the centre line between two lateral offsets. */
function ribbon(track: Track, from: number, to: number, a: number, b: number, y: number, mat: THREE.Material) {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const n = track.center.length;
  for (let i = from; i <= to; i++) {
    const p = track.center[i % n];
    const t = tangentAt(track.center, i % n);
    for (const s of [a, b]) {
      pos.push(p.x - t.y * s, y, p.y + t.x * s);
      uv.push((i * track.spacing) / 2, s / 2);
    }
    if (i < to) {
      const k = (i - from) * 2;
      idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true;
  return m;
}

type Flat = (color: string) => THREE.MeshStandardMaterial;

function paveArena(track: Track, g: THREE.Group, flat: Flat) {
  const lay = (geo: THREE.BufferGeometry, color: string, y: number, x = 0, z = 0) => {
    const m = new THREE.Mesh(geo.rotateX(Math.PI / 2), flat(color));
    m.position.set(x, y, z);
    m.receiveShadow = true;
    g.add(m);
  };
  const shape = new THREE.Shape(track.points.map(([x, y]) => new THREE.Vector2(x, y)));
  lay(new THREE.ShapeGeometry(shape), THEMES[track.theme].road, 0);
  lay(new THREE.RingGeometry(5.6, 6, 48), '#e9eef1', 0.012);
  for (const s of track.starts) lay(new THREE.RingGeometry(1.9, 2.2, 32), '#f2c11d', 0.012, s.x, s.y);
}

function paveRoad(track: Track, g: THREE.Group, flat: Flat) {
  const th = THEMES[track.theme];
  const half = track.width / 2;
  const n = track.center.length;
  const last = track.closed ? n : n - 1;
  g.add(ribbon(track, 0, last, -half, half, 0, flat(th.road)));
  g.add(ribbon(track, 0, last, -half + 0.55, -half + 0.75, 0.012, flat('#e9eef1')));
  g.add(ribbon(track, 0, last, half - 0.75, half - 0.55, 0.012, flat('#e9eef1')));
  g.add(ribbon(track, 0, last, -0.13, 0.13, 0.014, flat('#f2c11d')));

  if (!track.closed) {
    const hatch = patternTexture((x) => {
      x.fillStyle = '#d7263d';
      x.fillRect(0, 0, 64, 64);
      x.fillStyle = '#f5f7f8';
      for (const o of [-64, 0, 64]) { x.beginPath(); x.moveTo(o, 64); x.lineTo(o + 32, 64); x.lineTo(o + 96, 0); x.lineTo(o + 64, 0); x.fill(); }
    });
    g.add(ribbon(track, track.finishIdx, n - 1, -half, half, 0.018, new THREE.MeshStandardMaterial({ map: hatch, roughness: 0.9, side: THREE.DoubleSide })));
  }

  // finish line and gantry
  const fp = track.center[track.finishIdx];
  const ft = tangentAt(track.center, track.finishIdx);
  const line = new THREE.Group();
  line.position.set(fp.x, 0, fp.y);
  line.rotation.y = -Math.atan2(ft.y, ft.x);
  const checker = patternTexture((x) => {
    x.fillStyle = '#f5f7f8'; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#14181c'; x.fillRect(0, 0, 32, 32); x.fillRect(32, 32, 32, 32);
  });
  checker.repeat.set(1, track.width / 1.5);
  const paint = new THREE.Mesh(new THREE.PlaneGeometry(1.5, track.width), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.9 }));
  paint.rotation.x = -Math.PI / 2;
  paint.position.y = 0.024;
  line.add(paint);
  const post = plastic('#23292f');
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 5, 0.5), post);
    p.position.set(0, 2.5, s * (half + 0.8));
    p.castShadow = true;
    line.add(p);
  }
  const bannerTex = checker.clone();
  bannerTex.repeat.set(track.width / 1.5, 1);
  const banner = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, track.width + 2), new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.6 }));
  banner.position.y = 5;
  banner.castShadow = true;
  line.add(banner);
  g.add(line);
}

export function buildTrack(track: Track): THREE.Group {
  const th = THEMES[track.theme];
  const g = new THREE.Group();
  const half = track.width / 2;
  const xs = track.center.map((p) => p.x);
  const ys = track.center.map((p) => p.y);
  const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };

  const tex = studTexture(th.ground);
  tex.repeat.set(500, 500);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(mid.x, -0.04, mid.y);
  ground.receiveShadow = true;
  g.add(ground);

  const flat = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.92, side: THREE.DoubleSide });
  if (track.arena) paveArena(track, g, flat);
  else paveRoad(track, g, flat);

  // walls: one brick per segment, alternating colours, two studs each
  const bricks: { x: number; y: number; h: number; l: number; limit: boolean }[] = [];
  const chain = (pts: V2[], limit = false) => {
    for (let i = 0; i < pts.length - (track.closed ? 0 : 1); i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      bricks.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, h: Math.atan2(b.y - a.y, b.x - a.x), l: Math.hypot(b.x - a.x, b.y - a.y), limit });
    }
  };
  const push = (pts: V2[], side: number) =>
    // Shift outwards by half a brick so the visible face matches the physics wall.
    chain(pts.map((p, i) => {
      const a = pts[track.closed ? (i - 1 + pts.length) % pts.length : Math.max(0, i - 1)];
      const b = pts[track.closed ? (i + 1) % pts.length : Math.min(pts.length - 1, i + 1)];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: p.x - ((b.y - a.y) / l) * side * 0.25, y: p.y + ((b.x - a.x) / l) * side * 0.25 };
    }));
  push(track.walls.left, -1);
  push(track.walls.right, 1);
  if (!track.closed) {
    for (const s of track.segs.filter((q) => Math.hypot(q.bx - q.ax, q.by - q.ay) > track.width - 1)) {
      const k = 6;
      const at = (i: number) => ({ x: s.ax + ((s.bx - s.ax) * i) / k, y: s.ay + ((s.by - s.ay) * i) / k });
      for (let i = 0; i < k; i++) {
        const [a, b] = [at(i), at(i + 1)];
        bricks.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, h: Math.atan2(b.y - a.y, b.x - a.x), l: Math.hypot(b.x - a.x, b.y - a.y), limit: !!s.limit });
      }
    }
  }
  const brick = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), plastic('#ffffff'), bricks.length);
  const stud = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 12), plastic('#ffffff'), bricks.length * 2);
  const o = new THREE.Object3D();
  const col = new THREE.Color();
  bricks.forEach((b, i) => {
    const h = b.limit ? 1.8 : 0.95;
    col.set(b.limit ? (i % 2 ? '#d7263d' : '#f5f7f8') : th.wall[Math.floor(i / 2) % 2]);
    o.position.set(b.x, h / 2, b.y);
    o.rotation.set(0, -b.h, 0);
    o.scale.set(b.l + 0.04, h, 0.5);
    o.updateMatrix();
    brick.setMatrixAt(i, o.matrix);
    brick.setColorAt(i, col);
    o.scale.set(1, 1, 1);
    [-0.25, 0.25].forEach((f, k) => {
      o.position.set(b.x + Math.cos(b.h) * b.l * f, h + 0.05, b.y + Math.sin(b.h) * b.l * f);
      o.updateMatrix();
      stud.setMatrixAt(i * 2 + k, o.matrix);
      stud.setColorAt(i * 2 + k, col);
    });
  });
  brick.castShadow = brick.receiveShadow = true;
  g.add(brick, stud);

  for (const b of track.boxes) {
    const pile = new THREE.Group();
    pile.position.set(b.x, 0, b.y);
    pile.rotation.y = -b.heading;
    for (let k = 0; k < 3; k++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(b.size, 0.55, b.size), plastic(['#e4572e', '#f2b705', '#e4572e'][k]));
      m.position.y = 0.28 + k * 0.56;
      m.castShadow = m.receiveShadow = true;
      pile.add(m);
    }
    g.add(pile);
  }

  // brick-built trees, kept clear of the road
  const rng = mulberry32(track.id.length * 977 + track.center.length);
  const spots: { x: number; y: number; s: number }[] = [];
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2 + 45;
  for (let k = 0; k < 900 && spots.length < 170; k++) {
    const p = { x: mid.x + (rng() * 2 - 1) * span, y: mid.y + (rng() * 2 - 1) * span, s: 0.8 + rng() * 0.9 };
    if (track.center.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < half + 5) || (track.arena && insideArena(track, p.x, p.y))) continue;
    if (spots.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 4)) continue;
    spots.push(p);
  }
  const layers: [number, number, number, string][] = [
    [0.5, 1.4, 0.7, th.trunk], [2, 0.9, 1.75, th.tree[0]], [1.5, 0.9, 2.65, th.tree[1]], [0.9, 0.8, 3.5, th.tree[0]],
  ];
  for (const [w, h, y, color] of layers) {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, w), plastic(color), spots.length);
    spots.forEach((p, i) => {
      o.position.set(p.x, y * p.s, p.y);
      o.rotation.set(0, i % 2 ? 0 : Math.PI / 4, 0);
      o.scale.setScalar(p.s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = true;
    g.add(m);
  }
  return g;
}
