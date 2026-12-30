import { describe, expect, it } from 'vitest';
import { CHASSIS_SIZES } from '../src/sim/catalog';
import { Battle, BATTLE_LIMIT } from '../src/sim/battle';
import { DUMMIES, FIGHTERS } from '../src/sim/bots';
import { radarRange } from '../src/sim/catalog';
import { getTrack } from '../src/sim/track';
import type { Craft, Part } from '../src/sim/types';
import { rankInto, type RecordEntry } from '../src/game/store';

const part = (id: string, type: string, x: number, y: number, inp = {}, cfg = {}): Part => ({ id, type, x, y, rot: 0, cfg, inp, bx: 0, by: 0 });
const gun = (parts: Part[], wires: [string, string][] = []): Craft => ({
  id: 'g', name: 'g', color: '#000', chassis: { type: 'wheels', size: 'L' }, parts, nodes: [],
  wires: wires.map(([a, b]) => ({ from: a.split('.') as [string, string], to: b.split('.') as [string, string] })),
});

/** Shooter at the origin looking along +x, target placed by the test. The arena's crates are left out. */
function duel(shooter: Craft, x: number, y: number, crates = false) {
  const arena = getTrack('alun');
  const open = crates ? arena : { ...arena, segs: [] };
  const b = new Battle([shooter, DUMMIES[0]], open, 1);
  b.fighters[0].run.place({ x: 0, y: 0, h: 0 });
  b.fighters[1].run.place({ x, y, h: 0 });
  return b;
}
const run = (b: Battle, s: number) => { for (let i = 0; i < s * 60; i++) b.step(); return b; };

describe('radar', () => {
  const radar = (inp = {}, cfg = {}) => gun([part('r', 'radar', 2, 2, inp, cfg)]);
  const out = (b: Battle) => b.fighters[0].run.logic.out.r;

  it('reports bearing and distance, right being positive', () => {
    const o = out(run(duel(radar(), 15, 4), 0.1));
    expect(o.seen).toBe(1);
    expect(o.angle).toBeGreaterThan(10);
    expect(o.dist).toBeGreaterThan(12);
  });

  it('only sees inside its cone, and the dish can be turned', () => {
    expect(out(run(duel(radar(), 0, 15), 0.1)).lost).toBe(1);
    expect(out(run(duel(radar({ aim: 90 }), 0, 15), 0.1)).seen).toBe(1);
  });

  it('sweeps with spin and stops where it was when spin ends', () => {
    const c = gun([part('r', 'radar', 2, 2, {}, { cone: 20 })], [['r.lost', 'm.a'], ['m.out', 'r.spin']]);
    c.nodes.push({ id: 'm', type: 'mul', cfg: {}, inp: { b: 180 }, bx: 0, by: 0 });
    const b = run(duel(c, 0, 15), 2);
    expect(out(b).seen).toBe(1);
    expect(b.fighters[0].run.logic.state.r.dir).toBeGreaterThan(70);
  });

  it('trades width for reach', () => {
    expect(radarRange(20)).toBe(60);
    expect(radarRange(120)).toBeLessThan(25);
  });

  it('cannot look through bricks', () => {
    // crate at (11, 7), size 3
    expect(out(run(duel(radar({ aim: 32 }), 22, 14, true), 0.1)).seen).toBe(0);
    expect(out(run(duel(radar({ aim: 32 }), 22, 14), 0.1)).seen).toBe(1);
  });
});

