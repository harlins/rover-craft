import * as THREE from 'three';
import { CELL, PARTS } from '../sim/catalog';
import { footprint } from '../sim/craft';
import { FAN_ANGLE, NOZZLE_ANGLE, type Actuator } from '../sim/run';
import type { Part } from '../sim/types';

export const plastic = (color: THREE.ColorRepresentation, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0, ...extra });

const M = {
  dark: plastic('#23292f'),
  grey: plastic('#8d99a3'),
  light: plastic('#dfe6ea'),
  metal: plastic('#aab4bc', { metalness: 0.7, roughness: 0.3 }),
  red: plastic('#d7263d'),
  yellow: plastic('#f2b705'),
  blue: plastic('#0a6ebd'),
  green: plastic('#2e9e4f'),
  lens: plastic('#0c2233', { roughness: 0.08, emissive: '#0a6ebd', emissiveIntensity: 0.35 }),
  flame: new THREE.MeshBasicMaterial({ color: '#ff9a2e', transparent: true, opacity: 0.85 }),
};

type Obj = THREE.Object3D;

function box(l: number, h: number, w: number, m: THREE.Material, x = 0, y = h / 2, z = 0) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(l, h, w), m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  return o;
}

function cyl(r1: number, r2: number, h: number, m: THREE.Material, x = 0, y = h / 2, z = 0, seg = 20) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m);
  o.position.set(x, y, z);
  o.castShadow = true;
  return o;
}

export interface PartView {
  group: THREE.Group;
  animate?: (a: Actuator, dt: number, t: number) => void;
}

