import * as THREE from 'three';
import { CELL, CHASSIS_SIZES, PROX_MAX, radarRange, SOUND_SPEED } from '../sim/catalog';
import { mount } from '../sim/craft';
import type { Run } from '../sim/run';
import type { Craft, Part } from '../sim/types';
import { buildPart, plastic, type PartView } from './parts3d';

export const DECK_Y = 0.62;

const tyre = plastic('#1d2226', { roughness: 0.85 });
const hubMat = plastic('#f2f5f7');
const rubber = plastic('#2b3238', { roughness: 0.8 });
const studGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.09, 14);

/** 3D model of a craft plus its sensor beams. Rebuilt on edit, animated from a Run. */
export class CraftView {
  root = new THREE.Group();
  body = new THREE.Group();
  beams = new THREE.Group();
  parts = new Map<string, PartView>();
  private rolling: ((dist: number, steer: number, left: number, right: number, dt: number) => void) | null = null;
  private beamUpdate: ((run: Run | null) => void)[] = [];
  private roll = 0;
  private pitch = 0;
  private lastSpeed = 0;
  private hover: boolean;
  private ghosts = new Map<THREE.Material, THREE.Material>();

  constructor(public craft: Craft) {
    this.hover = craft.chassis.type === 'hover';
    this.root.add(this.body, this.beams);
    this.chassis();
    for (const p of craft.parts) {
      const v = buildPart(p);
      const m = mount(craft, p);
      v.group.position.set(m.fwd, DECK_Y, m.right);
      this.body.add(v.group);
      this.parts.set(p.id, v);
      if (p.type === 'prox') this.proxBeam(p, m);
      if (p.type === 'sonar') this.sonarBeam(p, m);
      if (p.type === 'radar') this.radarBeam(p, m);
    }
  }

  private chassis() {
    const { type, size } = this.craft.chassis;
    const g = CHASSIS_SIZES[size];
    const L = g.h * CELL;
    const W = g.w * CELL;
    const paint = plastic(this.craft.color);
    const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      this.body.add(o);
      return o;
    };
    mesh(new THREE.BoxGeometry(L, 0.24, W), paint, 0, DECK_Y - 0.12, 0);
    mesh(new THREE.BoxGeometry(0.1, 0.12, W * 0.7), plastic('#f2f5f7'), L / 2 + 0.03, DECK_Y - 0.12, 0); // nose light bar

    const studs = new THREE.InstancedMesh(studGeo, paint, g.w * g.h);
    const mat = new THREE.Matrix4();
    let i = 0;
    for (let y = 0; y < g.h; y++)
      for (let x = 0; x < g.w; x++)
        studs.setMatrixAt(i++, mat.makeTranslation((g.h / 2 - y - 0.5) * CELL, DECK_Y + 0.03, (x + 0.5 - g.w / 2) * CELL));
    studs.receiveShadow = true;
    this.body.add(studs);

