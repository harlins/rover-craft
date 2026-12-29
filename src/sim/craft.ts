import { CELL, CHASSIS_SIZES, CHASSIS_TYPES, PARTS } from './catalog';
import type { Craft, Part, PartDef } from './types';

export const footprint = (type: string, rot: 0 | 1) => {
  const d = PARTS[type];
  return rot ? { w: d.h, h: d.w } : { w: d.w, h: d.h };
};

export function partAt(craft: Craft, x: number, y: number): Part | undefined {
  return craft.parts.find((p) => {
    const f = footprint(p.type, p.rot);
    return x >= p.x && x < p.x + f.w && y >= p.y && y < p.y + f.h;
  });
}

/** Returns the reason a part cannot go there, or null when it fits. */
export function placeError(craft: Craft, type: string, x: number, y: number, rot: 0 | 1, ignoreId?: string): string | null {
  const def = PARTS[type];
  const g = CHASSIS_SIZES[craft.chassis.size];
  const f = footprint(type, rot);
  if (def.chassis && !def.chassis.includes(craft.chassis.type)) return 'Tidak cocok dengan chassis ini';
  if (!ignoreId && slotFull(craft, def)) return `Maksimal ${def.max} di satu craft`;
  if (x < 0 || y < 0 || x + f.w > g.w || y + f.h > g.h) return 'Keluar dari chassis';
  if (type === 'roller' && x > 0 && x < g.w - 1) return 'Roller harus di tepi kiri atau kanan';
  for (const p of craft.parts) {
    if (p.id === ignoreId) continue;
    const q = footprint(p.type, p.rot);
    if (x < p.x + q.w && x + f.w > p.x && y < p.y + q.h && y + f.h > p.y) return 'Stud sudah terpakai';
  }
  if (!ignoreId && loadOf(craft) + def.mass > g.load) return `Terlalu berat, batasnya ${g.load} kg`;
  return null;
}

export const slotFull = (craft: Craft, def: PartDef) =>
  !!def.max && craft.parts.filter((p) => PARTS[p.type].slot === def.slot).length >= def.max;

/** Mount point in metres relative to the craft centre. */
export function mount(craft: Craft, p: Part): { fwd: number; right: number } {
  const g = CHASSIS_SIZES[craft.chassis.size];
  const f = footprint(p.type, p.rot);
  return { fwd: (g.h / 2 - (p.y + f.h / 2)) * CELL, right: (p.x + f.w / 2 - g.w / 2) * CELL };
}

/** Which corner of the body a roller guards: its arm reaches the nearest one. */
export function corner(craft: Craft, p: Part): { front: boolean; side: 1 | -1 } {
  const m = mount(craft, p);
  return { front: m.fwd >= 0, side: m.right < 0 ? -1 : 1 };
}

/** What still has to be installed before the craft can drive. */
export function missing(craft: Craft): string[] {
  const has = (slot: string) => craft.parts.some((p) => PARTS[p.type].slot === slot);
  switch (craft.chassis.type) {
    case 'wheels': {
      const out: string[] = [];
      const guided = [-1, 1].every((s) => craft.parts.some((p) => p.type === 'roller' && corner(craft, p).front && corner(craft, p).side === s));
      if (!has('steer') && !guided) out.push('steering wheel');
      if (!craft.parts.some((p) => p.type.startsWith('engine'))) out.push('engine');
      return out;
    }
    case 'treads':
      return [...(has('tread-l') ? [] : ['tread kiri']), ...(has('tread-r') ? [] : ['tread kanan'])];
    case 'hover':
      return has('fan') ? [] : ['hover controller'];
    case 'thruster':
      return has('thruster') ? [] : ['thruster'];
  }
}

export interface Stats { mass: number; topSpeed: number; accel: number; grip: number }

export const loadOf = (craft: Craft) => craft.parts.reduce((m, p) => m + PARTS[p.type].mass, 0);

export function massOf(craft: Craft): number {
  const base = CHASSIS_SIZES[craft.chassis.size].mass * CHASSIS_TYPES[craft.chassis.type].massMul;
  return base + loadOf(craft);
}

export const dragOf = (craft: Craft) => CHASSIS_TYPES[craft.chassis.type].drag * CHASSIS_SIZES[craft.chassis.size].drag;

/** Estimates shown in the garage; derived from the same constants the physics uses. */
export function stats(craft: Craft): Stats {
  const mass = massOf(craft);
  const c = dragOf(craft);
  const grip = CHASSIS_TYPES[craft.chassis.type].grip;
  const drives = craft.parts.map((p) => PARTS[p.type]).filter((d) => d.power);
  const power = drives.reduce((s, d) => s + d.power!, 0);
  let topSpeed = 0;
  let accel = 0;
  if (power > 0) {
    if (craft.chassis.type === 'hover' || craft.chassis.type === 'thruster') {
      topSpeed = Math.sqrt(power / c);
      accel = power / mass;
    } else {
      topSpeed = Math.cbrt(power / c);
      if (craft.chassis.type === 'treads') topSpeed = Math.min(topSpeed, drives.reduce((s, d) => s + d.speed!, 0) / 2);
      accel = Math.min(grip * 9.8 * 0.8, power / mass / 6);
    }
  }
  return { mass, topSpeed, accel, grip };
}

export const uid = () => Math.random().toString(36).slice(2, 9);

/** Drop parts that no longer fit, plus any wire left dangling. Returns how many parts were removed. */
export function prune(craft: Craft): number {
  const kept: Part[] = [];
  const all = craft.parts;
  for (const p of all) {
    if (!placeError({ ...craft, parts: kept }, p.type, p.x, p.y, p.rot)) kept.push(p);
  }
  craft.parts = kept;
  pruneWires(craft);
  return all.length - kept.length;
}

/** Brings a craft saved by an older version up to date: proximity sensors no longer have a minimum. */
export function upgrade(craft: Craft): Craft {
  const c = structuredClone(craft);
  const prox = c.parts.filter((p) => p.type === 'prox');
  for (const p of prox) {
    delete p.inp.min;
    delete p.bind?.min;
  }
  c.wires = c.wires.filter((w) => !(w.to[1] === 'min' && prox.some((p) => p.id === w.to[0])));
  return c;
}

export function pruneWires(craft: Craft) {
  const ids = new Set([...craft.parts, ...craft.nodes].map((b) => b.id));
  craft.wires = craft.wires.filter((w) => ids.has(w.from[0]) && ids.has(w.to[0]));
}
