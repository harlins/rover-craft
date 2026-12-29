import { CELL, CHASSIS_SIZES, CHASSIS_TYPES, ENERGY_MAX, HULL, PARTS } from './catalog';
import { corner, dragOf, massOf, mount } from './craft';
import { LogicRuntime, mulberry32 } from './logic';
import { project, raycast, tangentAt, type Track } from './track';
import type { Contact, Craft, SensorEnv } from './types';

export const DT = 1 / 60;
const G = 9.8;
const RAD = Math.PI / 180;
const MAX_WHEEL_ANGLE = 34 * RAD;
export const FAN_ANGLE = 40 * RAD;
export const NOZZLE_ANGLE = 25 * RAD;
/** Sideways speed beyond which tyres count as skidding and lose part of their grip. */
export const SLIDE_AT = 1.5;
const SLIDE_GRIP = 0.68;
/** How far steering may out-turn the grip limit; the excess becomes a slide. */
const OVERSTEER = 1.45;
const STUCK_AFTER = 20;
const TIME_LIMIT = 240;

/** Rated speed (m/s) of a roller, and how hard it brakes (m/s²) above that. Keeps sensors worth fitting. */
const ROLLER = { speed: 10, brake: 12 };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const approach = (v: number, target: number, step: number) => v + clamp(target - v, -step, step);

export interface Pose { x: number; y: number; h: number }

/** What a battle tells its crafts about each other. Races have none of this. */
export interface Rivals {
  contacts(run: Run, blockId: string): Contact[];
  ray(run: Run, x: number, y: number, dx: number, dy: number, range: number): number;
  ready(run: Run, blockId: string): boolean;
}

/** Per-part actuator state, read by the renderer for animation. */
export interface Actuator { power: number; angle: number }

/**
 * One craft on one track. Racing crafts never touch each other, so a race is simply
 * several independent runs, whether they are shown in turns or side by side.
 * In an arena the runs are owned by a Battle, which adds weapons and contact.
 *
 * Plane coordinates are (x, y) with heading measured from +x toward +y.
 * The renderer maps y to three.js z, which makes positive heading = turn right.
 */
export class Run {
  x: number;
  y: number;
  h: number;
  vx = 0;
  vy = 0;
  w = 0;
  prev: Pose;
  t = 0;
  bumpAt = -Infinity;
  private rolledAt: Record<string, number> = {};
  private rollers: { id: string; front: boolean; side: 1 | -1 }[] = [];
  lapTimes: number[] = [];
  finishTime: number | null = null;
  dnf: string | null = null;
  /** Distance covered in centre line samples; may dip when driving backwards. */
  progress = 0;
  best = 0;
  topSpeed = 0;
  logic: LogicRuntime;
  act: Record<string, Actuator> = {};
  hp = 0;
  maxHp = 0;
  energy = ENERGY_MAX;
  hitAt = -Infinity;
  mass = 0;
  inertia = 0;

  private idx: number;
  private h0: number;
  private bestAt = 0;
  private stillSince: number | null = null;
  private len = 0;
  private wid = 0;
  /** Half width of the whole body, and how far its nose and tail circles sit from the centre. */
  radius = 0;
  private reach = [0, 0];
  private mounts: Record<string, { fwd: number; right: number }> = {};
  private env: SensorEnv;

