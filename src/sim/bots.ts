import { blockDef, PARTS } from './catalog';
import type { Block, ChassisSize, ChassisType, Craft, Part, Wire } from './types';

export interface BotDef { craft: Craft; level: string; how: string }

type PartSpec = [id: string, type: string, x: number, y: number, cfg?: Record<string, number>, inp?: Record<string, number>];
type NodeSpec = [id: string, type: string, col: number, row: number, cfg?: Record<string, number>, inp?: Record<string, number>];

const COL = 296;

/** Bots use exactly the same parts and wiring as the player, so they double as templates. */
export function make(
  id: string, name: string, color: string, type: ChassisType, size: ChassisSize,
  parts: PartSpec[], nodes: NodeSpec[], wires: string[],
): Craft {
  const outCol = nodes.reduce((m, n) => Math.max(m, n[2]), 0) + 1;
  const y = { sensor: 30, drive: 30 };
  const P: Part[] = parts.map(([pid, t, x, py, cfg = {}, inp = {}]) => {
    const def = PARTS[t];
    const side = def.group === 'sensor' ? 'sensor' : 'drive';
    const by = y[side];
    y[side] += blockHeight(t) + 26;
    return { id: pid, type: t, x, y: py, rot: 0, cfg, inp, bx: side === 'sensor' ? 30 : 30 + outCol * COL, by };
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
    how: 'Mengikuti garis tengah. Gyro meredam ayunan supaya tidak oleng, dan gas turun begitu garis finish terlihat.',
    craft: make('bot-capung', 'Capung', '#1c9ad6', 'hover', 'S', [
      ['li', 'line', 1, 0, { view: 4 }],
      ['gy', 'gyro', 0, 0],
      ['fi', 'finish', 2, 0],
      ['pf', 'prox', 1, 1, {}, { max: 12 }],
      ['fa', 'fan-s', 0, 4, {}, { power: 75 }],
    ], [
      ['g1', 'mul', 1, 0, {}, { b: 1.2 }],
      ['g2', 'mul', 1, 1, {}, { b: 2.5 }],
      ['su', 'sub', 2, 0],
      ['ga', 'if', 1, 2, {}, { yes: 20, no: 75 }],
    ], ['li.offset > g1.a', 'gy.rate > g2.a', 'g1.out > su.a', 'g2.out > su.b', 'su.out > fa.angle', 'pf.finish > ga.cond', 'ga.out > fa.power', 'fi.past > fa.stop']),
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

/** Combat bots. Same rules: everything they do is visible on their wiring board. */
export const FIGHTERS: BotDef[] = [
  {
    level: 'Santai',
    how: 'Radar berputar mencari musuh, lalu menyetir ke arahnya sekaligus membidik dua laser. Proximity menjauhkan dari dinding.',
    craft: make('bot-kumbang', 'Kumbang', '#f2b705', 'wheels', 'S', [
      ['pl', 'prox', 0, 0, { angle: -35 }, { max: 5 }],
      ['ra', 'radar', 1, 0, { cone: 50 }],
      ['pr', 'prox', 2, 0, { angle: 35 }, { max: 5 }],
      ['st', 'steer-s', 1, 1],
      ['la', 'laser', 1, 2],
      ['l2', 'laser', 2, 2],
      ['en', 'engine-s', 1, 3, {}, { power: 35 }],
      ['bu', 'bumper', 0, 1],
    ], [
      ['g1', 'mul', 1, 0, {}, { b: 2 }],
      ['ho', 'hold', 1, 1, { time: 0.9 }],
      ['sp', 'mul', 1, 2, {}, { b: 200 }],
      ['nr', 'not', 2, 0],
      ['a1', 'and', 2, 1],
      ['a2', 'and', 2, 2],
      ['fr', 'or', 1, 3],
      ['a3', 'and', 2, 3],
    ], [
      'ra.lost > sp.a', 'sp.out > ra.spin', 'ra.angle > ra.aim',
      'ra.angle > g1.a', 'g1.out > st.angle', 'ra.angle > la.aim', 'ra.seen > la.fire', 'ra.angle > l2.aim', 'ra.seen > l2.fire',
      'ho.out > nr.a', 'pl.hit > a1.a', 'nr.out > a1.b', 'a1.out > st.right', 'pr.hit > a2.a', 'nr.out > a2.b', 'a2.out > st.left',
      'pl.hit > fr.a', 'pr.hit > fr.b', 'fr.out > a3.a', 'bu.hit > a3.b', 'a3.out > ho.in', 'ho.out > en.reverse', 'ho.out > st.left',
    ]),
  },
  {
    level: 'Garang',
    how: 'Radar berputar mencari musuh lalu menguncinya, rantai mengejar sekencang mungkin, dan dua flamethrower menyala begitu jaraknya dekat.',
    craft: make('bot-naga', 'Naga', '#e4572e', 'treads', 'M', [
      ['pl', 'prox', 0, 0, { angle: -30 }, { max: 3 }],
      ['ra', 'radar', 1, 0, { cone: 60 }],
      ['pr', 'prox', 3, 0, { angle: 30 }, { max: 3 }],
      ['fl', 'flame', 1, 1],
      ['f2', 'flame', 2, 1],
      ['tl', 'tread-l', 0, 3],
      ['tr', 'tread-r', 3, 3],
      ['bu', 'bumper', 0, 1],
    ], [
      ['ho', 'hold', 1, 2, { time: 1.1 }],
      ['se', 'if', 1, 0],
      ['sp', 'mul', 1, 4, {}, { b: 200 }],
      ['g1', 'mul', 1, 3, {}, { b: 2.5 }],
      ['le', 'add', 2, 0, {}, { b: 100 }],
      ['ri', 'sub', 2, 1, {}, { a: 100 }],
      ['ne', 'compare', 1, 1, { op: 0 }, { b: 8 }],
      ['an', 'and', 2, 2],
      ['bo', 'and', 2, 3],
      ['nh', 'not', 2, 4],
      ['co', 'and', 3, 0],
      ['fr', 'or', 1, 5],
      ['b2', 'and', 2, 5],
    ], [
      'ra.angle > ra.aim', 'ra.lost > sp.a', 'sp.out > ra.spin',
      'ra.seen > se.cond', 'ra.angle > se.yes', 'se.out > g1.a', 'g1.out > le.a', 'g1.out > ri.b', 'le.out > tl.power', 'ri.out > tr.power',
      'pl.hit > tr.reverse', 'pr.hit > co.a', 'nh.out > co.b', 'co.out > tl.reverse',
      'pl.hit > bo.a', 'pr.hit > bo.b', 'bo.out > ho.in', 'ho.out > nh.a',
      'ra.dist > ne.a', 'ra.seen > an.a', 'ne.out > an.b', 'an.out > fl.fire', 'an.out > f2.fire',
      'ra.angle > fl.aim', 'ra.angle > f2.aim', 'pl.hit > fr.a', 'pr.hit > fr.b', 'fr.out > b2.a', 'bu.hit > b2.b', 'b2.out > ho.in', 'ho.out > tr.reverse',
    ]),
  },
  {
    level: 'Lincah',
    how: 'Radar mengunci musuh dengan mengikuti sudutnya sendiri, dan berputar mencari saat kehilangan. Hover mengitari sambil dua laser menembak.',
    craft: make('bot-elang', 'Elang', '#1c9ad6', 'hover', 'M', [
      ['pl', 'prox', 0, 0, { angle: -40 }, { max: 7 }],
      ['ra', 'radar', 1, 0, { cone: 40 }],
      ['gy', 'gyro', 2, 0],
      ['pr', 'prox', 3, 0, { angle: 40 }, { max: 7 }],
      ['l1', 'laser', 0, 2],
      ['l2', 'laser', 3, 2],
      ['fa', 'fan-s', 1, 6, {}, { power: 70 }],
      ['bu', 'bumper', 1, 1],
    ], [
      ['ho', 'hold', 2, 2, { time: 0.8 }],
      ['sp', 'mul', 1, 0, {}, { b: 220 }],
      ['si', 'sub', 1, 1, {}, { b: 55 }],
      ['g1', 'mul', 2, 0, {}, { b: 1.4 }],
      ['g2', 'mul', 1, 2, {}, { b: 0.9 }],
      ['su', 'sub', 3, 0],
      ['co', 'and', 3, 1],
    ], [
      'ra.angle > ra.aim', 'ra.lost > sp.a', 'sp.out > ra.spin',
      'ra.angle > l1.aim', 'ra.angle > l2.aim', 'ra.seen > l1.fire', 'ra.seen > l2.fire',
      'ra.angle > si.a', 'si.out > g1.a', 'gy.rate > g2.a', 'g1.out > su.a', 'g2.out > su.b', 'su.out > fa.angle',
      'pl.hit > fa.right', 'pr.hit > co.a', 'pl.clear > co.b', 'co.out > fa.left', 'bu.hit > ho.in', 'ho.out > fa.reverse',
    ]),
  },
  {
    level: 'Jago',
    how: 'Berat dan sabar. Berputar menghadap musuh, menembakkan misil dari jauh, dan mundur kalau didekati.',
    craft: make('bot-raksasa', 'Raksasa', '#7a4fb5', 'treads', 'L', [
      ['pl', 'prox', 0, 0, { angle: -35 }, { max: 5 }],
      ['ra', 'radar', 2, 0, { cone: 60 }],
      ['pr', 'prox', 5, 0, { angle: 35 }, { max: 5 }],
      ['mi', 'missile', 2, 2],
      ['la', 'laser', 3, 0],
      ['tl', 'tread-l-xl', 0, 4],
      ['tr', 'tread-r-xl', 5, 4],
      ['bu', 'bumper', 1, 0],
    ], [
      ['ho', 'hold', 2, 3, { time: 1.4 }],
      ['sp', 'mul', 1, 0, {}, { b: 160 }],
      ['g1', 'mul', 1, 1, {}, { b: 1.6 }],
      ['ne', 'compare', 1, 2, { op: 0 }, { b: 11 }],
      ['go', 'if', 2, 2, {}, { yes: -45, no: 45 }],
      ['le', 'add', 3, 0],
      ['ri', 'sub', 3, 1],
      ['bo', 'and', 1, 3],
      ['nh', 'not', 3, 2],
      ['co', 'and', 3, 3],
    ], [
      'ra.angle > ra.aim', 'ra.lost > sp.a', 'sp.out > ra.spin',
      'ra.angle > mi.aim', 'ra.seen > mi.fire', 'ra.angle > la.aim', 'ra.seen > la.fire',
      'ra.dist > ne.a', 'ne.out > go.cond', 'ra.angle > g1.a',
      'go.out > le.a', 'g1.out > le.b', 'go.out > ri.a', 'g1.out > ri.b',
      'le.out > tl.power', 'ri.out > tr.power', 'pl.hit > tr.reverse', 'pr.hit > co.a', 'nh.out > co.b', 'co.out > tl.reverse',
      'pl.hit > bo.a', 'pr.hit > bo.b', 'bo.out > ho.in', 'ho.out > nh.a', 'bu.hit > ho.in', 'ho.out > tr.reverse',
    ]),
  },
];

export const ALL_BOTS = [...BOTS, ...FIGHTERS];
export const isBot = (id: string) => ALL_BOTS.some((b) => b.craft.id === id);

/** Unarmed crafts to shoot at in practice: one parked, one driving in circles. */
export const DUMMIES: Craft[] = [
  make('sasaran-1', 'Sasaran diam', '#f2f5f7', 'wheels', 'M', [], [], []),
  make('sasaran-2', 'Sasaran jalan', '#e86a9e', 'wheels', 'S', [
    ['pl', 'prox', 0, 0, { angle: -45 }, { max: 6 }],
    ['pr', 'prox', 2, 0, { angle: 45 }, { max: 6 }],
    ['st', 'steer-s', 1, 1, {}, { angle: 12 }],
    ['en', 'engine-s', 1, 3, {}, { power: 18 }],
  ], [], ['pl.hit > st.right', 'pr.hit > st.left']),
];


export function emptyCraft(id: string, name: string): Craft {
  return { id, name, color: '#d7263d', chassis: { type: 'wheels', size: 'S' }, parts: [], nodes: [], wires: [] };
}
