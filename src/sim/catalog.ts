import type { ChassisSize, ChassisType, FieldDef, LogicDef, PartDef, PortDef } from './types';

export const CELL = 0.5; // metres per stud
export const PROX_MAX = 20;

const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;

/** `load` is the heaviest total of parts (kg) the chassis can carry. */
export const CHASSIS_SIZES: Record<ChassisSize, { name: string; w: number; h: number; mass: number; drag: number; load: number; hp: number }> = {
  S: { name: 'Kecil', w: 3, h: 5, mass: 260, drag: 0.88, load: 250, hp: 240 },
  M: { name: 'Sedang', w: 4, h: 7, mass: 460, drag: 1, load: 480, hp: 320 },
  L: { name: 'Besar', w: 6, h: 9, mass: 820, drag: 1.22, load: 1000, hp: 380 },
};

export const CHASSIS_TYPES: Record<
  ChassisType,
  { name: string; desc: string; needs: string; massMul: number; grip: number; drag: number }
> = {
  wheels: {
    name: 'Wheels',
    desc: 'Cengkeraman paling kuat. Tidak bisa belok saat berhenti.',
    needs: '1 steering wheel dan minimal 1 engine',
    massMul: 1,
    grip: 1.15,
    drag: 7,
  },
  treads: {
    name: 'Treads',
    desc: 'Dua rantai dikendalikan sendiri-sendiri. Bisa berputar di tempat, tapi lebih lambat.',
    needs: 'tread controller kiri dan kanan',
    massMul: 1.35,
    grip: 1,
    drag: 8,
  },
  hover: {
    name: 'Hover',
    desc: 'Melayang dan licin. Disetir lewat arah kipas.',
    needs: '1 hover controller',
    massMul: 0.8,
    grip: 0.5,
    drag: 7,
  },
  thruster: {
    name: 'Thruster',
    desc: 'Dorongan roket. Belok dengan beda tenaga kiri-kanan atau arah nozzle.',
    needs: '1 atau 2 thruster',
    massMul: 0.9,
    grip: 0.62,
    drag: 7,
  },
};

/** How far the body reaches past the stud deck, in metres. Drawn and collided with alike. */
export const HULL: Record<ChassisType, { nose: number; tail: number; side: number }> = {
  wheels: { nose: 0.65, tail: 0.35, side: 0.5 },
  treads: { nose: 0.5, tail: 0.35, side: 0.52 },
  hover: { nose: 0.75, tail: 0.4, side: 0.42 },
  thruster: { nose: 0.85, tail: 0.35, side: 0.4 },
};

const ev = (id: string, label: string): PortDef => ({ id, label, kind: 'event', default: 0 });
const num = (id: string, label: string, def = 0): PortDef => ({ id, label, kind: 'number', default: def });
const field = (
  key: string,
  label: string,
  def: number,
  min: number,
  max: number,
  step: number,
  unit?: string,
): FieldDef => ({ key, label, default: def, min, max, step, unit });

const POWER_IN = [num('power', 'Power %', 100), ev('full', 'Gas penuh'), ev('reverse', 'Mundur'), ev('stop', 'Rem')];
const STEER_IN = [ev('left', 'Ke kiri'), ev('right', 'Ke kanan'), ev('center', 'Lurus'), num('angle', 'Arah ±100')];
const AMOUNT = field('amount', 'Kuat belok', 100, 10, 100, 5, '%');

const drive = (d: Omit<PartDef, 'group' | 'outputs' | 'fields'> & { fields?: FieldDef[] }): PartDef => ({
  group: 'drive',
  outputs: [],
  fields: [],
  ...d,
});

const weapon = (d: Omit<PartDef, 'group' | 'inputs' | 'outputs' | 'fields' | 'tick'>): PartDef => ({
  group: 'weapon',
  inputs: [ev('fire', 'Tembak'), num('aim', 'Arah °')],
  outputs: [ev('ready', 'Siap')],
  fields: [],
  tick: (c) => c.o('ready', c.env.ready(c.id) ? 1 : 0),
  ...d,
});