  constructor(public craft: Craft, public track: Track, seed = 1, public endless = false, start?: Pose, private rivals?: Rivals) {
    const t0 = tangentAt(track.center, track.startIdx);
    this.x = start?.x ?? track.center[track.startIdx].x;
    this.y = start?.y ?? track.center[track.startIdx].y;
    this.h = this.h0 = start?.h ?? Math.atan2(t0.y, t0.x);
    this.prev = { x: this.x, y: this.y, h: this.h };
    this.idx = this.progress = this.best = track.startIdx;
    this.logic = new LogicRuntime(craft, mulberry32(seed));
    this.setCraft(craft);
    const self = this;
    this.env = {
      ray: (id, deg, range) => {
        const m = self.mountWorld(id);
        const a = self.h + deg * RAD;
        return raycast(self.track.segs, m.x, m.y, Math.cos(a), Math.sin(a), range);
      },
      rayFinish: (id, deg, range) => {
        const m = self.mountWorld(id);
        const a = self.h + deg * RAD;
        return raycast([self.track.finishSeg], m.x, m.y, Math.cos(a), Math.sin(a), range);
      },
      crossings: (id) => {
        if (self.track.arena) return 0;
        const d = self.mountProgress(id);
        return self.track.closed ? Math.floor(d / self.track.center.length + 1e-6) : Number(d >= self.track.finishIdx);
      },
      pastFinish: (id) => !self.track.arena && !self.endlessLoop && self.mountProgress(id) >= self.target,
      lineOffset: (id) => {
        if (self.track.arena) return Infinity;
        const m = self.mountWorld(id);
        return -project(self.track, m.x, m.y, self.idx).side;
      },
      get speed() { return self.speed; },
      get sliding() { return self.sliding; },
      get headingDeg() {
        const d = (self.h - self.h0) / RAD;
        return ((((d + 180) % 360) + 360) % 360) - 180;
      },
      get bearingDeg() {
        if (self.track.arena) return 0;
        const t = tangentAt(self.track.center, Math.floor(self.idx));
        const d = (Math.atan2(t.y, t.x) - self.h) / RAD;
        return ((((d + 180) % 360) + 360) % 360) - 180;
      },
      get yawRateDeg() { return self.w / RAD; },
      get sinceBump() { return self.t - self.bumpAt; },
      sinceRoll: (id) => self.t - (self.rolledAt[id] ?? -Infinity),
      rivals: (id) => self.rivals?.contacts(self, id) ?? [],
      rayRival: (id, deg, range) => {
        if (!self.rivals) return Infinity;
        const m = self.mountWorld(id);
        const a = self.h + deg * RAD;
        return self.rivals.ray(self, m.x, m.y, Math.cos(a), Math.sin(a), range);
      },
      ready: (id) => self.rivals?.ready(self, id) ?? false,
      get sinceHit() { return self.t - self.hitAt; },
      get hpPct() { return (self.hp / self.maxHp) * 100; },
      get energyPct() { return (self.energy / ENERGY_MAX) * 100; },
    };
  }

  /** Apply an edited craft mid-run (practice mode). */
  setCraft(craft: Craft) {
    this.craft = craft;
    this.logic.load(craft);
    const size = CHASSIS_SIZES[craft.chassis.size];
    this.hp = this.maxHp ? (this.hp / this.maxHp) * size.hp : size.hp;
    this.maxHp = size.hp;
    this.mass = massOf(craft);
    this.len = size.h * CELL;
    this.wid = size.w * CELL + 0.3;
    const over = HULL[craft.chassis.type];
    this.radius = (size.w * CELL) / 2 + over.side;
    this.reach = [this.len / 2 + over.nose - this.radius, this.radius - this.len / 2 - over.tail];
    this.inertia = (this.mass * (this.len ** 2 + this.wid ** 2)) / 12;
    this.mounts = Object.fromEntries(craft.parts.map((p) => [p.id, mount(craft, p)]));
    this.rollers = craft.parts.filter((p) => p.type === 'roller').map((p) => ({ id: p.id, ...corner(craft, p) }));
    for (const p of craft.parts) this.act[p.id] ??= { power: 0, angle: 0 };
  }

  get speed() { return this.vx * Math.cos(this.h) + this.vy * Math.sin(this.h); }
  /** Sideways speed, m/s. */
  get slip() { return -this.vx * Math.sin(this.h) + this.vy * Math.cos(this.h); }
  get sliding() { return Math.abs(this.slip) > SLIDE_AT; }
  /** Centres of the nose and tail circles. */
  ends(): { x: number; y: number }[] {
    return this.reach.map((e) => ({ x: this.x + Math.cos(this.h) * e, y: this.y + Math.sin(this.h) * e }));
  }

  /** Put the craft somewhere else at rest. */
  place(p: Pose) {
    this.x = p.x;
    this.y = p.y;
    this.h = p.h;
    this.vx = this.vy = this.w = 0;
    this.prev = { ...p };
  }

