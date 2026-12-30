import { ENERGY_MAX, ENERGY_REGEN, PARTS } from './catalog';
import { mulberry32 } from './logic';
import { DT, Run, type Pose, type Rivals } from './run';
import { rayCircle, raycast, type Track } from './track';
import type { Contact, Craft, WeaponSpec } from './types';

export const BATTLE_LIMIT = 90;
const RESPAWN = 2.5;
const SPAWN_SPREAD = 1.5;
const FLAME_HALF_ANGLE = 14;
const MISSILE_SPEED = 21;
const MISSILE_TURN = 95;
const MISSILE_SEEK = 50;
const BLAST = 3;
/** An emptied battery must recover this much before flames restart, so they do not sputter. */
const RESTART_AT = 18;
const RAD = Math.PI / 180;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

export interface Fighter {
  run: Run;
  damage: number;
  kills: number;
  diedAt: number | null;
  lastHitBy: Fighter | null;
  /** Seconds until each weapon may fire again. */
  cool: Record<string, number>;
  drained: boolean;
}

export interface Missile { id: number; owner: Fighter; x: number; y: number; h: number; left: number; damage: number }

/** Things that just happened, for the renderer. It empties the list. */
export type Fx =
  | { kind: 'laser'; x: number; y: number; tx: number; ty: number; hit: boolean }
  | { kind: 'flame'; x: number; y: number; h: number; range: number }
  | { kind: 'boom'; x: number; y: number }
  | { kind: 'wreck'; x: number; y: number; color: string };

/** Several crafts in one arena: contact, weapons, and who is left standing. Deterministic per seed. */
export class Battle implements Rivals {
  t = 0;
  done = false;
  fighters: Fighter[];
  missiles: Missile[] = [];
  fx: Fx[] = [];
  private nextId = 0;
  private rng: () => number;

  constructor(crafts: Craft[], public arena: Track, seed = 1, public endless = false) {
    // Corner, exact spot and heading all depend on the seed: a craft has to find its enemy, not just drive ahead.
    const rng = (this.rng = mulberry32(seed));
    const starts = arena.starts.map((s) => this.scatter(s));
    for (let i = starts.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [starts[i], starts[j]] = [starts[j], starts[i]];
    }
    this.fighters = crafts.map((craft, i) => ({
      run: new Run(craft, arena, seed + i, endless, starts[i], this),
      damage: 0, kills: 0, diedAt: null, lastHitBy: null, cool: {}, drained: false,
    }));
  }

  /** Somewhere inside the start ring, facing anywhere. */
  private scatter(s: Pose): Pose {
    const [a, r] = [this.rng() * Math.PI * 2, Math.sqrt(this.rng()) * SPAWN_SPREAD];
    return { x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r, h: (this.rng() * 2 - 1) * Math.PI };
  }

  private others(run: Run) {
    return this.fighters.filter((f) => f.run !== run && f.diedAt === null);
  }

  contacts(run: Run, blockId: string): Contact[] {
    const m = run.mountWorld(blockId);
    const out: Contact[] = [];
    for (const { run: r } of this.others(run)) {
      const [dx, dy] = [r.x - m.x, r.y - m.y];
      const dist = Math.hypot(dx, dy) || 0.01;
      if (raycast(this.arena.segs, m.x, m.y, dx / dist, dy / dist, dist) < Infinity) continue;
      out.push({ deg: wrap((Math.atan2(dy, dx) - run.h) / RAD), dist });
    }
    return out;
  }

  ray(run: Run, x: number, y: number, dx: number, dy: number, range: number) {
    return this.trace(run, x, y, dx, dy, range).dist;
  }

  private trace(run: Run, x: number, y: number, dx: number, dy: number, range: number) {
    let best: { dist: number; who: Fighter | null } = { dist: Infinity, who: null };
    for (const f of this.others(run)) {
      for (const e of f.run.ends()) {
        const dist = rayCircle(x, y, dx, dy, e.x, e.y, f.run.radius);
        if (dist <= range && dist < best.dist) best = { dist, who: f };
      }
    }
    return best;
  }

  ready(run: Run, blockId: string) {
    const f = this.fighters.find((q) => q.run === run);
    const part = run.craft.parts.find((p) => p.id === blockId);
    return !!f && !!part && this.canFire(f, blockId, PARTS[part.type].weapon!);
  }

  private canFire(f: Fighter, id: string, w: WeaponSpec) {
    if (w.kind === 'flame') return !f.drained && f.run.energy > 0;
    return (f.cool[id] ?? 0) <= 0 && f.run.energy >= w.energy;
  }

  step() {
    if (this.done) return;
    for (const f of this.fighters) if (f.diedAt === null) f.run.step();
    this.touch();
    for (const f of this.fighters) if (f.diedAt === null) this.arms(f);
    this.fly();
    this.t += DT;
    this.bury();
  }

