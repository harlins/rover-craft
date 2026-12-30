import * as THREE from 'three';
import { CELL, CHASSIS_SIZES, HULL, PROX_MAX, radarRange, SOUND_SPEED } from '../sim/catalog';
import { corner, mount } from '../sim/craft';
import type { Run } from '../sim/run';
import type { Craft, Part } from '../sim/types';
import { buildHull, DECK_Y, isShared, type Roll } from './hull';
import { buildPart, type PartView } from './parts3d';

/** 3D model of a craft plus its sensor beams. Rebuilt on edit, animated from a Run. */
export class CraftView {
  root = new THREE.Group();
  body = new THREE.Group();
  beams = new THREE.Group();
  parts = new Map<string, PartView>();
  private rolling: Roll | null;
  private beamUpdate: ((run: Run | null) => void)[] = [];
  private roll = 0;
  private pitch = 0;
  private lastSpeed = 0;
  private hover: boolean;
  private ghosts = new Map<THREE.Material, THREE.Material>();

  constructor(public craft: Craft) {
    this.hover = craft.chassis.type === 'hover';
    this.root.add(this.body, this.beams);
    const hull = buildHull(craft);
    this.body.add(hull.group);
    this.rolling = hull.roll;
    for (const p of craft.parts) {
      const m = mount(craft, p);
      const v = buildPart(p, p.type === 'roller' ? this.rollerArm(p, m) : undefined);
      v.group.position.set(m.fwd, DECK_Y, m.right);
      this.body.add(v.group);
      this.parts.set(p.id, v);
      if (p.type === 'prox') this.proxBeam(p, m);
      if (p.type === 'sonar') this.sonarBeam(p, m);
      if (p.type === 'radar') this.radarBeam(p, m);
    }
  }

  /** From the part to the corner of the body it guards, ahead of the wheels and flush with the collision edge. */
  private rollerArm(p: Part, m: { fwd: number; right: number }) {
    const { type, size } = this.craft.chassis;
    const g = CHASSIS_SIZES[size];
    const { front, side } = corner(this.craft, p);
    const past = (type === 'treads' ? 0.12 : -0.1) + (front ? HULL[type].nose : HULL[type].tail);
    return { x: (front ? 1 : -1) * ((g.h * CELL) / 2 + past) - m.fwd, z: side * ((g.w * CELL) / 2 + HULL[type].side - 0.17) - m.right };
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
      const max = Math.min(PROX_MAX, run ? run.logic.input(p.id, 'max') : (p.inp.max ?? 8));
      const o = run?.logic.out[p.id];
      const end = o ? Math.min(o.dist ?? max, max) : max;
      beam.scale.x = Math.max(0.01, end);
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
      if (o instanceof THREE.Mesh && !isShared(o.geometry)) o.geometry.dispose();
    });
  }
}