  get done() { return this.finishTime !== null || this.dnf !== null; }
  get lap() { return Math.min(this.track.laps, this.lapTimes.length + 1); }
  /** 0..1 over the whole race. */
  get fraction() { return clamp((this.best - this.track.startIdx) / (this.target - this.track.startIdx), 0, 1); }
  /** Progress value at which the final line is crossed. */
  get target() { return this.track.closed ? this.track.center.length * this.track.laps : this.track.finishIdx; }
  private get endlessLoop() { return this.endless && this.track.closed; }

  /** Like `progress`, but for one mounted part instead of the craft centre. */
  private mountProgress(id: string) {
    const m = this.mountWorld(id);
    const n = this.track.center.length;
    let d = project(this.track, m.x, m.y, this.idx).i - this.idx;
    if (d > n / 2) d -= n;
    if (d < -n / 2) d += n;
    return this.progress + d;
  }

  mountWorld(id: string) {
    const m = this.mounts[id];
    const c = Math.cos(this.h);
    const s = Math.sin(this.h);
    return { x: this.x + m.fwd * c - m.right * s, y: this.y + m.fwd * s + m.right * c };
  }

  step() {
    if (this.done) return;
    this.prev = { x: this.x, y: this.y, h: this.h };
    this.logic.tick(this.t, DT, this.env);
    this.drive();
    this.x += this.vx * DT;
    this.y += this.vy * DT;
    this.h += this.w * DT;
    this.collide();
    this.t += DT;
    for (const p of this.craft.parts) if (p.type === 'radar') this.act[p.id].angle = (this.logic.state[p.id].dir ?? 0) * RAD;
    if (!this.dnf && !this.track.arena) this.track_();
  }

  private readPower(id: string) {
    const L = this.logic;
    // Priority: brake > reverse > full throttle > power value.
    if (L.input(id, 'stop') > 0) return { p: 0, brake: true };
    const p = L.input(id, 'full') > 0 ? 1 : clamp(L.input(id, 'power'), -100, 100) / 100;
    return { p: L.input(id, 'reverse') > 0 ? -Math.abs(p) : p, brake: false };
  }

  private readSteer(id: string) {
    const L = this.logic;
    const amount = L.field(id, 'amount');
    const left = L.input(id, 'left') > 0;
    const right = L.input(id, 'right') > 0;
    // "Straight" cancels the numeric angle, but an explicit left/right still wins.
    const base = L.input(id, 'center') > 0 ? 0 : L.input(id, 'angle');
    const v = base + (right ? amount : 0) - (left ? amount : 0);
    return clamp(v, -100, 100) / 100;
  }

