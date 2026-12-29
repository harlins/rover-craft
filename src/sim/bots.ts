import { blockDef, PARTS } from './catalog';
import type { Block, ChassisSize, ChassisType, Craft, Part, Wire } from './types';

export interface BotDef { craft: Craft; level: string; how: string }

type PartSpec = [id: string, type: string, x: number, y: number, cfg?: Record<string, number>, inp?: Record<string, number>];
type NodeSpec = [id: string, type: string, col: number, row: number, cfg?: Record<string, number>, inp?: Record<string, number>];

const COL = 296;

/** Bots use exactly the same parts and wiring as the player, so they double as templates. */
function make(
  id: string, name: string, color: string, type: ChassisType, size: ChassisSize,
  parts: PartSpec[], nodes: NodeSpec[], wires: string[],
): Craft {
  const outCol = nodes.reduce((m, n) => Math.max(m, n[2]), 0) + 1;
  const y = { sensor: 30, drive: 30 };
  const P: Part[] = parts.map(([pid, t, x, py, cfg = {}, inp = {}]) => {
    const def = PARTS[t];
    const by = y[def.group];
    y[def.group] += blockHeight(t) + 26;
    return { id: pid, type: t, x, y: py, rot: 0, cfg, inp, bx: def.group === 'sensor' ? 30 : 30 + outCol * COL, by };
  });
  const N: Block[] = nodes.map(([nid, t, col, row, cfg = {}, inp = {}]) => ({
    id: nid, type: t, cfg, inp, bx: 30 + col * COL, by: 30 + row * 190,
  }));
  const W: Wire[] = wires.map((w) => {
    const [a, b] = w.split(' > ');
    return { from: a.split('.') as [string, string], to: b.split('.') as [string, string] };
  });
  return { id, name, color, chassis: { type, size }, parts: P, nodes: N, wires: W };
}

export const HEAD_H = 38;
export const ROW_H = 28;
export const blockHeight = (type: string) => {
  const d = blockDef(type);
  return HEAD_H + (d.inputs.length + d.outputs.length + d.fields.length) * ROW_H + 8;
};

