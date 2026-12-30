/** Shared data model. Everything here is plain JSON so crafts can be saved as-is. */

export type ChassisType = 'wheels' | 'treads' | 'hover' | 'thruster';
export type ChassisSize = 'S' | 'M' | 'L';

/** Every wire carries a number. "event" ports treat any value > 0 as ON. */
export type PortKind = 'event' | 'number';

export interface PortDef {
  id: string;
  label: string;
  kind: PortKind;
  /** Inputs only: value used while no wire is attached (editable by the player). */
  default?: number;
  /** Inputs with a known span are shown as a slider. */
  span?: { min: number; max: number; step: number; unit: string };
}

export interface FieldDef {
  key: string;
  label: string;
  default: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  /** Renders as a dropdown; the value is the index. */
  options?: string[];
}

export interface BlockDef {
  id: string;
  name: string;
  desc: string;
  inputs: PortDef[];
  outputs: PortDef[];
  fields: FieldDef[];
  tick?: (c: TickCtx) => void;
}

export interface PartDef extends BlockDef {
  group: 'drive' | 'sensor' | 'weapon';
  w: number;
  h: number;
  mass: number;
  /** Chassis types this part fits on; omitted = all. */
  chassis?: ChassisType[];
  /** Parts sharing a slot count toward the same `max`. */
  slot?: string;
  max?: number;
  /** Drive strength; the meaning depends on the part (see physics.ts). */
  power?: number;
  speed?: number;
  weapon?: WeaponSpec;
}

export interface WeaponSpec {
  kind: 'laser' | 'flame' | 'missile';
  /** Per shot; per second for flame. */
  damage: number;
  /** Energy per shot; per second for flame. */
  energy: number;
  /** Seconds between shots. */
  cooldown: number;
  range: number;
  /** How far the barrel turns to either side of the nose, degrees. */
  arc: number;
  /** Barrel turn rate, degrees per second. */
  slew: number;
}

/** Another craft as seen from one mounted part. deg is measured from the nose, + = right. */
export interface Contact { deg: number; dist: number }

export interface LogicDef extends BlockDef {
  group: 'waktu' | 'math' | 'logika';
}

export interface Block {
  id: string;
  type: string;
  cfg: Record<string, number>;
  /** Player-set values for unwired inputs. */
  inp: Record<string, number>;
  /** Number fields read from a variable instead: port id or `cfg:<key>` -> variable index. */
  bind?: Record<string, number>;
  /** Position on the wiring board. */
  bx: number;
  by: number;
}

export interface Part extends Block {
  /** Grid cell of the part's front-left corner. y = 0 is the nose. */
  x: number;
  y: number;
  rot: 0 | 1;
}

export interface Wire {
  from: [block: string, port: string];
  to: [block: string, port: string];
}

export interface Craft {
  id: string;
  name: string;
  color: string;
  chassis: { type: ChassisType; size: ChassisSize };
  parts: Part[];
  nodes: Block[];
  wires: Wire[];
}

/** What sensors can observe about the world. Angles are degrees, + = right. */
export interface SensorEnv {
  /** Distance to the nearest wall from the block's mount point, or Infinity. */
  ray(blockId: string, angleDeg: number, range: number): number;
  /** Same, but for the painted finish line. It never blocks the wall ray. */
  rayFinish(blockId: string, angleDeg: number, range: number): number;
  /** How many times this block itself has passed over the finish line. */
  crossings(blockId: string): number;
  /** True once this block has passed the line that ends the mission. */
  pastFinish(blockId: string): boolean;
  /** Signed offset (m) to the painted centre line, + = line is to the right. */
  lineOffset(blockId: string): number;
  speed: number;
  /** True while the craft is skidding sideways. */
  sliding: boolean;
  headingDeg: number;
  yawRateDeg: number;
  /** Angle from the craft's nose to the track direction, -180..180, + = turn right. */
  bearingDeg: number;
  /** Seconds since the last wall contact. */
  sinceBump: number;
  /** Seconds since this roller last touched a wall. */
  sinceRoll(id: string): number;
  /** Opponents in line of sight of this block. Always empty outside combat. */
  rivals(blockId: string): Contact[];
  /** Distance to the nearest opponent along a ray, ignoring walls. */
  rayRival(blockId: string, angleDeg: number, range: number): number;
  /** True when this weapon could fire right now. */
  ready(blockId: string): boolean;
  /** Seconds since the last damage taken. */
  sinceHit: number;
  /** 0..100 */
  hpPct: number;
  energyPct: number;
}

export interface TickCtx {
  id: string;
  /** Input value (sum of wires, or the unwired default). */
  i(port: string): number;
  /** True on the tick an input goes from off to on. */
  rising(port: string): boolean;
  o(port: string, value: number): void;
  /** True when a wire or a variable feeds this input. */
  wired(port: string): boolean;
  /** Named variables shared by every variable box on the board. */
  vars: Record<number, number>;
  readVar(k: number): number;
  f(key: string): number;
  /** Persistent per-block state. */
  s: Record<string, any>;
  t: number;
  dt: number;
  env: SensorEnv;
  rng: () => number;
}