  private drive() {
    const { craft, mass } = this;
    const type = CHASSIS_TYPES[craft.chassis.type];
    const c = Math.cos(this.h);
    const s = Math.sin(this.h);
    let vf = this.vx * c + this.vy * s;
    let vl = -this.vx * s + this.vy * c;
    const maxGrip = type.grip * G;
    const drag = dragOf(craft);

    let force = 0; // forward, N
    let side = 0; // rightward, N
    let torque = 0; // N·m, + = right
    let brake = 0; // m/s²
    let yawTarget: number | null = null;
    let yawRate = 12;

    if (craft.chassis.type === 'wheels') {
      let steer = 0;
      for (const p of craft.parts) {
        const def = PARTS[p.type];
        const a = this.act[p.id];
        if (def.slot === 'steer') {
          a.angle = approach(a.angle, this.readSteer(p.id), def.speed! * DT);
          steer = a.angle;
        } else if (def.power) {
          const { p: pw, brake: b } = this.readPower(p.id);
          a.power = pw;
          if (b) brake = maxGrip * 0.7;
          force += (pw * def.power) / Math.max(6, Math.abs(vf));
        }
      }
      force = clamp(force, -maxGrip * mass * 0.8, maxGrip * mass * 0.8);
      yawTarget = (vf * Math.tan(steer * MAX_WHEEL_ANGLE)) / (this.len * 0.75);
    } else if (craft.chassis.type === 'treads') {
      const t = { l: 0, r: 0 };
      let power = 0;
      for (const p of craft.parts) {
        const def = PARTS[p.type];
        if (!def.power) continue;
        const { p: pw } = this.readPower(p.id);
        this.act[p.id].power = pw;
        t[def.slot === 'tread-l' ? 'l' : 'r'] = pw * def.speed!;
        power += def.power;
      }
      const limit = Math.min(maxGrip * mass * 0.75, power / Math.max(5, Math.abs(vf)));
      force = clamp(((t.l + t.r) / 2 - vf) * mass * 5, -limit, limit);
      yawTarget = clamp((t.l - t.r) / (this.wid * 2.4), -2.6, 2.6);
      yawRate = 7;
    } else {
      for (const p of craft.parts) {
        const def = PARTS[p.type];
        if (!def.power) continue;
        const a = this.act[p.id];
        const { p: pw, brake: b } = this.readPower(p.id);
        a.power = approach(a.power, pw, 6 * DT);
        if (b) brake = 5; // air flaps
        const f = a.power * def.power * (a.power < 0 ? 0.6 : 1);
        const hover = def.slot === 'fan';
        const target = hover ? this.readSteer(p.id) : clamp(this.logic.input(p.id, 'angle'), -100, 100) / 100;
        a.angle = approach(a.angle, target, def.speed! * DT);
        const phi = a.angle * (hover ? FAN_ANGLE : NOZZLE_ANGLE);
        force += f * Math.cos(phi);
        side -= f * Math.sin(phi) * 0.25;
        torque += f * Math.sin(phi) * this.len * 0.5;
        if (!hover) torque -= f * this.mounts[p.id].right;
      }
    }

    vf += (force / mass) * DT;
    vl += (side / mass) * DT;
    vf -= ((drag * vf * Math.abs(vf)) / mass) * DT;
    vf = approach(vf, 0, (brake + 0.25) * DT);
    // Tyres/skirt resist sliding sideways up to the grip limit.
    vl = approach(vl, 0, maxGrip * (Math.abs(vl) > SLIDE_AT ? SLIDE_GRIP : 1) * DT);

    if (yawTarget !== null) {
      const cap = (maxGrip * OVERSTEER) / Math.max(1, Math.abs(vf));
      this.w += (clamp(yawTarget, -cap, cap) - this.w) * Math.min(1, yawRate * DT);
    } else {
      this.w += (torque / this.inertia) * DT;
      this.w -= this.w * 3.2 * DT;
    }
    this.vx = vf * c - vl * s;
    this.vy = vf * s + vl * c;
    this.topSpeed = Math.max(this.topSpeed, vf);
  }

  /** The roller taking a contact at this end, unless the wall is met almost head-on. */
  private rollerAt(front: boolean, nx: number, ny: number) {
    const across = -nx * Math.sin(this.h) + ny * Math.cos(this.h); // wall normal seen from the craft, + = pushes right
    if (Math.abs(across) < 0.35) return undefined;
    return this.rollers.find((r) => r.front === front && r.side === (across > 0 ? -1 : 1));
  }