  private arms(f: Fighter) {
    const { run } = f;
    run.energy = Math.min(ENERGY_MAX, run.energy + ENERGY_REGEN * DT);
    if (f.drained && run.energy >= RESTART_AT) f.drained = false;
    for (const p of run.craft.parts) {
      const w = PARTS[p.type].weapon;
      if (!w) continue;
      const act = run.act[p.id];
      f.cool[p.id] = Math.max(0, (f.cool[p.id] ?? 0) - DT);
      act.power = Math.max(0, act.power - DT * 6);
      const goal = clamp(wrap(run.logic.input(p.id, 'aim')), -w.arc, w.arc);
      // A full-circle turret takes the short way round.
      const now = act.angle / RAD;
      const gap = w.arc >= 180 ? wrap(goal - now) : goal - now;
      const deg = now + clamp(gap, -w.slew * DT, w.slew * DT);
      act.angle = (w.arc >= 180 ? wrap(deg) : deg) * RAD;
      if (run.logic.input(p.id, 'fire') <= 0 || !this.canFire(f, p.id, w)) continue;
      this.shoot(f, p.id, w, run.h + act.angle);
      act.power = 1;
    }
  }

  private shoot(f: Fighter, id: string, w: WeaponSpec, h: number) {
    const { run } = f;
    const m = run.mountWorld(id);
    const [dx, dy] = [Math.cos(h), Math.sin(h)];
    if (w.kind === 'laser') {
      run.energy -= w.energy;
      f.cool[id] = w.cooldown;
      const wall = Math.min(w.range, raycast(this.arena.segs, m.x, m.y, dx, dy, w.range));
      const { dist, who } = this.trace(run, m.x, m.y, dx, dy, wall);
      const end = Math.min(dist, wall);
      if (who) this.hurt(who, f, w.damage);
      this.fx.push({ kind: 'laser', x: m.x, y: m.y, tx: m.x + dx * end, ty: m.y + dy * end, hit: !!who || wall < w.range });
    } else if (w.kind === 'flame') {
      run.energy -= w.energy * DT;
      if (run.energy <= 0) {
        run.energy = 0;
        f.drained = true;
      }
      const heading = (h - run.h) / RAD;
      for (const o of this.others(run)) {
        const [ox, oy] = [o.run.x - m.x, o.run.y - m.y];
        const dist = Math.hypot(ox, oy) || 0.01;
        if (dist - o.run.radius > w.range) continue;
        // Wide enough to catch a craft whose edge, not centre, is in the flames.
        const slack = Math.atan2(o.run.radius, dist) / RAD;
        if (Math.abs(wrap((Math.atan2(oy, ox) - run.h) / RAD - heading)) > FLAME_HALF_ANGLE + slack) continue;
        if (raycast(this.arena.segs, m.x, m.y, ox / dist, oy / dist, dist) < Infinity) continue;
        this.hurt(o, f, w.damage * DT);
      }
      const range = Math.min(w.range, raycast(this.arena.segs, m.x, m.y, dx, dy, w.range));
      this.fx.push({ kind: 'flame', x: m.x, y: m.y, h, range });
    } else {
      run.energy -= w.energy;
      f.cool[id] = w.cooldown;
      this.missiles.push({ id: this.nextId++, owner: f, x: m.x, y: m.y, h, left: w.range, damage: w.damage });
    }
  }

  private fly() {
    this.missiles = this.missiles.filter((m) => {
      let aim: Contact | null = null;
      for (const o of this.others(m.owner.run)) {
        const [dx, dy] = [o.run.x - m.x, o.run.y - m.y];
        const dist = Math.hypot(dx, dy) || 0.01;
        const deg = wrap((Math.atan2(dy, dx) - m.h) / RAD);
        if (Math.abs(deg) > MISSILE_SEEK || (aim && aim.dist < dist)) continue;
        if (raycast(this.arena.segs, m.x, m.y, dx / dist, dy / dist, dist) < Infinity) continue;
        aim = { deg, dist };
      }
      if (aim) m.h += clamp(aim.deg, -MISSILE_TURN * DT, MISSILE_TURN * DT) * RAD;
      const go = MISSILE_SPEED * DT;
      const [dx, dy] = [Math.cos(m.h), Math.sin(m.h)];
      const wall = raycast(this.arena.segs, m.x, m.y, dx, dy, go + 0.2);
      const { who } = this.trace(m.owner.run, m.x, m.y, dx, dy, Math.min(go + 0.2, wall));
      m.left -= go;
      if (!who && wall === Infinity && m.left > 0) {
        m.x += dx * go;
        m.y += dy * go;
        return true;
      }
      this.fx.push({ kind: 'boom', x: m.x, y: m.y });
      for (const o of this.others(m.owner.run)) {
        const d = Math.max(0, Math.hypot(o.run.x - m.x, o.run.y - m.y) - o.run.radius);
        if (o === who) this.hurt(o, m.owner, m.damage);
        else if (d < BLAST) this.hurt(o, m.owner, m.damage * 0.6 * (1 - d / BLAST));
      }
      return false;
    });
  }

