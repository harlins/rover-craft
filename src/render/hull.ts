import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CELL, CHASSIS_SIZES, HULL } from '../sim/catalog';
import type { Craft } from '../sim/types';
import { plastic } from './parts3d';

/** Height of the stud deck above the ground, the same for every chassis. */
export const DECK_Y = 0.95;

const M = {
  tyre: plastic('#1d2226', { roughness: 0.85 }),
  lug: plastic('#2b3238', { roughness: 0.9 }),
  rubber: plastic('#2b3238', { roughness: 0.8 }),
  dark: plastic('#23292f', { roughness: 0.6 }),
  deck: plastic('#b9c4cc'),
  link: plastic('#4b555e', { roughness: 0.6 }),
  metal: plastic('#aab4bc', { metalness: 0.7, roughness: 0.3 }),
  glass: plastic('#16324a', { roughness: 0.06, metalness: 0.25 }),
  lamp: plastic('#fff6d8', { emissive: '#ffe9a8', emissiveIntensity: 0.9 }),
  tail: plastic('#d7263d', { emissive: '#d7263d', emissiveIntensity: 0.5 }),
};
const studGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.09, 14);
/** Shared between crafts, so views must not dispose it. */
export const isShared = (g: THREE.BufferGeometry) => g === studGeo;

/** One slice through a body: x along the craft, then [height, half width] from belly to top. */
interface Slice { x: number; p: [number, number][] }

