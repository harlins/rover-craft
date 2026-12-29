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
  group: 'drive' | 'sensor';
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
}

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
}

export interface TickCtx {
  id: string;
  /** Input value (sum of wires, or the unwired default). */
  i(port: string): number;
  /** True on the tick an input goes from off to on. */
  rising(port: string): boolean;
  o(port: string, value: number): void;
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