const PART_LIST: PartDef[] = [
  drive({
    id: 'steer-s', name: 'Steering wheel S', desc: 'Setir ringan, putarannya sedang.',
    w: 1, h: 1, mass: 15, chassis: ['wheels'], slot: 'steer', max: 1, speed: 3.2, inputs: STEER_IN, fields: [AMOUNT],
  }),
  drive({
    id: 'steer-m', name: 'Steering wheel M', desc: 'Power steering, respons dua kali lebih cepat.',
    w: 2, h: 1, mass: 35, chassis: ['wheels'], slot: 'steer', max: 1, speed: 6.5, inputs: STEER_IN, fields: [AMOUNT],
  }),
  drive({
    id: 'engine-s', name: 'Engine S', desc: '25 kW. Boleh dipasang lebih dari satu.',
    w: 1, h: 1, mass: 55, chassis: ['wheels'], power: 25000, inputs: POWER_IN,
  }),
  drive({
    id: 'engine-m', name: 'Engine M', desc: '55 kW.',
    w: 1, h: 2, mass: 105, chassis: ['wheels'], power: 55000, inputs: POWER_IN,
  }),
  drive({
    id: 'engine-l', name: 'Engine L', desc: '110 kW. Kencang, berat, makan tempat.',
    w: 2, h: 2, mass: 200, chassis: ['wheels'], power: 110000, inputs: POWER_IN,
  }),
  drive({
    id: 'tread-l', name: 'Tread kiri', desc: 'Menggerakkan rantai kiri.',
    w: 1, h: 2, mass: 70, chassis: ['treads'], slot: 'tread-l', max: 1, power: 26000, speed: 15, inputs: POWER_IN,
  }),
  drive({
    id: 'tread-r', name: 'Tread kanan', desc: 'Menggerakkan rantai kanan.',
    w: 1, h: 2, mass: 70, chassis: ['treads'], slot: 'tread-r', max: 1, power: 26000, speed: 15, inputs: POWER_IN,
  }),
  drive({
    id: 'tread-l-xl', name: 'Tread kiri L', desc: 'Rantai kiri bertenaga besar.',
    w: 1, h: 3, mass: 120, chassis: ['treads'], slot: 'tread-l', max: 1, power: 48000, speed: 20, inputs: POWER_IN,
  }),
  drive({
    id: 'tread-r-xl', name: 'Tread kanan L', desc: 'Rantai kanan bertenaga besar.',
    w: 1, h: 3, mass: 120, chassis: ['treads'], slot: 'tread-r', max: 1, power: 48000, speed: 20, inputs: POWER_IN,
  }),
  drive({
    id: 'fan-s', name: 'Hover controller S', desc: 'Kipas yang arahnya bisa diputar.',
    w: 2, h: 1, mass: 45, chassis: ['hover'], slot: 'fan', max: 1, power: 2500, speed: 4,
    inputs: [...POWER_IN, ...STEER_IN], fields: [AMOUNT],
  }),
  drive({
    id: 'fan-l', name: 'Hover controller L', desc: 'Kipas besar, dorongan hampir dua kali lipat.',
    w: 2, h: 2, mass: 95, chassis: ['hover'], slot: 'fan', max: 1, power: 4600, speed: 4,
    inputs: [...POWER_IN, ...STEER_IN], fields: [AMOUNT],
  }),
  drive({
    id: 'thr-s', name: 'Thruster S', desc: 'Pasang sepasang di kiri dan kanan supaya bisa belok.',
    w: 1, h: 1, mass: 35, chassis: ['thruster'], slot: 'thruster', max: 2, power: 1700, speed: 5,
    inputs: [...POWER_IN, num('angle', 'Nozzle ±100')],
  }),
  drive({
    id: 'thr-l', name: 'Thruster L', desc: 'Dorongan besar, 1x2 stud.',
    w: 1, h: 2, mass: 75, chassis: ['thruster'], slot: 'thruster', max: 2, power: 3000, speed: 5,
    inputs: [...POWER_IN, num('angle', 'Nozzle ±100')],
  }),

  {
    id: 'prox', group: 'sensor', name: 'Proximity sensor', w: 1, h: 1, mass: 5,
    desc: 'Laser lurus yang membedakan dinding, garis finish, dan rover lain. Event menyala selama benda itu ada di dalam range.',
    // The id predates the name; saved crafts and wires still refer to it.
    inputs: [{ ...num('max', 'Range', 8), span: { min: 1, max: PROX_MAX, step: 0.5, unit: 'm' } }],
    outputs: [ev('hit', 'Dinding'), ev('clear', 'Kosong'), num('dist', 'Jarak dinding'), ev('finish', 'Finish'), num('fdist', 'Jarak finish'), ev('rover', 'Rover')],
    fields: [field('angle', 'Angle', 0, -180, 180, 5, '°')],
    tick: (c) => {
      // An input, so the range can be wired to change on the fly.
      const range = Math.max(0, Math.min(PROX_MAX, c.i('max')));
      const d = c.env.ray(c.id, c.f('angle'), range);
      c.o('hit', d <= range ? 1 : 0);
      c.o('clear', d <= range ? 0 : 1);
      c.o('dist', Math.min(d, range)); // nothing seen reads as the full range
      const f = c.env.rayFinish(c.id, c.f('angle'), range);
      c.o('finish', f <= range ? 1 : 0);
      c.o('fdist', Math.min(f, range));
      // Walls hide whatever is behind them.
      c.o('rover', c.env.rayRival(c.id, c.f('angle'), Math.min(d, range)) <= range ? 1 : 0);
    },
  },
  {
    id: 'sonar', group: 'sensor', name: 'Sonar', w: 2, h: 1, mass: 14,
    desc: 'Jangkauan jauh dan melebar, tapi hanya bekerja saat di-ping. Gema butuh waktu untuk kembali.',
    inputs: [ev('ping', 'Ping')],
    outputs: [
      ev('echo', 'Gema dinding'), num('dist', 'Jarak dinding'),
      ev('finish', 'Gema finish'), num('fdist', 'Jarak finish'),
      ev('miss', 'Kosong'),
    ],
    fields: [
      field('angle', 'Angle', 0, -180, 180, 5, '°'),
      field('cone', 'Lebar', 20, 5, 60, 5, '°'),
      field('range', 'Jangkauan', 40, 10, 60, 5, 'm'),
    ],
    tick: (c) => {
      const range = c.f('range');
      c.s.dist ??= range;
      c.s.fdist ??= range;
      for (const p of ['echo', 'finish', 'miss']) c.o(p, 0);
      // One ping in flight at a time; pings sent while waiting are ignored.
      if (c.rising('ping') && !c.s.echoes?.length) {
        let wall = Infinity;
        let finish = Infinity;
        for (let k = -3; k <= 3; k++) {
          const a = c.f('angle') + (k / 3) * (c.f('cone') / 2);
          wall = Math.min(wall, c.env.ray(c.id, a, range));
          finish = Math.min(finish, c.env.rayFinish(c.id, a, range));
        }
        // Each reflector answers separately, so the nearer one is heard first.
        const at = (d: number) => c.t + (2 * Math.min(d, range)) / SOUND_SPEED;
        c.s.echoes = [
          { port: wall <= range ? 'echo' : 'miss', key: 'dist', d: Math.min(wall, range), at: at(wall) },
          { port: finish <= range ? 'finish' : '', key: 'fdist', d: Math.min(finish, range), at: at(finish) },
        ];
        c.s.pingAt = c.t;
      }
      for (const e of c.s.echoes ?? []) {
        if (c.t < e.at) continue;
        c.s[e.key] = e.d;
        if (e.port) c.o(e.port, 1);
      }
      c.s.echoes = (c.s.echoes ?? []).filter((e: { at: number }) => c.t < e.at);
      c.o('dist', c.s.dist);
      c.o('fdist', c.s.fdist);
    },
  },
  {
    id: 'line', group: 'sensor', name: 'Line tracker', w: 1, h: 1, mass: 6,
    desc: 'Kamera ke bawah yang membaca garis kuning di tengah lintasan. Geser positif = garis ada di kanan.',
    inputs: [],
    outputs: [num('offset', 'Geser ±100'), ev('seen', 'Terlihat')],
    fields: [field('view', 'Lebar pandang', 3, 1, 4, 0.5, 'm')],
    tick: (c) => {
      const view = c.f('view');
      const off = c.env.lineOffset(c.id);
      const seen = Math.abs(off) <= view;
      // Keeps the last reading when the line is lost, so the craft knows which way to look.
      if (seen) c.s.off = (off / view) * 100;
      else if (c.s.off !== undefined) c.s.off = Math.sign(c.s.off) * 100;
      c.o('offset', c.s.off ?? 0);
      c.o('seen', seen ? 1 : 0);
    },
  },
  {
    id: 'finish', group: 'sensor', name: 'Finish sensor', w: 1, h: 1, mass: 5,
    desc: 'Kamera ke bawah yang mengenali garis finish tepat saat dilewati. Letaknya di craft menentukan kapan terbaca.',
    inputs: [],
    outputs: [ev('cross', 'Lewat garis'), ev('past', 'Sudah finish')],
    fields: [],
    tick: (c) => {
      const n = c.env.crossings(c.id);
      c.o('cross', n > (c.s.n ?? 0) ? 1 : 0); // one tick per crossing
      c.s.n = Math.max(n, c.s.n ?? 0);
      if (c.env.pastFinish(c.id)) c.s.past = 1;
      c.o('past', c.s.past ?? 0); // stays on
    },
  },
  {
    id: 'bearing', group: 'sensor', name: 'Bearing sensor', w: 1, h: 1, mass: 5,
    desc: 'Kompas arah lintasan. Tahu apakah craft searah atau terbalik, misalnya setelah ngesot. Sudut positif = lintasan ada di kanan.',
    inputs: [],
    outputs: [ev('ok', 'Searah'), ev('wrong', 'Terbalik'), num('angle', 'Koreksi °')],
    fields: [field('limit', 'Batas terbalik', 90, 30, 170, 5, '°')],
    tick: (c) => {
      const wrong = Math.abs(c.env.bearingDeg) > c.f('limit');
      c.o('ok', wrong ? 0 : 1);
      c.o('wrong', wrong ? 1 : 0);
      c.o('angle', Math.round(c.env.bearingDeg / 15) * 15); // coarse on purpose: a general direction, not a racing line
    },
  },
  {
    id: 'bumper', group: 'sensor', name: 'Bumper', w: 1, h: 1, mass: 8,
    desc: 'Menyala saat craft menabrak dinding. Cocok untuk manuver mundur.',
    inputs: [],
    outputs: [ev('hit', 'Nabrak')],
    fields: [],
    tick: (c) => c.o('hit', c.env.sinceBump < 0.1 ? 1 : 0),
  },
  {
    id: 'roller', group: 'sensor', name: 'Roller', w: 1, h: 1, mass: 6,
    desc: 'Roda samping yang menggelinding di dinding, jadi rover menyusurinya tanpa tersangkut. Di atas 10 m/s ia menggesek dan mengerem. Pasang di tepi kiri atau kanan; dengan sepasang di depan, wheels bisa jalan tanpa setir.',
    inputs: [],
    outputs: [ev('hit', 'Kena dinding'), ev('clear', 'Lepas')],
    fields: [],
    tick: (c) => {
      const on = c.env.sinceRoll(c.id) < 0.1;
      c.o('hit', on ? 1 : 0);
      c.o('clear', on ? 0 : 1);
    },
  },
  {
    id: 'speedo', group: 'sensor', name: 'Speedometer', w: 1, h: 1, mass: 4,
    desc: 'Kecepatan maju (negatif saat mundur), dan event saat ban kehilangan cengkeraman.',
    inputs: [],
    outputs: [num('speed', 'm/s'), ev('slide', 'Ngesot')],
    fields: [],
    tick: (c) => {
      c.o('speed', c.env.speed);
      c.o('slide', c.env.sliding ? 1 : 0);
    },
  },
  {
    id: 'gyro', group: 'sensor', name: 'Gyro', w: 1, h: 1, mass: 4,
    desc: 'Arah hadap terhadap garis start, dan laju putar. Positif = kanan.',
    inputs: [],
    outputs: [num('heading', 'Hadap °'), num('rate', 'Putar °/s')],
    fields: [],
    tick: (c) => {
      c.o('heading', c.env.headingDeg);
      c.o('rate', c.env.yawRateDeg);
    },
  },
  {
    id: 'radar', group: 'sensor', name: 'Radar', w: 1, h: 1, mass: 20,
    desc: 'Piringan yang bisa diputar untuk mencari rover musuh. Makin lebar pandangannya, makin pendek jangkauannya. Dinding menghalangi.',
    inputs: [num('aim', 'Arah °', 0), num('spin', 'Putar °/s', 0)],
    outputs: [ev('seen', 'Musuh'), ev('lost', 'Kosong'), num('angle', 'Sudut musuh °'), num('dist', 'Jarak musuh')],
    fields: [field('cone', 'Lebar', 60, 20, 120, 10, '°')],
    tick: (c) => {
      const spin = Math.max(-360, Math.min(360, c.i('spin')));
      if (spin !== 0) {
        c.s.dir = wrap((c.s.dir ?? c.i('aim')) + spin * c.dt);
        c.s.spun = true;
      } else if (c.wired('aim') || !c.s.spun) c.s.dir = wrap(c.i('aim')); // otherwise stay where the sweep stopped
      const range = radarRange(c.f('cone'));
      let best = { deg: 0, dist: Infinity };
      for (const r of c.env.rivals(c.id)) {
        if (r.dist <= range && r.dist < best.dist && Math.abs(wrap(r.deg - c.s.dir)) <= c.f('cone') / 2) best = r;
      }
      const seen = best.dist < Infinity;
      if (seen) c.s.deg = best.deg;
      c.o('seen', seen ? 1 : 0);
      c.o('lost', seen ? 0 : 1);
      c.o('angle', c.s.deg ?? 0); // keeps the last bearing, so the craft knows which way to look
      c.o('dist', seen ? best.dist : range);
    },
  },
  {
    id: 'status', group: 'sensor', name: 'Damage sensor', w: 1, h: 1, mass: 4,
    desc: 'Menyala saat rover terkena tembakan. Juga membaca sisa HP dan energi.',
    inputs: [],
    outputs: [ev('hit', 'Kena tembak'), num('hp', 'HP %'), num('energy', 'Energi %')],
    fields: [],
    tick: (c) => {
      c.o('hit', c.env.sinceHit < 0.1 ? 1 : 0);
      c.o('hp', c.env.hpPct);
      c.o('energy', c.env.energyPct);
    },
  },

  weapon({
    id: 'laser', name: 'Laser', w: 1, h: 1, mass: 40,
    desc: 'Menara 360° yang langsung kena, sampai 30 m. Sambungkan Sudut musuh dari radar ke Arah.',
    weapon: { kind: 'laser', damage: 9, energy: 9, cooldown: 0.7, range: 30, arc: 180, slew: 140 },
  }),
  weapon({
    id: 'flame', name: 'Flamethrower', w: 1, h: 2, mass: 70,
    desc: 'Damage terbesar, tapi hanya 7 m ke depan dan cepat menghabiskan energi.',
    weapon: { kind: 'flame', damage: 40, energy: 30, cooldown: 0, range: 7, arc: 25, slew: 120 },
  }),
  weapon({
    id: 'missile', name: 'Missile', w: 2, h: 2, mass: 150,
    desc: 'Misil yang mengejar musuh di depannya lalu meledak. Bisa dihindari di balik bata.',
    weapon: { kind: 'missile', damage: 36, energy: 45, cooldown: 2.5, range: 50, arc: 45, slew: 90 },
  }),
];