/** Faceted solid through mirrored slices, closed at both ends. */
function loft(slices: Slice[]): THREE.BufferGeometry {
  const rings = slices.map(({ x, p }) => [...p.map(([y, w]) => new THREE.Vector3(x, y, w)), ...[...p].reverse().map(([y, w]) => new THREE.Vector3(x, y, -w))]);
  const mid = (r: THREE.Vector3[]) => r.reduce((s, v) => s.add(v), new THREE.Vector3()).divideScalar(r.length);
  const out: number[] = [];
  const [ab, ac, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, inside: THREE.Vector3) => {
    const n = ab.subVectors(b, a).cross(ac.subVectors(d, a));
    if (n.lengthSq() < 1e-10) return;
    const flip = n.dot(c.copy(a).add(b).add(d).divideScalar(3).sub(inside)) < 0;
    for (const v of flip ? [a, d, b] : [a, b, d]) out.push(v.x, v.y, v.z);
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    const [r, q] = [rings[i], rings[i + 1]];
    const inside = mid([...r, ...q]);
    r.forEach((a, k) => {
      const n = (k + 1) % r.length;
      tri(a, r[n], q[n], inside);
      tri(a, q[n], q[k], inside);
    });
  }
  const centre = mid(rings.map(mid));
  for (const r of [rings[0], rings[rings.length - 1]]) for (let k = 1; k + 1 < r.length; k++) tri(r[0], r[k], r[k + 1], centre);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/** Painted band lying on the top face, from z = a to b as fractions of the half width. */
function band(slices: Slice[], a: number, b: number): THREE.BufferGeometry {
  const at = slices.map(({ x, p }) => ({ x, y: p[p.length - 1][0] + 0.012, w: p[p.length - 1][1] }));
  const out: number[] = [];
  for (let i = 0; i + 1 < at.length; i++) {
    const [s, e] = at[i].x < at[i + 1].x ? [at[i], at[i + 1]] : [at[i + 1], at[i]];
    const [p, q, r, t] = [[s.x, s.y, s.w * a], [s.x, s.y, s.w * b], [e.x, e.y, e.w * b], [e.x, e.y, e.w * a]];
    out.push(...p, ...q, ...r, ...p, ...r, ...t);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/** Tyre cross-section with rounded shoulders, spun around z. */
function tyreGeo(r: number, w: number) {
  const h = w / 2;
  const pts = [[r * 0.6, -h], [r * 0.88, -h], [r * 0.97, -h * 0.75], [r, -h * 0.4], [r, h * 0.4], [r * 0.97, h * 0.75], [r * 0.88, h], [r * 0.6, h]];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 32).rotateX(Math.PI / 2);
}

function stadium(len: number, r: number) {
  const s = new THREE.Shape();
  const k = len / 2 - r;
  s.absarc(k, 0, r, -Math.PI / 2, Math.PI / 2, false);
  s.absarc(-k, 0, r, Math.PI / 2, (Math.PI * 3) / 2, false);
  return s;
}

function roundRect(l: number, w: number, r: number) {
  const s = new THREE.Shape();
  const [x, y] = [l / 2, w / 2];
  s.moveTo(-x + r, -y).lineTo(x - r, -y).quadraticCurveTo(x, -y, x, -y + r).lineTo(x, y - r).quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y).quadraticCurveTo(-x, y, -x, y - r).lineTo(-x, -y + r).quadraticCurveTo(-x, -y, -x + r, -y);
  return s;
}

/** Joins the meshes that never move apart into one per material, to keep draw calls low. */
function bake(root: THREE.Object3D, movers: Set<THREE.Object3D>) {
  const sets = new Map<THREE.Material, { geo: THREE.BufferGeometry; from: THREE.Mesh }[]>();
  const walk = (o: THREE.Object3D, m: THREE.Matrix4) => {
    for (const c of o.children) {
      if (movers.has(c) || c instanceof THREE.InstancedMesh) continue;
      c.updateMatrix();
      const at = m.clone().multiply(c.matrix);
      if (c instanceof THREE.Mesh) {
        const geo = (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()).applyMatrix4(at);
        geo.deleteAttribute('uv');
        sets.set(c.material, [...(sets.get(c.material) ?? []), { geo, from: c }]);
      }
      walk(c, at);
    }
  };
  walk(root, new THREE.Matrix4());
  for (const [material, list] of sets) {
    const o = new THREE.Mesh(mergeGeometries(list.map((l) => l.geo)), material);
    o.castShadow = o.receiveShadow = true;
    for (const l of list) {
      l.from.removeFromParent();
      l.from.geometry.dispose();
      l.geo.dispose();
    }
    root.add(o);
  }
}

export type Roll = (dist: number, steer: number, left: number, right: number, dt: number) => void;

/** Everything below the parts: hull, deck with studs, and the running gear. Nose points to +x. */
export function buildHull(craft: Craft): { group: THREE.Group; roll: Roll | null } {
  const { type, size } = craft.chassis;
  const g = CHASSIS_SIZES[size];
  const over = HULL[type];
  const b = (g.h * CELL) / 2;
  const w = (g.w * CELL) / 2;
  const paint = plastic(craft.color);
  const hsl = paint.color.getHSL({ h: 0, s: 0, l: 0 });
  const trim = plastic(hsl.l > 0.6 ? '#2b3238' : hsl.s > 0.4 && hsl.h > 0.08 && hsl.h < 0.17 ? '#23292f' : '#f7d154');
  const group = new THREE.Group();
  let roll: Roll | null = null;
  const movers = new Set<THREE.Object3D>();

  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, to: THREE.Object3D = group) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
    return o;
  };
  const box = (l: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, to?: THREE.Object3D) => add(new THREE.BoxGeometry(l, h, d), m, x, y, z, to);
  const many = (geo: THREE.BufferGeometry, m: THREE.Material, n: number, to: THREE.Object3D = group) => {
    const o = new THREE.InstancedMesh(geo, m, n);
    o.castShadow = o.receiveShadow = true;
    to.add(o);
    return o;
  };
  const top = DECK_Y - 0.03;
  const [nose, back] = [b + over.nose, -b - over.tail];

  /** Hull plus stripes, canopy and lamps, from slices for the tail, the middle and the nose. */
  const shell = (tail: Slice[], main: Slice[], front: Slice[], glass: number) => {
    add(loft([...tail, ...main, ...front]), paint);
    for (const k of [-0.72, -0.12, 0.48]) add(band([...tail, main[0]], k, k + 0.24), trim);
    const last = main[main.length - 1];
    for (const k of [-0.95, 0.77]) add(band([last, ...front], k, k + 0.18), trim);
    const tops = [last, ...front].map((s) => ({ x: s.x, y: s.p[s.p.length - 1][0], w: s.p[s.p.length - 1][1] }));
    const c = tops.map((s, i) => {
      const lift = glass * [0.75, 1, 0.08][Math.min(2, Math.round((i / (tops.length - 1)) * 2))];
      const x = i === tops.length - 1 ? s.x - (s.x - tops[i - 1].x) * 0.3 : s.x + (i ? 0 : 0.06);
      const y = i === tops.length - 1 ? s.y + (tops[i - 1].y - s.y) * 0.3 : s.y;
      return { x, p: [[y - 0.08, s.w * 0.62], [y + lift * 0.45, s.w * 0.56], [y + lift, s.w * 0.34]] as [number, number][] };
    });
    add(loft(c), M.glass);
    const tip = front[front.length - 1].p;
    const end = tail[0].p;
    for (const s of [-1, 1]) {
      box(0.08, 0.1, 0.2, M.lamp, nose - 0.02, (tip[1][0] + tip[2][0]) / 2, s * tip[2][1] * 0.72);
      box(0.06, 0.1, 0.24, M.tail, back - 0.01, (end[1][0] + end[2][0]) / 2, s * end[2][1] * 0.7);
    }
  };

  if (type === 'wheels') {
    const mid: Slice['p'] = [[0.3, w * 0.62], [0.55, w - 0.12], [0.78, w + 0.07], [top, w + 0.06]];
    shell(
      [{ x: back, p: [[0.46, w * 0.55], [0.56, w * 0.8], [0.76, w * 0.86], [0.84, w * 0.76]] }],
      [{ x: -b, p: mid }, { x: b, p: mid }],
      [
        { x: b + over.nose * 0.5, p: [[0.32, w * 0.6], [0.5, w * 0.84], [0.72, w * 0.9], [0.84, w * 0.78]] },
        { x: nose, p: [[0.36, w * 0.5], [0.42, w * 0.66], [0.6, w * 0.7], [0.66, w * 0.56]] },
      ],
      0.16,
    );
    box(0.14, 0.12, w * 1.5, M.dark, nose - 0.05, 0.36, 0);
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 14).rotateZ(Math.PI / 2), M.metal, back + 0.02, 0.45, s * w * 0.4);

    const r = { S: 0.48, M: 0.6, L: 0.74 }[size];
    const axle = b - r + 0.12;
    const wide = 0.4;
    const z = w + 0.1 + wide / 2;
    const spin: THREE.Object3D[] = [];
    const steer: THREE.Object3D[] = [];
    for (const fx of [1, -1])
      for (const s of [1, -1]) {
        const pivot = new THREE.Group();
        pivot.position.set(fx * axle, r, s * z);
        const wheel = new THREE.Group();
        add(tyreGeo(r - 0.03, wide), M.tyre, 0, 0, 0, wheel);
        const lugs = many(new THREE.BoxGeometry(0.11, 0.05, wide * 0.42), M.lug, 32, wheel);
        const o = new THREE.Object3D();
        for (let i = 0; i < 32; i++) {
          const a = (i / 32) * Math.PI * 2;
          o.position.set(Math.cos(a) * (r - 0.025), Math.sin(a) * (r - 0.025), (i % 2 ? 1 : -1) * wide * 0.22);
          o.rotation.z = a + Math.PI / 2;
          o.updateMatrix();
          lugs.setMatrixAt(i, o.matrix);
        }
        add(new THREE.CylinderGeometry(r * 0.62, r * 0.62, wide * 0.8, 24).rotateX(Math.PI / 2), M.dark, 0, 0, 0, wheel);
        for (let i = 0; i < 5; i++) {
          const spoke = new THREE.Group();
          spoke.rotation.z = (i / 5) * Math.PI * 2;
          box(r * 0.56, r * 0.2, 0.06, trim, r * 0.31, 0, s * wide * 0.42, spoke);
          wheel.add(spoke);
        }
        add(new THREE.TorusGeometry(r * 0.6, 0.03, 8, 28), trim, 0, 0, s * wide * 0.44, wheel);
        add(new THREE.CylinderGeometry(r * 0.17, r * 0.2, 0.12, 6).rotateX((s * Math.PI) / 2), M.metal, 0, 0, s * wide * 0.46, wheel);
        pivot.add(wheel);
        group.add(pivot);
        spin.push(wheel);
        movers.add(pivot).add(wheel);
        if (fx > 0) steer.push(pivot);
        add(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 10).rotateX(Math.PI / 2), M.metal, fx * axle, r, s * (w - 0.1));

        const arch = new THREE.Shape();
        const [from, to] = fx > 0 ? [0.3, 2.75] : [0.39, 2.84];
        arch.absarc(0, 0, r + 0.13, from, to, false);
        arch.absarc(0, 0, r + 0.05, to, from, true);
        add(new THREE.ExtrudeGeometry(arch, { depth: wide, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 18 }), paint, fx * axle, r, s * z - wide / 2);
      }
    // side pods fill the gap between the wheels
    const pod = axle - r - 0.12;
    for (const s of [-1, 1]) {
      const at = (x: number, k: number): Slice => ({ x, p: [[0.34, 0.14 * k], [0.42, 0.2 * k], [0.72, 0.2 * k], [0.82, 0.13 * k]] });
      const slices = [at(-pod, 0.8), at(-pod * 0.6, 1), at(pod * 0.6, 1), at(pod, 0.8)];
      add(loft(slices), paint, 0, 0, s * (w + 0.2));
      add(band(slices, -0.5, 0.5), trim, 0, 0, s * (w + 0.2));
      box(pod * 1.1, 0.12, 0.03, M.dark, 0, 0.57, s * (w + 0.4));
    }
    roll = (d, st) => {
      for (const o of spin) o.rotation.z -= d / r;
      for (const p of steer) p.rotation.y = -st * 0.4;
    };
  } else if (type === 'treads') {
    const mid: Slice['p'] = [[0.26, w * 0.8], [0.4, w + 0.04], [0.8, w + 0.06], [top, w + 0.06]];
    shell(
      [{ x: back, p: [[0.4, w * 0.76], [0.5, w * 0.96], [0.78, w * 0.96], [0.86, w * 0.86]] }],
      [{ x: -b, p: mid }, { x: b, p: mid }],
      [
        { x: b + over.nose * 0.55, p: [[0.28, w * 0.76], [0.42, w * 0.96], [0.7, w * 0.96], [0.8, w * 0.88]] },
        { x: nose, p: [[0.4, w * 0.7], [0.46, w * 0.9], [0.56, w * 0.9], [0.62, w * 0.82]] },
      ],
      0.13,
    );
    const R = { S: 0.4, M: 0.43, L: 0.46 }[size];
    const len = nose - back - 0.1;
    const cx = (nose + back) / 2;
    const wide = 0.42;
    const straight = len - 2 * R;
    const per = 2 * straight + 2 * Math.PI * R;
    const n = Math.round(per / 0.2);
    const sides = [-1, 1].map((s) => {
      const z = s * (w + 0.1 + wide / 2);
      add(new THREE.ExtrudeGeometry(stadium(len - 0.08, R - 0.04), { depth: wide * 0.7, bevelEnabled: false, curveSegments: 14 }), M.rubber, cx, R, z - wide * 0.35);
      const wheels: THREE.Object3D[] = [];
      const disc = (x: number, y: number, r: number) => {
        const o = new THREE.Group();
        o.position.set(x, y, z + s * wide * 0.36);
        add(new THREE.CylinderGeometry(r, r, 0.1, 22).rotateX(Math.PI / 2), M.link, 0, 0, 0, o);
        add(new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.13, 6).rotateX(Math.PI / 2), trim, 0, 0, 0, o);
        add(new THREE.CylinderGeometry(r * 0.24, r * 0.24, 0.17, 12).rotateX(Math.PI / 2), M.dark, 0, 0, 0, o);
        group.add(o);
        o.userData.r = r;
        wheels.push(o);
        movers.add(o);
      };
      for (const e of [-1, 1]) disc(cx + e * (straight / 2), R, R * 0.74);
      const road = Math.max(2, Math.round(straight / 0.55) - 1);
      for (let i = 0; i < road; i++) disc(cx + ((i + 1) / (road + 1) - 0.5) * straight, R * 0.66, R * 0.5);
      const guard = (x: number, y: number, k: number): Slice => ({ x, p: [[y, 0.23 * k], [y + 0.05, 0.25 * k], [y + 0.09, 0.21 * k]] });
      const y = 2 * R + 0.06;
      const slices = [guard(back + 0.02, y - 0.16, 0.9), guard(-b + 0.1, y, 1), guard(b - 0.1, y, 1), guard(nose - 0.02, y - 0.16, 0.9)];
      add(loft(slices), paint, 0, 0, z);
      add(band(slices, -0.35, 0.35), trim, 0, 0, z);
      const links = many(new THREE.BoxGeometry(0.15, 0.08, wide), M.link, n);
      links.frustumCulled = false;
      return { links, wheels, z, u: 0 };
    });
    const o = new THREE.Object3D();
    const place = () => {
      for (const t of sides) {
        for (let i = 0; i < n; i++) {
          let q = ((((i / n) * per + t.u) % per) + per) % per;
          let [x, y, a] = [0, 0, 0];
          if (q < straight) [x, y] = [-straight / 2 + q, R];
          else if ((q -= straight) < Math.PI * R) (a = -q / R), ([x, y] = [straight / 2 - Math.sin(a) * R, Math.cos(a) * R]);
          else if ((q -= Math.PI * R) < straight) (a = Math.PI), ([x, y] = [straight / 2 - q, -R]);
          else (a = Math.PI - (q - straight) / R), ([x, y] = [-straight / 2 - Math.sin(a) * R, Math.cos(a) * R]);
          o.position.set(cx + x, R + y, t.z);
          o.rotation.z = a;
          o.updateMatrix();
          t.links.setMatrixAt(i, o.matrix);
        }
        t.links.instanceMatrix.needsUpdate = true;
      }
    };
    place();
    roll = (_d, _s, l, r, dt) => {
      sides.forEach((t, i) => {
        const d = (i ? r : l) * 12 * dt;
        t.u = (t.u + d) % per;
        for (const v of t.wheels) v.rotation.z -= d / v.userData.r;
      });
      place();
    };
  } else if (type === 'hover') {
    const len = nose - back;
    const skirt = new THREE.ExtrudeGeometry(roundRect(len - 0.36, 2 * w + 2 * over.side - 0.3, 0.55), { depth: 0.14, bevelSize: 0.13, bevelThickness: 0.13, bevelSegments: 5, curveSegments: 10 });
    add(skirt.rotateX(-Math.PI / 2), M.rubber, (nose + back) / 2, 0.17, 0);
    const mid: Slice['p'] = [[0.4, w + 0.2], [0.52, w + 0.32], [0.7, w + 0.32], [top, w + 0.06]];
    shell(
      [
        { x: back + 0.02, p: [[0.42, w * 0.6], [0.52, w * 0.74], [0.68, w * 0.74], [0.8, w * 0.6]] },
        { x: -b - over.tail * 0.3, p: [[0.4, w * 0.9], [0.52, w * 1.06], [0.7, w * 1.06], [0.9, w * 0.88]] },
      ],
      [{ x: -b + 0.1, p: mid }, { x: b - 0.1, p: mid }],
      [
        { x: b + over.nose * 0.45, p: [[0.4, w * 0.8], [0.5, w * 0.95], [0.66, w * 0.95], [0.86, w * 0.72]] },
        { x: nose, p: [[0.42, w * 0.44], [0.48, w * 0.56], [0.58, w * 0.56], [0.64, w * 0.42]] },
      ],
      0.24,
    );
    for (const s of [-1, 1]) {
      // side nacelles with an open intake
      const l = b * 0.9;
      const z = s * (w + 0.24);
      add(new THREE.CylinderGeometry(0.19, 0.15, l, 18).rotateZ(-Math.PI / 2), paint, -b * 0.35, 0.8, z);
      add(new THREE.TorusGeometry(0.18, 0.035, 10, 24).rotateY(Math.PI / 2), trim, -b * 0.35 + l / 2, 0.8, z);
      add(new THREE.CircleGeometry(0.17, 20).rotateY(Math.PI / 2), M.dark, -b * 0.35 + l / 2 + 0.005, 0.8, z);
      add(new THREE.CylinderGeometry(0.12, 0.15, 0.12, 18).rotateZ(Math.PI / 2), M.metal, -b * 0.35 - l / 2 - 0.05, 0.8, z);
    }
  } else {
    const mid: Slice['p'] = [[0.34, w * 0.6], [0.52, w + 0.02], [0.76, w + 0.12], [top, w + 0.06]];
    shell(
      [{ x: back, p: [[0.5, w * 0.5], [0.58, w * 0.7], [0.76, w * 0.72], [0.84, w * 0.6]] }],
      [{ x: -b, p: mid }, { x: b * 0.98, p: mid }],
      [
        { x: b + over.nose * 0.45, p: [[0.38, w * 0.46], [0.52, w * 0.74], [0.7, w * 0.76], [0.85, w * 0.6]] },
        { x: nose, p: [[0.46, w * 0.18], [0.5, w * 0.3], [0.58, w * 0.3], [0.62, w * 0.2]] },
      ],
      0.22,
    );
    for (const s of [-1, 1]) {
      // skis on splayed legs
      const z = s * (w + 0.2);
      const ski = (x: number, y: number, k: number): Slice => ({ x, p: [[y, 0.1 * k], [y + 0.05, 0.15 * k], [y + 0.1, 0.15 * k], [y + 0.14, 0.09 * k]] });
      add(loft([ski(-b - 0.1, 0.03, 0.8), ski(-b + 0.15, 0, 1), ski(b - 0.1, 0, 1), ski(b + 0.3, 0.09, 0.9), ski(b + 0.5, 0.24, 0.5)]), M.dark, 0, 0, z);
      for (const x of [-0.58, 0.58]) {
        const leg = box(0.24, 0.5, 0.13, M.metal, x * b, 0.33, s * (w + 0.06));
        leg.rotation.x = -s * 0.5;
      }
      // swept wing with an upright fin on its tip
      const plan = new THREE.Shape();
      plan.moveTo(b * 0.25, 0).lineTo(-b * 0.55, 0.32).lineTo(-b - 0.12, 0.32).lineTo(-b, 0);
      const wing = new THREE.ExtrudeGeometry(plan, { depth: 0.08, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2 }).rotateX(Math.PI / 2);
      if (s < 0) wing.scale(1, 1, -1);
      add(s < 0 ? flipped(wing) : wing, paint, 0, 0.8, s * (w + 0.06));
      const side = new THREE.Shape();
      side.moveTo(0.5, 0).lineTo(0.02, 0.5).lineTo(-0.2, 0.5).lineTo(-0.08, 0);
      add(new THREE.ExtrudeGeometry(side, { depth: 0.06, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }), trim, -b + 0.02, 0.76, s * (w + 0.36) - 0.03);
    }
  }

  // deck plate and studs
  box(2 * b, 0.1, 2 * w, M.deck, 0, DECK_Y - 0.05, 0);
  const studs = new THREE.InstancedMesh(studGeo, M.deck, g.w * g.h);
  const mat = new THREE.Matrix4();
  for (let i = 0; i < g.w * g.h; i++)
    studs.setMatrixAt(i, mat.makeTranslation((g.h / 2 - Math.floor(i / g.w) - 0.5) * CELL, DECK_Y + 0.03, ((i % g.w) + 0.5 - g.w / 2) * CELL));
  studs.receiveShadow = true;
  group.add(studs);
  for (const o of [group, ...movers]) bake(o, movers);
  // road wheels sit inside the track's own shadow
  if (type === 'treads') for (const o of movers) for (const c of o.children) c.castShadow = false;
  return { group, roll };
}

/** Mirroring turns triangles inside out; swap two corners of each to undo that. */
function flipped(geo: THREE.BufferGeometry) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const n = a.itemSize;
    for (let i = 0; i < a.count; i += 3)
      for (let k = 0; k < n; k++) {
        const [p, q] = [(i + 1) * n + k, (i + 2) * n + k];
        [a.array[p], a.array[q]] = [a.array[q], a.array[p]];
      }
  }
  return g;
}
