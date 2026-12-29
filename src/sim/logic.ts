import { blockDef } from './catalog';
import type { Block, Craft, SensorEnv, TickCtx, Wire } from './types';

interface Compiled {
  block: Block;
  wires: Record<string, Wire[]>;
  prev: Record<string, number>;
  ctx: TickCtx;
}

/**
 * Runs the wiring graph once per physics tick. Blocks are evaluated in
 * dependency order, so a signal crosses the whole board within one tick.
 * Feedback loops are legal: a looped input reads last tick's value.
 */
export class LogicRuntime {
  out: Record<string, Record<string, number>> = {};
  state: Record<string, Record<string, any>> = {};
  vars: Record<number, number> = {};
  /** Starting values, taken from the first variable box with that name. */
  private varInit: Record<number, number> = {};
  /** Time each output was last > 0; lets the UI show one-tick pulses. */
  lastOn: Record<string, number> = {};
  private blocks: Compiled[] = [];
  private byId = new Map<string, Compiled>();
  private env!: SensorEnv;
  private t = 0;
  private dt = 0;

  constructor(craft: Craft, private rng: () => number) {
    this.load(craft);
  }

  /** Swap in an edited graph while keeping the state of surviving blocks. */
  load(craft: Craft) {
    const old = this.byId;
    const all: Block[] = [...craft.parts, ...craft.nodes];
    this.byId = new Map();
    this.varInit = {};
    for (const b of craft.nodes) {
      if (b.type === 'var') this.varInit[b.cfg.name ?? 0] ??= b.cfg.init ?? 0;
    }
    const compiled = all.map((block) => {
      const def = blockDef(block.type);
      const wires: Record<string, Wire[]> = {};
      for (const p of def.inputs) wires[p.id] = [];
      this.state[block.id] ??= {};
      this.out[block.id] ??= {};
      const c: Compiled = { block, wires, prev: old.get(block.id)?.prev ?? {}, ctx: null! };
      c.ctx = this.makeCtx(c);
      this.byId.set(block.id, c);
      return c;
    });
    for (const w of craft.wires) this.byId.get(w.to[0])?.wires[w.to[1]]?.push(w);
    this.blocks = this.sort(compiled);
  }

  private sort(blocks: Compiled[]): Compiled[] {
    const done = new Set<string>();
    const visiting = new Set<string>();
    const order: Compiled[] = [];
    const visit = (c: Compiled) => {
      if (done.has(c.block.id) || visiting.has(c.block.id)) return;
      visiting.add(c.block.id);
      for (const list of Object.values(c.wires)) {
        for (const w of list) {
          const src = this.byId.get(w.from[0]);
          if (src) visit(src);
        }
      }
      visiting.delete(c.block.id);
      done.add(c.block.id);
      order.push(c);
    };
    blocks.forEach(visit);
    return order;
  }

  private makeCtx(c: Compiled): TickCtx {
    const self = this;
    const def = blockDef(c.block.type);
    const id = c.block.id;
    return {
      id,
      i: (port) => self.input(id, port),
      rising: (port) => self.input(id, port) > 0 && !((c.prev[port] ?? 0) > 0),
      o: (port, value) => {
        self.out[id][port] = Number.isFinite(value) ? value : 0;
      },
      wired: (port) => c.wires[port].length > 0 || c.block.bind?.[port] !== undefined,
      vars: self.vars,
      readVar: (k) => self.readVar(k),
      f: (key) => {
        const spec = def.fields.find((x) => x.key === key)!;
        const k = c.block.bind?.[`cfg:${key}`];
        // Bound config can hold anything, so keep it inside the field's legal range.
        if (k !== undefined) return Math.max(spec.min, Math.min(spec.max, self.readVar(k)));
        return c.block.cfg[key] ?? spec.default;
      },
      s: self.state[id],
      get t() { return self.t; },
      get dt() { return self.dt; },
      get env() { return self.env; },
      rng: self.rng,
    };
  }

  /** Several wires into one input add up (for events that means "any of them"). */
  input(id: string, port: string): number {
    const c = this.byId.get(id);
    if (!c) return 0;
    const wires = c.wires[port];
    if (!wires?.length) {
      const k = c.block.bind?.[port];
      if (k !== undefined) return this.readVar(k);
      return c.block.inp[port] ?? blockDef(c.block.type).inputs.find((p) => p.id === port)?.default ?? 0;
    }
    let sum = 0;
    for (const w of wires) sum += this.out[w.from[0]]?.[w.from[1]] ?? 0;
    return sum;
  }

  readVar(k: number): number {
    return this.vars[k] ?? this.varInit[k] ?? 0;
  }

  field(id: string, key: string): number {
    return this.byId.get(id)!.ctx.f(key);
  }

  tick(t: number, dt: number, env: SensorEnv) {
    this.t = t;
    this.dt = dt;
    this.env = env;
    for (const c of this.blocks) {
      const def = blockDef(c.block.type);
      if (!def.tick) continue;
      def.tick(c.ctx);
      for (const p of def.inputs) c.prev[p.id] = this.input(c.block.id, p.id);
      for (const p of def.outputs) if (this.out[c.block.id][p.id] > 0) this.lastOn[`${c.block.id}.${p.id}`] = t;
    }
  }
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