export const ENERGY_MAX = 100;
export const ENERGY_REGEN = 14;

/** Same transmitter power spread over a wider beam reaches less far. */
export const radarRange = (cone: number) => 60 * Math.sqrt(20 / cone);


/** Deliberately slow so echo delay is something the player has to design around. */
export const SOUND_SPEED = 120;

const AB = [num('a', 'A'), num('b', 'B')];
const OUT = [num('out', 'Hasil')];
const EOUT = [ev('out', 'Out')];

const math = (id: string, name: string, desc: string, fn: (a: number, b: number) => number, bDef = 0): LogicDef => ({
  id, group: 'math', name, desc, fields: [], outputs: OUT,
  inputs: [num('a', 'A'), num('b', 'B', bDef)],
  tick: (c) => c.o('out', fn(c.i('a'), c.i('b'))),
});

const LOGIC_LIST: LogicDef[] = [
  {
    id: 'timer', group: 'waktu', name: 'Timer', desc: 'Kirim satu tick tiap interval, mulai dari saat start.',
    inputs: [{ ...ev('on', 'Aktif'), default: 1 }],
    outputs: [ev('tick', 'Tick')],
    fields: [field('every', 'Tiap', 0.5, 0.5, 10, 0.5, 's')],
    tick: (c) => {
      c.o('tick', 0);
      if (c.i('on') <= 0) return void (c.s.next = undefined);
      c.s.next ??= c.t;
      if (c.t >= c.s.next - 1e-9) {
        c.o('tick', 1);
        c.s.next += c.f('every');
      }
    },
  },
  {
    id: 'delay', group: 'waktu', name: 'Delay', desc: 'Meneruskan event setelah jeda.',
    inputs: [ev('in', 'In')], outputs: EOUT, fields: [field('wait', 'Jeda', 0.5, 0.1, 10, 0.1, 's')],
    tick: (c) => {
      c.s.q ??= [];
      if (c.rising('in')) c.s.q.push(c.t + c.f('wait'));
      const due = c.s.q.length > 0 && c.t >= c.s.q[0] - 1e-9;
      if (due) c.s.q.shift();
      c.o('out', due ? 1 : 0);
    },
  },
  {
    id: 'hold', group: 'waktu', name: 'Tahan', desc: 'Event sesaat ditahan tetap menyala selama durasi ini.',
    inputs: [ev('in', 'In')], outputs: EOUT, fields: [field('time', 'Selama', 0.5, 0.1, 10, 0.1, 's')],
    tick: (c) => {
      if (c.i('in') > 0) c.s.until = c.t + c.f('time');
      c.o('out', c.t < (c.s.until ?? -1) ? 1 : 0);
    },
  },
  {
    id: 'const', group: 'math', name: 'Angka', desc: 'Angka tetap.',
    inputs: [], outputs: OUT, fields: [field('value', 'Nilai', 50, -1000, 1000, 1)],
    tick: (c) => c.o('out', c.f('value')),
  },
  math('add', 'Tambah', 'A + B', (a, b) => a + b),
  math('sub', 'Kurang', 'A − B', (a, b) => a - b),
  math('mul', 'Kali', 'A × B', (a, b) => a * b, 1),
  math('div', 'Bagi', 'A ÷ B. Hasilnya 0 kalau B = 0.', (a, b) => (b === 0 ? 0 : a / b), 1),
  math('min', 'Terkecil', 'Ambil yang lebih kecil dari A dan B.', Math.min),
  math('max', 'Terbesar', 'Ambil yang lebih besar dari A dan B.', Math.max),
  {
    id: 'abs', group: 'math', name: 'Absolut', desc: 'Buang tanda minus.',
    inputs: [num('a', 'A')], outputs: OUT, fields: [], tick: (c) => c.o('out', Math.abs(c.i('a'))),
  },
  {
    id: 'clamp', group: 'math', name: 'Batas', desc: 'Jaga nilai tetap di antara min dan max.',
    inputs: [num('a', 'A')], outputs: OUT,
    fields: [field('min', 'Min', 0, -1000, 1000, 1), field('max', 'Max', 100, -1000, 1000, 1)],
    tick: (c) => c.o('out', Math.max(c.f('min'), Math.min(c.f('max'), c.i('a')))),
  },
  {
    id: 'random', group: 'math', name: 'Random', desc: 'Angka acak baru tiap kali Acak menyala.',
    inputs: [ev('roll', 'Acak')], outputs: OUT,
    fields: [field('min', 'Min', -100, -1000, 1000, 1), field('max', 'Max', 100, -1000, 1000, 1)],
    tick: (c) => {
      if (c.rising('roll') || c.s.v === undefined) {
        const lo = Math.min(c.f('min'), c.f('max'));
        const hi = Math.max(c.f('min'), c.f('max'));
        c.s.v = lo + c.rng() * (hi - lo);
      }
      c.o('out', c.s.v);
    },
  },
  {
    id: 'compare', group: 'logika', name: 'Banding', desc: 'Menyala kalau perbandingannya benar.',
    inputs: AB, outputs: EOUT,
    fields: [{ ...field('op', 'A … B', 0, 0, 3, 1), options: ['lebih kecil <', 'lebih besar >', 'sama =', 'beda ≠'] }],
    tick: (c) => {
      const a = c.i('a');
      const b = c.i('b');
      const eq = Math.abs(a - b) < 0.01;
      c.o('out', [a < b, a > b, eq, !eq][c.f('op')] ? 1 : 0);
    },
  },
  {
    id: 'and', group: 'logika', name: 'Dan', desc: 'Menyala kalau A dan B dua-duanya menyala.',
    inputs: [ev('a', 'A'), ev('b', 'B')], outputs: EOUT, fields: [],
    tick: (c) => c.o('out', c.i('a') > 0 && c.i('b') > 0 ? 1 : 0),
  },
  {
    id: 'or', group: 'logika', name: 'Atau', desc: 'Menyala kalau salah satu menyala.',
    inputs: [ev('a', 'A'), ev('b', 'B')], outputs: EOUT, fields: [],
    tick: (c) => c.o('out', c.i('a') > 0 || c.i('b') > 0 ? 1 : 0),
  },
  {
    id: 'not', group: 'logika', name: 'Bukan', desc: 'Kebalikan dari input.',
    inputs: [ev('a', 'A')], outputs: EOUT, fields: [], tick: (c) => c.o('out', c.i('a') > 0 ? 0 : 1),
  },
  {
    id: 'if', group: 'logika', name: 'Pilih', desc: 'Kalau Syarat menyala keluarkan Ya, kalau tidak keluarkan Tidak.',
    inputs: [ev('cond', 'Syarat'), num('yes', 'Ya', 100), num('no', 'Tidak', 0)], outputs: OUT, fields: [],
    tick: (c) => c.o('out', c.i('cond') > 0 ? c.i('yes') : c.i('no')),
  },
  {
    id: 'latch', group: 'logika', name: 'Saklar', desc: 'Set menyalakan dan tetap menyala sampai Reset.',
    inputs: [ev('set', 'Set'), ev('reset', 'Reset')], outputs: EOUT, fields: [],
    tick: (c) => {
      if (c.rising('set')) c.s.on = 1;
      if (c.rising('reset')) c.s.on = 0;
      c.o('out', c.s.on ?? 0);
    },
  },
  {
    id: 'var', group: 'logika', name: 'Variabel',
    desc: 'Nilai bernama. Semua box Variabel dengan nama sama berbagi satu nilai, jadi bisa diisi di satu tempat dan dibaca di tempat lain tanpa kabel.',
    inputs: [num('value', 'Isi nilai'), { ...ev('store', 'Simpan'), default: 1 }],
    outputs: [num('out', 'Nilai')],
    fields: [
      { ...field('name', 'Nama', 0, 0, 7, 1), options: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] },
      field('init', 'Nilai awal', 0, -1000, 1000, 1),
    ],
    tick: (c) => {
      const k = c.f('name');
      // A box without a wire on "value" only reads, unless something triggers its store input.
      if ((c.wired('value') || c.wired('store')) && c.i('store') > 0) c.vars[k] = c.i('value');
      c.o('out', c.readVar(k));
    },
  },
  {
    id: 'memory', group: 'logika', name: 'Memori', desc: 'Simpan Nilai tiap kali Simpan menyala.',
    inputs: [num('value', 'Nilai'), ev('store', 'Simpan')], outputs: OUT, fields: [],
    tick: (c) => {
      if (c.rising('store')) c.s.v = c.i('value');
      c.o('out', c.s.v ?? 0);
    },
  },
  {
    id: 'counter', group: 'logika', name: 'Counter', desc: 'Hitung berapa kali event terjadi.',
    inputs: [ev('inc', 'Hitung'), ev('reset', 'Reset')], outputs: OUT, fields: [],
    tick: (c) => {
      if (c.rising('inc')) c.s.n = (c.s.n ?? 0) + 1;
      if (c.rising('reset')) c.s.n = 0;
      c.o('out', c.s.n ?? 0);
    },
  },
];

export const PARTS: Record<string, PartDef> = Object.fromEntries(PART_LIST.map((p) => [p.id, p]));
export const LOGIC: Record<string, LogicDef> = Object.fromEntries(LOGIC_LIST.map((p) => [p.id, p]));
export const partList = PART_LIST;
export const logicList = LOGIC_LIST;
export const blockDef = (type: string) => PARTS[type] ?? LOGIC[type];
