import { upgrade } from '../src/sim/craft';
import { starterCraft } from './starter';
import { describe, expect, it } from 'vitest';
import { LogicRuntime, mulberry32 } from '../src/sim/logic';
import type { Block, Craft, SensorEnv } from '../src/sim/types';

const DT = 1 / 60;
const env: SensorEnv = {
  ray: () => 5, rayFinish: () => Infinity, crossings: () => 0, pastFinish: () => false,
  lineOffset: () => 0, speed: 7, sliding: false, sinceRoll: () => Infinity, headingDeg: 0, yawRateDeg: 0, bearingDeg: 0, rivals: () => [], rayRival: () => Infinity, ready: () => false, sinceHit: Infinity, hpPct: 100, energyPct: 100, sinceBump: Infinity,
};
const n = (id: string, type: string, cfg = {}, inp = {}): Block => ({ id, type, cfg, inp, bx: 0, by: 0 });

function board(nodes: Block[], wires: string[], parts: Block[] = []) {
  const craft: Craft = {
    id: 'x', name: 'x', color: '', chassis: { type: 'wheels', size: 'S' }, nodes,
    parts: parts.map((p) => ({ ...p, x: 0, y: 0, rot: 0 })),
    wires: wires.map((w) => {
      const [a, b] = w.split('>');
      return { from: a.split('.') as [string, string], to: b.split('.') as [string, string] };
    }),
  };
  const rt = new LogicRuntime(craft, mulberry32(1));
  let k = 0;
  const run = (ticks: number, e = env, each?: () => void) => {
    for (let i = 0; i < ticks; i++) { rt.tick(k++ * DT, DT, e); each?.(); }
  };
  return { rt, run };
}

describe('logic board', () => {
  it('evaluates chains in one tick regardless of insertion order', () => {
    const { rt, run } = board([n('m', 'mul', {}, { b: 3 }), n('s', 'sub'), n('a', 'const', { value: 10 }), n('b', 'const', { value: 4 })],
      ['s.out>m.a', 'a.out>s.a', 'b.out>s.b']);
    run(1);
    expect(rt.out.m.out).toBe(18);
  });

  it('timer ticks at t=0 and then once per interval', () => {
    const { rt, run } = board([n('t', 'timer', { every: 0.5 })], []);
    let ticks = 0;
    run(121, env, () => (ticks += rt.out.t.tick));
    expect(ticks).toBe(5); // 0, 0.5, 1, 1.5, 2
  });

  it('sums several wires on one input', () => {
    const { rt, run } = board([n('a', 'const', { value: 2 }), n('b', 'const', { value: 5 }), n('c', 'add')], ['a.out>c.a', 'b.out>c.a']);
    run(1);
    expect(rt.out.c.out).toBe(7);
  });

  it('survives feedback loops and division by zero', () => {
    const { rt, run } = board([n('c', 'add', {}, { b: 1 }), n('d', 'div', {}, { a: 1, b: 0 })], ['c.out>c.a']);
    run(10);
    expect(rt.out.c.out).toBe(10);
    expect(rt.out.d.out).toBe(0);
  });

  it('random stays in range and only changes when rolled', () => {
    const { rt, run } = board([n('t', 'timer', { every: 0.5 }), n('r', 'random', { min: 3, max: 9 })], ['t.tick>r.roll']);
    const seen = new Set<number>();
    run(180, env, () => seen.add(rt.out.r.out));
    expect(seen.size).toBeLessThanOrEqual(7);
    expect(seen.size).toBeGreaterThan(3);
    for (const v of seen) expect(v >= 3 && v <= 9).toBe(true);
  });

  it('variables with the same name share a value without wires', () => {
    const { rt, run } = board(
      [n('c', 'const', { value: 42 }), n('w', 'var', { name: 2 }), n('r', 'var', { name: 2 }), n('o', 'var', { name: 3, init: 7 })],
      ['c.out>w.value']);
    run(2);
    expect(rt.out.r.out).toBe(42);
    expect(rt.out.o.out).toBe(7);
  });

  it('any number field can read a variable directly', () => {
    const { rt, run } = board([
      n('v', 'var', { name: 0, init: 6 }),
      { ...n('m', 'mul', {}, { a: 2 }), bind: { b: 0 } },
      { ...n('c', 'clamp', { min: 0 }, { a: 99 }), bind: { 'cfg:max': 0 } },
    ], []);
    run(1);
    expect(rt.out.m.out).toBe(12);
    expect(rt.out.c.out).toBe(6);
  });

  it('delay re-emits an event after the wait', () => {
    const { rt, run } = board([n('t', 'timer', { every: 10 }), n('d', 'delay', { wait: 0.5 })], ['t.tick>d.in']);
    run(29);
    expect(rt.out.d.out).toBe(0);
    let fired = 0;
    run(5, env, () => (fired += rt.out.d.out));
    expect(fired).toBe(1);
  });
});