/** Local axes: +x = nose of the craft, +z = right. Base sits at y = 0. `arm` is where a roller's wheel goes, from its base. */
export function buildPart(p: Pick<Part, 'id' | 'type' | 'rot' | 'cfg'>, arm?: { x: number; z: number }): PartView {
  const def = PARTS[p.type];
  const f = footprint(p.type, p.rot);
  const L = f.h * CELL - 0.05;
  const W = f.w * CELL - 0.05;
  const g = new THREE.Group();
  const add = <T extends Obj>(o: T) => (g.add(o), o);
  const aim = -((p.cfg.angle ?? 0) * Math.PI) / 180;
  let animate: PartView['animate'];

  if (def.slot === 'steer') {
    add(box(L, 0.12, W, M.dark));
    const col = add(new THREE.Group());
    col.position.y = 0.1;
    col.rotation.z = 0.5;
    col.add(cyl(0.035, 0.035, 0.36, M.metal));
    const wheel = new THREE.Group();
    wheel.position.y = 0.37;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 10, 28), M.red);
    rim.rotation.x = Math.PI / 2;
    rim.castShadow = true;
    wheel.add(rim, box(0.34, 0.03, 0.05, M.dark, 0, 0), box(0.05, 0.03, 0.34, M.dark, 0, 0));
    col.add(wheel);
    if (def.w > 1) add(box(L * 0.7, 0.24, 0.14, M.blue, 0, 0.22, W / 2 - 0.1));
    animate = (a) => (wheel.rotation.y = -a.angle * 1.9);
  } else if (def.id.startsWith('engine')) {
    const h = def.w > 1 ? 0.42 : 0.32;
    add(box(L, h, W, M.grey));
    add(box(L * 0.82, 0.08, W * 0.82, M.red, 0, h + 0.04));
    const rows = f.h;
    const cols = f.w;
    const pistons: Obj[] = [];
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++)
        pistons.push(add(cyl(0.1, 0.1, 0.16, M.metal, (i - (rows - 1) / 2) * CELL, h + 0.14, (j - (cols - 1) / 2) * CELL)));
    for (const s of [-1, 1]) {
      const pipe = add(cyl(0.045, 0.045, 0.34, M.metal, -L / 2 - 0.05, h * 0.55, s * W * 0.3));
      pipe.rotation.z = Math.PI / 2.4;
    }
    let ph = 0;
    animate = (a, dt) => {
      ph += dt * (4 + Math.abs(a.power) * 34);
      pistons.forEach((o, i) => (o.position.y = h + 0.12 + Math.sin(ph + i * 2.1) * 0.035));
    };
  } else if (def.slot?.startsWith('tread')) {
    const m = def.slot === 'tread-l' ? M.blue : M.red;
    add(box(L, 0.2, W, M.dark));
    add(box(L * 0.8, 0.1, W * 0.75, m, 0, 0.25));
    const lever = add(new THREE.Group());
    lever.position.y = 0.28;
    lever.add(cyl(0.03, 0.03, 0.34, M.metal));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 12), m);
    knob.position.y = 0.36;
    lever.add(knob);
    animate = (a) => (lever.rotation.z = -a.power * 0.55);
  } else if (def.slot === 'fan') {
    const big = def.h > 1;
    const r = big ? 0.5 : 0.36;
    add(box(L, 0.12, W, M.dark));
    const mount = add(new THREE.Group());
    mount.position.y = 0.12;
    mount.add(box(0.12, 0.16, 0.16, M.grey));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.045, 10, 32), M.yellow);
    ring.rotation.y = Math.PI / 2;
    ring.position.y = r + 0.12;
    ring.castShadow = true;
    const hub = new THREE.Group();
    hub.position.y = r + 0.12;
    for (let i = 0; i < 4; i++) {
      const b = box(0.03, r * 0.92, 0.12, M.light, 0, r * 0.46);
      const arm = new THREE.Group();
      b.rotation.y = 0.5;
      arm.add(b);
      arm.rotation.x = (i * Math.PI) / 2;
      hub.add(arm);
    }
    mount.add(ring, hub);
    animate = (a, dt) => {
      hub.rotation.x += dt * (2 + a.power * 40);
      mount.rotation.y = a.angle * FAN_ANGLE;
    };
  } else if (def.slot === 'thruster') {
    const r = def.h > 1 ? 0.23 : 0.18;
    add(box(L, 0.1, W, M.dark));
    const gim = add(new THREE.Group());
    gim.position.y = 0.1 + r;
    const body = cyl(r * 0.8, r * 0.8, L * 0.75, M.light, 0.03, 0);
    body.rotation.z = Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.8, 18, 12), M.red);
    cap.position.x = 0.03 + (L * 0.75) / 2;
    const noz = cyl(r * 0.6, r * 1.05, 0.2, M.metal, -L * 0.375 - 0.05, 0);
    noz.rotation.z = -Math.PI / 2;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(r * 0.75, 1, 16, 1, true), M.flame);
    flame.rotation.z = Math.PI / 2;
    const holder = new THREE.Group();
    holder.position.x = -L * 0.375 - 0.14;
    flame.position.x = -0.5;
    holder.add(flame);
    gim.add(body, cap, noz, holder);
    animate = (a, _dt, t) => {
      gim.rotation.y = a.angle * NOZZLE_ANGLE;
      const p2 = Math.abs(a.power);
      holder.visible = p2 > 0.03;
      holder.scale.set(p2 * (1 + Math.sin(t * 60) * 0.12) * 1.1, 1, 1);
    };
  } else if (def.id === 'prox') {
    add(box(L, 0.1, W, M.dark));
    const h = add(new THREE.Group());
    h.rotation.y = aim;
    h.add(cyl(0.15, 0.17, 0.12, M.yellow, 0, 0.16), box(0.26, 0.16, 0.24, M.yellow, 0.03, 0.29));
    const lens = cyl(0.075, 0.075, 0.08, M.lens, 0.18, 0.29);
    lens.rotation.z = Math.PI / 2;
    h.add(lens);
  } else if (def.id === 'sonar') {
    add(box(L, 0.1, W, M.dark));
    const h = add(new THREE.Group());
    h.rotation.y = aim;
    h.add(cyl(0.05, 0.08, 0.24, M.metal, 0, 0.2));
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 12, 0, Math.PI * 2, 0, 1.15), plastic('#dfe6ea', { side: THREE.DoubleSide }));
    dish.rotation.z = Math.PI / 2;
    dish.position.set(0.25, 0.42, 0);
    dish.castShadow = true;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), M.red);
    tip.position.set(0.24, 0.42, 0);
    h.add(dish, tip);
  } else if (def.id === 'line') {
    add(box(L, 0.18, W, M.dark));
    add(box(L * 0.9, 0.05, 0.1, M.yellow, 0, 0.2));
    add(cyl(0.09, 0.09, 0.1, M.lens, L * 0.2, 0.26));
  } else if (def.id === 'finish') {
    add(box(L, 0.12, W, M.dark));
    for (let i = 0; i < 9; i++) add(box(L / 3.2, 0.08, W / 3.2, i % 2 ? M.light : M.dark, ((i % 3) - 1) * (L / 3.2), 0.16, (Math.floor(i / 3) - 1) * (W / 3.2)));
  } else if (def.id === 'roller') {
    add(box(L, 0.12, W, M.dark));
    if (arm) {
      // forward (or back) past the wheels, then out to the corner that meets the wall
      add(box(Math.abs(arm.x) + 0.1, 0.08, 0.1, M.metal, arm.x / 2, 0.14, 0));
      add(box(0.1, 0.08, Math.abs(arm.z) + 0.1, M.metal, arm.x, 0.14, arm.z / 2));
    }
    const at = arm ?? { x: 0, z: 0 };
    const y = arm ? -0.12 : 0.24;
    const wheel = add(new THREE.Group());
    wheel.position.set(at.x, y, at.z);
    wheel.add(cyl(0.2, 0.2, 0.13, M.yellow, 0, 0, 0, 24), cyl(0.1, 0.1, 0.15, M.dark, 0, 0, 0, 5));
    add(cyl(0.035, 0.035, arm ? 0.34 : 0.2, M.metal, at.x, arm ? 0.02 : 0.2, at.z));
    animate = (a, dt) => (wheel.rotation.y += dt * a.power * 40);
  } else if (def.id === 'bumper') {
    add(box(L * 0.8, 0.12, W, M.dark));
    const b = add(cyl(0.12, 0.12, W, M.red, 0.08, 0.2));
    b.rotation.x = Math.PI / 2;
  } else if (def.id === 'speedo') {
    add(box(L * 0.8, 0.1, W * 0.8, M.dark));
    const face = add(new THREE.Group());
    face.position.set(0, 0.26, 0);
    face.rotation.z = 0.9;
    face.add(cyl(0.19, 0.19, 0.07, M.light, 0, 0), box(0.15, 0.02, 0.03, M.red, 0.05, 0.05, 0.03));
  } else if (def.id === 'gyro') {
    add(box(L * 0.8, 0.1, W * 0.8, M.dark));
    const spin = add(new THREE.Group());
    spin.position.y = 0.32;
    const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.022, 8, 28), M.metal);
    const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.022, 8, 28), M.yellow);
    r2.rotation.y = Math.PI / 2;
    spin.add(r1, r2, new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), M.red));
    animate = (_a, dt) => spin.rotation.set(0, spin.rotation.y + dt * 3, 0.4);
  } else if (def.id === 'bearing') {
    add(cyl(0.21, 0.22, 0.14, M.light));
    const n = add(new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.3, 4), M.red));
    n.rotation.z = -Math.PI / 2;
    n.position.y = 0.19;
  } else if (def.id === 'radar') {
    add(cyl(0.2, 0.22, 0.12, M.dark));
    const h = add(new THREE.Group());
    h.add(cyl(0.045, 0.06, 0.3, M.metal, 0, 0.26));
    const dish = box(0.06, 0.26, 0.5, M.green, 0, 0.5);
    h.add(dish, box(0.16, 0.04, 0.04, M.metal, 0.1, 0.5), box(0.06, 0.08, 0.08, M.red, 0.2, 0.5));
    animate = (a) => (h.rotation.y = -a.angle);
  } else if (def.id === 'status') {
    add(box(L * 0.85, 0.14, W * 0.85, M.light));
    add(box(L * 0.5, 0.06, 0.1, M.red, 0, 0.17));
    add(box(0.1, 0.06, W * 0.5, M.red, 0, 0.17));
  } else if (def.weapon) {
    add(box(L, 0.1, W, M.dark));
    const h = add(new THREE.Group());
    const lie = (o: THREE.Mesh) => ((o.rotation.z = Math.PI / 2), o);
    let flash: Obj | null = null;
    if (def.id === 'laser') {
      h.add(cyl(0.17, 0.2, 0.14, M.grey, 0, 0.17), box(0.32, 0.18, 0.2, M.red, 0, 0.33));
      h.add(lie(cyl(0.045, 0.045, 0.34, M.metal, 0.3, 0.34)));
      flash = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), M.flame);
      flash.position.set(0.48, 0.34, 0);
    } else if (def.id === 'flame') {
      h.add(lie(cyl(0.15, 0.15, 0.5, M.yellow, -0.18, 0.28)), lie(cyl(0.05, 0.05, 0.45, M.metal, 0.24, 0.3)), lie(cyl(0.12, 0.07, 0.14, M.dark, 0.46, 0.3)));
    } else {
      h.add(box(0.7, 0.12, 0.7, M.grey, 0, 0.18));
      for (const s of [-1, 1]) {
        h.add(lie(cyl(0.15, 0.15, 0.8, M.green, 0, 0.4, s * 0.18)));
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 14), M.red);
        tip.rotation.z = -Math.PI / 2;
        tip.position.set(0.5, 0.4, s * 0.18);
        h.add(tip);
      }
    }
    if (flash) h.add(flash);
    animate = (a) => {
      h.rotation.y = -a.angle;
      h.position.x = def.id === 'flame' ? 0 : -a.power * 0.07; // recoil
      if (flash) flash.visible = a.power > 0.2;
    };
  }
  g.userData.partId = p.id;
  return { group: g, animate };
}