    if (type === 'wheels') {
      const r = 0.36;
      const spin: THREE.Object3D[] = [];
      const steer: THREE.Object3D[] = [];
      for (const fx of [1, -1])
        for (const s of [1, -1]) {
          const pivot = new THREE.Group();
          pivot.position.set(fx * (L / 2 - 0.42), r, s * (W / 2 + 0.17));
          const w = new THREE.Group();
          const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.28, 24), tyre);
          const h = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.3, 6), hubMat);
          t.rotation.x = h.rotation.x = Math.PI / 2;
          t.castShadow = true;
          w.add(t, h);
          pivot.add(w);
          this.body.add(pivot);
          spin.push(w);
          if (fx > 0) steer.push(pivot);
        }
      this.rolling = (d, st) => {
        for (const w of spin) w.rotation.z -= d / r;
        for (const p of steer) p.rotation.y = -st * 0.55;
      };
    } else if (type === 'treads') {
      const links: { o: THREE.Object3D; side: number; u: number }[] = [];
      const len = L + 0.1;
      for (const s of [-1, 1]) {
        const z = s * (W / 2 + 0.17);
        const b = mesh(new THREE.CapsuleGeometry(0.25, len - 0.5, 6, 14), rubber, 0, 0.29, z);
        b.rotation.z = Math.PI / 2;
        b.scale.z = 0.6;
        for (let k = 0; k < 12; k++) {
          const o = mesh(new THREE.BoxGeometry(0.09, 0.05, 0.36), plastic('#4b555e'), 0, 0, z);
          links.push({ o, side: s, u: k / 12 });
        }
      }
      const per = 2 * (len - 0.5) + 2 * Math.PI * 0.27;
      const place = () => {
        const st = len - 0.5;
        for (const l of links) {
          let q = (((l.u % 1) + 1) % 1) * per;
          const R = 0.27;
          if (q < st) l.o.position.set(-st / 2 + q, 0.29 + R, l.o.position.z), (l.o.rotation.z = 0);
          else if ((q -= st) < Math.PI * R) {
            const a = Math.PI / 2 - q / R;
            l.o.position.set(st / 2 + Math.cos(a) * R, 0.29 + Math.sin(a) * R, l.o.position.z);
            l.o.rotation.z = a - Math.PI / 2;
          } else if ((q -= Math.PI * R) < st) l.o.position.set(st / 2 - q, 0.29 - R, l.o.position.z), (l.o.rotation.z = 0);
          else {
            const a = -Math.PI / 2 - (q - st) / R;
            l.o.position.set(-st / 2 + Math.cos(a) * R, 0.29 + Math.sin(a) * R, l.o.position.z);
            l.o.rotation.z = a - Math.PI / 2;
          }
        }
      };
      place();
      this.rolling = (_d, _s, l, r, dt) => {
        for (const k of links) k.u += ((k.side < 0 ? l : r) * 12 * dt) / per;
        place();
      };
    } else if (type === 'hover') {
      const skirt = mesh(new THREE.CylinderGeometry(0.5, 0.56, 0.34, 32), rubber, 0, 0.26, 0);
      skirt.scale.set(L + 0.35, 1, W + 0.45);
    } else {
      for (const s of [-1, 1]) {
        mesh(new THREE.BoxGeometry(L + 0.2, 0.09, 0.14), plastic('#dfe6ea'), 0, 0.09, s * (W / 2));
        for (const x of [-0.3, 0.3]) mesh(new THREE.BoxGeometry(0.1, 0.34, 0.1), rubber, x * L, 0.25, s * (W / 2));
        const fin = mesh(new THREE.BoxGeometry(0.5, 0.34, 0.06), paint, -L / 2 + 0.1, DECK_Y + 0.05, s * (W / 2 + 0.05));
        fin.rotation.z = -0.35;
      }
    }
  }

  private proxBeam(p: Part, m: { fwd: number; right: number }) {
    const g = new THREE.Group();
    g.position.set(m.fwd, DECK_Y + 0.29, m.right);
    g.rotation.y = -((p.cfg.angle ?? 0) * Math.PI) / 180;
    const mat = new THREE.MeshBasicMaterial({ color: '#0a6ebd', transparent: true, opacity: 0.6, depthWrite: false });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, 0.05).translate(0.5, 0, 0), mat);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), mat);
    g.add(beam, dot);
    this.beams.add(g);
    this.beamUpdate.push((run) => {
      const min = Math.max(0, run ? run.logic.input(p.id, 'min') : (p.inp.min ?? 0));
      const max = Math.min(PROX_MAX, run ? run.logic.input(p.id, 'max') : (p.inp.max ?? 8));
      const o = run?.logic.out[p.id];
      const end = o ? Math.min(o.dist ?? max, max) : max;
      beam.position.x = Math.min(min, end);
      beam.scale.x = Math.max(0.01, end - Math.min(min, end));
      dot.position.x = end;
      mat.color.set(o?.hit ? '#e11d2e' : o?.finish ? '#17a34a' : '#0a6ebd');
      mat.opacity = o && !o.hit && !o.finish ? 0.35 : 0.75;
    });
  }

  private sonarBeam(p: Part, m: { fwd: number; right: number }) {
    const cone = ((p.cfg.cone ?? 20) * Math.PI) / 180;
    const range = p.cfg.range ?? 40;
    const g = new THREE.Group();
    g.position.set(m.fwd, 0.35, m.right);
    g.rotation.y = -((p.cfg.angle ?? 0) * Math.PI) / 180;
    const mk = (inner: number, opacity: number) => {
      const mat = new THREE.MeshBasicMaterial({ color: '#7a3fc4', transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
      const o = new THREE.Mesh(new THREE.RingGeometry(inner, 1, 24, 1, -cone / 2, cone), mat);
      o.rotation.x = -Math.PI / 2;
      g.add(o);
      return { o, mat };
    };
    const area = mk(0, 0.12);
    const wave = mk(0.94, 0.6);
    this.beams.add(g);
    this.beamUpdate.push((run) => {
      if (!run) {
        area.o.scale.setScalar(range);
        wave.o.visible = false;
        return;
      }
      const at = run.logic.state[p.id]?.pingAt;
      const age = at === undefined ? Infinity : run.t - at;
      const r = age * SOUND_SPEED;
      area.o.visible = false;
      wave.o.visible = r < range;
      if (wave.o.visible) wave.o.scale.setScalar(Math.max(0.1, r));
      wave.mat.opacity = 0.65 * (1 - r / range);
    });
  }

  private radarBeam(p: Part, m: { fwd: number; right: number }) {
    const cone = ((p.cfg.cone ?? 60) * Math.PI) / 180;
    const mat = new THREE.MeshBasicMaterial({ color: '#17a34a', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
    const g = new THREE.Group();
    g.position.set(m.fwd, 0.3, m.right);
    const o = new THREE.Mesh(new THREE.RingGeometry(0, 1, 24, 1, -cone / 2, cone), mat);
    o.rotation.x = -Math.PI / 2;
    o.scale.setScalar(radarRange(p.cfg.cone ?? 60));
    g.add(o);
    this.beams.add(g);
    this.beamUpdate.push((run) => {
      g.rotation.y = run ? -run.act[p.id].angle : (-(p.inp.aim ?? 0) * Math.PI) / 180;
      const seen = (run?.logic.out[p.id]?.seen ?? 0) > 0;
      mat.color.set(seen ? '#e11d2e' : '#17a34a');
      mat.opacity = seen ? 0.24 : 0.14;
    });
  }

  /** `alpha` blends between the last two physics steps. Pass run = null for the garage. */
  update(run: Run | null, alpha: number, dt: number, t: number) {
    for (const f of this.beamUpdate) f(run);
    let steer = 0;
    const tr = { l: 0, r: 0 };
    for (const p of this.craft.parts) {
      const a = run?.act[p.id] ?? { power: 0, angle: ((p.inp.aim ?? 0) * Math.PI) / 180 };
      this.parts.get(p.id)?.animate?.(a, dt, t);
      if (p.type.startsWith('steer')) steer = a.angle;
      if (p.type.startsWith('tread-l')) tr.l = a.power;
      if (p.type.startsWith('tread-r')) tr.r = a.power;
    }
    if (run) {
      const { prev } = run;
      this.root.position.set(prev.x + (run.x - prev.x) * alpha, 0, prev.y + (run.y - prev.y) * alpha);
      this.root.rotation.y = -(prev.h + (run.h - prev.h) * alpha);
      const v = run.speed;
      this.rolling?.(v * dt, steer, tr.l, tr.r, dt);
      const k = Math.min(1, dt * 7);
      const acc = dt > 0 ? (v - this.lastSpeed) / dt : 0;
      this.lastSpeed = v;
      this.roll += (Math.max(-0.16, Math.min(0.16, run.w * v * 0.008 - run.slip * 0.012)) - this.roll) * k;
      this.pitch += (Math.max(-0.07, Math.min(0.07, acc * 0.006)) - this.pitch) * k;
      this.body.rotation.set(-this.roll, 0, this.pitch);
    }
    this.body.position.y = this.hover ? 0.09 + Math.sin(t * 3.4) * 0.035 : 0;
  }

  /** See-through look for opponents, which share the track without colliding. */
  setGhost(on: boolean) {
    this.body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.userData.solid ??= o.material;
      o.castShadow = !on;
      if (on) {
        const solid = o.userData.solid as THREE.Material;
        let m = this.ghosts.get(solid);
        if (!m) {
          m = solid.clone();
          m.transparent = true;
          m.opacity = 0.38;
          this.ghosts.set(solid, m);
        }
        o.material = m;
      } else o.material = o.userData.solid;
    });
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && o.geometry !== studGeo) o.geometry.dispose();
    });
  }
}