describe('sensors', () => {
  it('proximity only reports walls within its range, and "clear" is its inverse', () => {
    const { rt, run } = board([], [], [n('in', 'prox', {}, { max: 8 }), n('far', 'prox', {}, { max: 4 })]);
    run(1, { ...env, ray: (_i, _a, r) => (5 <= r ? 5 : Infinity) });
    expect([rt.out.in.hit, rt.out.in.clear]).toEqual([1, 0]);
    expect([rt.out.far.hit, rt.out.far.clear]).toEqual([0, 1]);
  });

  it('proximity range can be driven by a wire', () => {
    const { rt, run } = board([n('c', 'const', { value: 4 })], ['c.out>p.max'], [n('p', 'prox')]);
    run(1, { ...env, ray: (_i, _a, r) => (5 <= r ? 5 : Infinity) });
    expect(rt.out.p.hit).toBe(0);
  });

  it('sonar tells the finish line and the wall apart, each after its own delay', () => {
    const { rt, run } = board([n('t', 'timer', { every: 10 })], ['t.tick>s.ping'], [n('s', 'sonar')]);
    const e = { ...env, ray: () => 30, rayFinish: () => 12 };
    const at: Record<string, number> = {};
    let k = 0;
    run(60, e, () => { for (const p of ['echo', 'finish', 'miss']) if (rt.out.s[p]) at[p] = k; k++; });
    expect(at.miss).toBeUndefined();
    expect(at.finish / 60).toBeCloseTo(0.2, 1);
    expect(at.echo / 60).toBeCloseTo(0.5, 1);
    expect([rt.out.s.dist, rt.out.s.fdist]).toEqual([30, 12]);
  });

  it('bearing flags a craft that faces the wrong way', () => {
    const { rt, run } = board([], [], [n('b', 'bearing')]);
    run(1, { ...env, bearingDeg: -20 });
    expect([rt.out.b.ok, rt.out.b.wrong, rt.out.b.angle]).toEqual([1, 0, -15]);
    run(1, { ...env, bearingDeg: 170 });
    expect([rt.out.b.ok, rt.out.b.wrong]).toEqual([0, 1]);
  });
});

it('upgrade drops the old proximity minimum but keeps everything else', () => {
  const old = starterCraft('s');
  Object.assign(old.parts[0].inp, { min: 2 });
  old.parts[0].bind = { min: 0, max: 1 };
  old.nodes.push(n('c', 'const'), n('k', 'clamp'));
  old.wires.push({ from: ['c', 'out'], to: ['pl', 'min'] }, { from: ['c', 'out'], to: ['pr', 'max'] });
  const c = upgrade(old);
  expect(c.parts[0].inp).toEqual({ max: 6.5 });
  expect(c.parts[0].bind).toEqual({ max: 1 });
  expect(c.wires.map((w) => w.to.join('.'))).toEqual(['st.right', 'st.left', 'pr.max']);
});