  private hurt(who: Fighter, by: Fighter, amount: number) {
    const real = Math.min(amount, who.run.hp);
    who.run.hp -= real;
    who.run.hitAt = who.run.t;
    who.lastHitBy = by;
    by.damage += real;
  }

  /** Deaths are settled after everyone has fired, so two crafts can take each other out. */
  private bury() {
    for (const f of this.fighters) {
      if (f.diedAt === null && f.run.hp <= 1e-6) {
        f.run.hp = 0;
        f.diedAt = this.t;
        if (f.lastHitBy) f.lastHitBy.kills++;
        this.fx.push({ kind: 'wreck', x: f.run.x, y: f.run.y, color: f.run.craft.color });
      } else if (this.endless && f.diedAt !== null && this.t - f.diedAt > RESPAWN) this.revive(f);
    }
    if (this.endless) return;
    const alive = this.fighters.filter((f) => f.diedAt === null).length;
    if (alive <= 1 || this.t >= BATTLE_LIMIT) this.done = true;
  }

  private revive(f: Fighter) {
    const room = (p: Pose) => Math.min(...this.others(f.run).map((o) => Math.hypot(o.run.x - p.x, o.run.y - p.y)), 99);
    f.run.place(this.scatter(this.arena.starts.reduce((a, b) => (room(b) > room(a) ? b : a))));
    f.run.hp = f.run.maxHp;
    f.run.energy = ENERGY_MAX;
    f.diedAt = null;
  }

  /** Crafts are solid here: push overlapping bodies apart and exchange momentum. */
  private touch() {
    const live = this.fighters.filter((f) => f.diedAt === null).map((f) => f.run);
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const [a, b] = [live[i], live[j]];
        if (Math.hypot(a.x - b.x, a.y - b.y) > 8) continue;
        for (let p = 0; p < 2; p++) {
          for (let q = 0; q < 2; q++) {
            const [ca, cb] = [a.ends()[p], b.ends()[q]];
            let [nx, ny] = [cb.x - ca.x, cb.y - ca.y];
            const d = Math.hypot(nx, ny);
            const deep = a.radius + b.radius - d;
            if (deep <= 0 || d < 1e-6) continue;
            nx /= d;
            ny /= d;
            const share = b.mass / (a.mass + b.mass);
            a.x -= nx * deep * share;
            a.y -= ny * deep * share;
            b.x += nx * deep * (1 - share);
            b.y += ny * deep * (1 - share);
            a.bumpAt = a.t;
            b.bumpAt = b.t;
            const [ra, rb] = [{ x: ca.x + nx * a.radius - a.x, y: ca.y + ny * a.radius - a.y }, { x: cb.x - nx * b.radius - b.x, y: cb.y - ny * b.radius - b.y }];
            const vn = (b.vx - b.w * rb.y - a.vx + a.w * ra.y) * nx + (b.vy + b.w * rb.x - a.vy - a.w * ra.x) * ny;
            if (vn >= 0) continue;
            const [la, lb] = [ra.x * ny - ra.y * nx, rb.x * ny - rb.y * nx];
            const imp = (-1.2 * vn) / (1 / a.mass + 1 / b.mass + (la * la) / a.inertia + (lb * lb) / b.inertia);
            a.vx -= (nx * imp) / a.mass;
            a.vy -= (ny * imp) / a.mass;
            a.w -= (la * imp) / a.inertia;
            b.vx += (nx * imp) / b.mass;
            b.vy += (ny * imp) / b.mass;
            b.w += (lb * imp) / b.inertia;
          }
        }
      }
    }
  }

  /** Survivors by damage dealt, so hiding does not win on time, then the fallen by how long they lasted. */
  get ranking(): Fighter[] {
    return [...this.fighters].sort((a, b) => {
      if ((a.diedAt === null) !== (b.diedAt === null)) return a.diedAt === null ? -1 : 1;
      if (a.diedAt !== null && b.diedAt !== null && a.diedAt !== b.diedAt) return b.diedAt - a.diedAt;
      return b.damage - a.damage || b.run.hp / b.run.maxHp - a.run.hp / a.run.maxHp;
    });
  }

  /** Damage and kills count for everyone; health and time left only for the winner. */
  score(f: Fighter): number {
    let s = f.damage + f.kills * 50;
    if (f.damage > 0 && f.diedAt === null && this.ranking[0] === f) {
      s += (f.run.hp / f.run.maxHp) * 100 + Math.max(0, BATTLE_LIMIT - this.t);
    }
    return Math.round(s);
  }

  /** Jump straight to the result. */
  finish() {
    while (!this.done) {
      this.step();
      this.fx.length = 0;
    }
  }
}