export const BOTS: BotDef[] = [
  {
    level: 'Santai',
    how: 'Dua proximity ke steering wheel. Kalau nabrak, bumper menyuruh engine mundur sebentar.',
    craft: make('bot-toki', 'Toki', '#f2b705', 'wheels', 'S', [
      ['pl', 'prox', 0, 0, { angle: -30 }, { max: 7.5 }],
      ['pr', 'prox', 2, 0, { angle: 30 }, { max: 7.5 }],
      ['st', 'steer-s', 1, 1, { amount: 65 }],
      ['en', 'engine-s', 1, 3],
      ['fi', 'finish', 0, 1],
      ['bu', 'bumper', 2, 1],
    ], [
      ['ho', 'hold', 1, 0, { time: 0.5 }],
    ], ['pl.hit > st.right', 'pr.hit > st.left', 'fi.past > en.stop', 'bu.hit > ho.in', 'ho.out > en.reverse']),
  },
  {
    level: 'Santai',
    how: 'Tiap sensor mengerem rantai di sisi seberangnya.',
    craft: make('bot-badak', 'Badak', '#3f8f4f', 'treads', 'M', [
      ['pl', 'prox', 0, 0, { angle: -40 }, { max: 6 }],
      ['pr', 'prox', 3, 0, { angle: 40 }, { max: 6 }],
      ['tl', 'tread-l', 0, 3],
      ['tr', 'tread-r', 3, 3],
      ['fi', 'finish', 1, 0],
    ], [], ['pl.hit > tr.stop', 'pr.hit > tl.stop', 'fi.past > tl.stop', 'fi.past > tr.stop']),
  },
  {
    level: 'Lincah',
    how: 'Mengikuti garis tengah. Gyro meredam ayunan supaya tidak oleng.',
    craft: make('bot-capung', 'Capung', '#1c9ad6', 'hover', 'S', [
      ['li', 'line', 1, 0, { view: 4 }],
      ['gy', 'gyro', 0, 0],
      ['fi', 'finish', 2, 0],
      ['fa', 'fan-s', 0, 4, {}, { power: 75 }],
    ], [
      ['g1', 'mul', 1, 0, {}, { b: 1.2 }],
      ['g2', 'mul', 1, 1, {}, { b: 2.5 }],
      ['su', 'sub', 2, 0],
    ], ['li.offset > g1.a', 'gy.rate > g2.a', 'g1.out > su.a', 'g2.out > su.b', 'su.out > fa.angle', 'fi.past > fa.stop']),
  },
  {
    level: 'Lincah',
    how: 'Selisih jarak kiri dan kanan mengatur nozzle. Tenaga turun kalau dinding depan mendekat.',
    craft: make('bot-kembar', 'Si Kembar', '#e4572e', 'thruster', 'S', [
      ['pl', 'prox', 0, 0, { angle: -35 }, { max: 14 }],
      ['pr', 'prox', 2, 0, { angle: 35 }, { max: 14 }],
      ['gy', 'gyro', 1, 1],
      ['fi', 'finish', 1, 0],
      ['pf', 'prox', 1, 2, {}, { max: 20 }],
      ['tl', 'thr-s', 0, 4, {}, { power: 60 }],
      ['tr', 'thr-s', 2, 4, {}, { power: 60 }],
    ], [
      ['di', 'sub', 1, 0],
      ['ga', 'if', 1, 1, {}, { yes: 10, no: 75 }],
      ['gm', 'mul', 1, 2, {}, { b: 3 }],
      ['mx', 'max', 2, 2, {}, { b: 50 }],
      ['g1', 'mul', 2, 0, {}, { b: 12 }],
      ['g2', 'mul', 2, 1, {}, { b: 0.9 }],
      ['su', 'sub', 3, 0],
    ], [
      'pr.dist > di.a', 'pl.dist > di.b', 'di.out > g1.a', 'gy.rate > g2.a',
      'g1.out > su.a', 'g2.out > su.b', 'su.out > tl.angle', 'su.out > tr.angle',
      'pf.finish > ga.cond', 'ga.out > tl.power', 'ga.out > tr.power', 'pf.dist > gm.a', 'gm.out > mx.a', 'mx.out > ga.no',
      'fi.past > tl.stop', 'fi.past > tr.stop',
    ]),
  },
  {
    level: 'Jago',
    how: 'Sonar di-ping timer untuk mengatur gas, selisih proximity untuk setir.',
    craft: make('bot-profesor', 'Profesor', '#7a4fb5', 'wheels', 'M', [
      ['pl', 'prox', 0, 0, { angle: -40 }, { max: 18 }],
      ['so', 'sonar', 1, 0, { angle: 0, cone: 5, range: 50 }],
      ['pr', 'prox', 3, 0, { angle: 40 }, { max: 18 }],
      ['fi', 'finish', 0, 1],
      ['sp', 'speedo', 3, 1],
      ['st', 'steer-m', 1, 1],
      ['en', 'engine-l', 1, 4],
    ], [
      ['di', 'sub', 1, 1],
      ['ti', 'timer', 1, 2, { every: 0.5 }],
      ['g1', 'mul', 2, 1, {}, { b: 7 }],
      ['ne', 'compare', 1, 0, { op: 0 }, { b: 48 }],
      ['fa', 'compare', 1, 3, { op: 1 }, { b: 9 }],
      ['an', 'and', 2, 2],
      ['g2', 'mul', 2, 0, {}, { b: 2.2 }],
      ['cl', 'clamp', 3, 0, { min: 22, max: 100 }],
    ], [
      'ti.tick > so.ping', 'so.dist > g2.a', 'so.fdist > ne.a', 'sp.speed > fa.a',
      'ne.out > an.a', 'fa.out > an.b', 'an.out > en.stop', 'g2.out > cl.a', 'cl.out > en.power',
      'pr.dist > di.a', 'pl.dist > di.b', 'di.out > g1.a', 'g1.out > st.angle', 'fi.past > en.stop',
    ]),
  },
];

/** First craft a new player gets: the smallest wiring that drives itself. */
export const starterCraft = (id: string): Craft => ({
  ...make(id, 'Rover Pertama', '#d7263d', 'wheels', 'S', [
    ['pl', 'prox', 0, 0, { angle: -45 }, { max: 6.5 }],
    ['pr', 'prox', 2, 0, { angle: 45 }, { max: 6.5 }],
    ['st', 'steer-s', 1, 1],
    ['en', 'engine-s', 1, 3],
  ], [], ['pl.hit > st.right', 'pr.hit > st.left']),
});

export function emptyCraft(id: string, name: string): Craft {
  return { id, name, color: '#d7263d', chassis: { type: 'wheels', size: 'S' }, parts: [], nodes: [], wires: [] };
}