  /** The body is two circles (nose and tail); each is pushed out of walls with an impulse. */
  private collide() {
    const r = this.radius;
    let rolling = false;
    for (const end of this.reach) {
      for (const seg of this.track.segs) {
        if (Math.abs(seg.ax - this.x) > 6 || Math.abs(seg.ay - this.y) > 6) continue; // segments are ~2 m long
        const cx = this.x + Math.cos(this.h) * end;
        const cy = this.y + Math.sin(this.h) * end;
        const ex = seg.bx - seg.ax;
        const ey = seg.by - seg.ay;
        const f = clamp(((cx - seg.ax) * ex + (cy - seg.ay) * ey) / (ex * ex + ey * ey || 1), 0, 1);
        let nx = cx - (seg.ax + ex * f);
        let ny = cy - (seg.ay + ey * f);
        const d = Math.hypot(nx, ny);
        if (d >= r || d < 1e-6) continue;
        nx /= d;
        ny /= d;
        this.x += nx * (r - d);
        this.y += ny * (r - d);
        // contact arm relative to the centre of mass
        const rx = cx - nx * r - this.x;
        const ry = cy - ny * r - this.y;
        const vx = this.vx - this.w * ry;
        const vy = this.vy + this.w * rx;
        const vn = vx * nx + vy * ny;
        const roller = this.rollerAt(end === this.reach[0], nx, ny);
        if (roller) {
          this.rolledAt[roller.id] = this.t;
          rolling = true;
        }
        else this.bumpAt = this.t;
        if (seg.limit && !this.dnf) this.dnf = 'Menyentuh batas';
        if (roller?.front && this.speed > 0) {
          // The wheel follows the wall and takes the nose with it.
          const off = Math.sin(Math.atan2(ey, ex) - this.h) * Math.sign(ex * Math.cos(this.h) + ey * Math.sin(this.h));
          this.w = clamp(Math.asin(clamp(off, -1, 1)) * 5, -3, 3);
        }
        if (vn >= 0) continue;
        const rn = rx * ny - ry * nx;
        const j = (-(roller ? 1 : 1.2) * vn) / (1 / this.mass + (rn * rn) / this.inertia);
        const tx = -ny;
        const ty = nx;
        const vt = vx * tx + vy * ty;
        const rt = rx * ty - ry * tx;
        const jt = roller ? 0 : clamp(-vt / (1 / this.mass + (rt * rt) / this.inertia), -0.2 * j, 0.2 * j);
        const jx = nx * j + tx * jt;
        const jy = ny * j + ty * jt;
        this.vx += jx / this.mass;
        this.vy += jy / this.mass;
        this.w += (rx * jy - ry * jx) / this.inertia;
      }
    }
    for (const q of this.rollers) this.act[q.id].power = this.t - (this.rolledAt[q.id] ?? -Infinity) < 0.1 ? this.speed / ROLLER.speed : 0; // for the 3D model
    if (rolling) {
      // Rollers have small bearings: past their rated speed they scrub, so steering through a bend stays faster.
      const v = Math.hypot(this.vx, this.vy);
      const k = v > ROLLER.speed ? approach(v, ROLLER.speed, ROLLER.brake * DT) / v : 1;
      this.vx *= k;
      this.vy *= k;
    }
  }

  /** Lap counting via distance along the centre line, so cutting or reversing never counts. */
  private track_() {
    const n = this.track.center.length;
    const { i } = project(this.track, this.x, this.y, this.idx);
    let d = i - this.idx;
    if (d > n / 2) d -= n;
    if (d < -n / 2) d += n;
    this.idx = i;
    this.progress += d;
    if (this.progress > this.best) {
      if (Math.floor(this.progress / 3) > Math.floor(this.best / 3)) this.bestAt = this.t;
      this.best = this.progress;
    }
    if (!this.track.closed) return this.checkStop();
    const target = n * (this.lapTimes.length + 1);
    if (d > 0 && this.progress >= target) {
      const at = this.t - DT * ((this.progress - target) / d);
      this.lapTimes.push(at - this.lapTimes.reduce((a, b) => a + b, 0));
      if (!this.endless && this.lapTimes.length >= this.track.laps) this.finishTime = at;
    }
    if (!this.endless && this.finishTime === null) this.checkTimeouts();
  }

  /** Stop missions succeed once the craft has stood still past the line for a moment. */
  private checkStop() {
    const still = Math.hypot(this.vx, this.vy) < 0.2 && Math.abs(this.w) < 0.2;
    if (this.progress >= this.target && still) {
      this.stillSince ??= this.t;
      if (this.t - this.stillSince >= 0.5) {
        this.finishTime = this.stillSince;
        this.lapTimes.push(this.stillSince);
        return;
      }
    } else this.stillSince = null;
    if (!this.endless) this.checkTimeouts();
  }

  private checkTimeouts() {
    if (this.t - this.bestAt > STUCK_AFTER) this.dnf = 'Tidak maju selama 20 detik';
    else if (this.t > TIME_LIMIT) this.dnf = 'Kehabisan waktu';
  }

  /** Jump straight to the result. */
  finish() {
    while (!this.done) this.step();
  }
}