describe('weapons', () => {
  it('laser turns its turret first, then hits; it runs on energy', () => {
    const b = duel(gun([part('l', 'laser', 2, 2, { fire: 1, aim: 90 })]), 0, 15);
    run(b, 0.2);
    expect(b.fighters[1].run.hp).toBe(CHASSIS_SIZES.M.hp);
    let low = 100;
    for (let i = 0; i < 240; i++) { b.step(); low = Math.min(low, b.fighters[0].run.energy); }
    expect(b.fighters[1].run.hp).toBeLessThan(CHASSIS_SIZES.M.hp);
    expect(low).toBeLessThan(92);
  });

  it('flamethrower needs to be close', () => {
    const c = gun([part('f', 'flame', 2, 0, { fire: 1 })]);
    expect(run(duel(c, 15, 0), 1).fighters[1].run.hp).toBe(CHASSIS_SIZES.M.hp);
    expect(run(duel(c, 7, 0), 1).fighters[1].run.hp).toBeLessThan(280);
  });

  it('missile follows a target that is off to the side, but not one behind', () => {
    const c = gun([part('m', 'missile', 2, 2, { fire: 1 })]);
    expect(run(duel(c, 20, 8), 2).fighters[1].run.hp).toBeLessThan(CHASSIS_SIZES.M.hp);
    expect(run(duel(c, -20, 0), 2).fighters[1].run.hp).toBe(CHASSIS_SIZES.M.hp);
  });

  it('bricks stop shots', () => {
    const c = gun([part('l', 'laser', 2, 2, { fire: 1, aim: 32 })]);
    expect(run(duel(c, 22, 14, true), 2).fighters[1].run.hp).toBe(CHASSIS_SIZES.M.hp);
  });
});

describe('battle', () => {
  const fight = (seed: number) => { const b = new Battle([FIGHTERS[1].craft, FIGHTERS[3].craft], getTrack('gang'), seed); b.finish(); return b; };

  it('is deterministic for the same seed', () => {
    const [a, b] = [fight(3), fight(3)];
    expect(a.t).toBe(b.t);
    expect(a.fighters.map((f) => f.damage)).toEqual(b.fighters.map((f) => f.damage));
  });

  it('ends with a winner on top, who earns the bonus', () => {
    const b = fight(3);
    const [w, l] = b.ranking;
    expect(l.diedAt).not.toBeNull();
    expect(w.kills).toBe(1);
    expect(b.score(w)).toBeGreaterThan(w.damage + 50);
    expect(b.score(l)).toBe(Math.round(l.damage + l.kills * 50));
  });

  it('stops at the time limit and gives nothing for hiding', () => {
    const b = new Battle([DUMMIES[0], DUMMIES[0]], getTrack('alun'), 1);
    b.finish();
    expect(b.t).toBeCloseTo(BATTLE_LIMIT, 1);
    expect(b.fighters.map((f) => b.score(f))).toEqual([0, 0]);
  });

  it('on time, the survivor who dealt more damage wins', () => {
    const b = new Battle([DUMMIES[0], DUMMIES[0]], getTrack('alun'), 1);
    b.fighters[1].damage = 80;
    b.fighters[1].run.hp = 20;
    b.finish();
    expect(b.ranking[0]).toBe(b.fighters[1]);
  });

  it('crafts cannot drive through each other', () => {
    const b = duel(gun([part('s', 'steer-s', 2, 2), part('e', 'engine-l', 2, 4)]), 9, 0);
    let near = Infinity;
    for (let i = 0; i < 180; i++) {
      b.step();
      const [p, q] = b.fighters.map((f) => f.run);
      near = Math.min(near, ...p.ends().flatMap((u) => q.ends().map((v) => Math.hypot(u.x - v.x, u.y - v.y) - p.radius - q.radius)));
    }
    expect(near).toBeGreaterThan(-0.4);
    expect(b.fighters[1].run.x).toBeGreaterThan(9.5);
  });

  it('practice brings wrecks back', () => {
    const b = new Battle([gun([part('l', 'laser', 2, 2)]), DUMMIES[0]], getTrack('alun'), 1, true);
    b.fighters[1].run.hp = 0;
    run(b, 1);
    expect(b.fighters[1].diedAt).not.toBeNull();
    run(b, 2);
    expect(b.fighters[1].run.hp).toBe(CHASSIS_SIZES.M.hp);
    expect(b.done).toBe(false);
  });
});

it('arena records put the highest score first', () => {
  const e = (craftId: string, time: number): RecordEntry => ({ craftId, name: craftId, color: '', time, at: 0, bot: false });
  let list = rankInto([], e('a', 200), true).list;
  list = rankInto(list, e('b', 350), true).list;
  expect(list.map((r) => r.time)).toEqual([350, 200]);
});
