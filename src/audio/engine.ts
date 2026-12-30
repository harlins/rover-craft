import { PARTS } from '../sim/catalog';
import type { ChassisSize, ChassisType, Craft } from '../sim/types';
import { filter, gain, noise, type Ctx } from './synth';

/** What makes one rover sound different from the next. */
export interface EngineSpec { type: ChassisType; size: ChassisSize; /** 0..1 */ power: number; units: number; /** Pitch factor from the craft's id. */ tune: number }
export interface EngineState { /** 0..1 */ throttle: number; /** m/s */ speed: number; /** Skid strength 0..1 */ slide: number; /** Flamethrower 0..1 */ flame: number }

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Power of the strongest sensible build per chassis, in the units of the catalog. */
const FULL_POWER: Record<ChassisType, number> = { wheels: 110000, treads: 96000, hover: 4600, thruster: 6000 };
const SIZE_PITCH: Record<ChassisSize, number> = { S: 1.32, M: 1, L: 0.76 };
const GEARS = [0, 6, 12, 19, 27, 40];

export function engineSpec(craft: Craft): EngineSpec {
  const drives = craft.parts.filter((p) => PARTS[p.type].power);
  const { type, size } = craft.chassis;
  let hash = 7;
  for (const ch of craft.id) hash = (hash * 31 + ch.charCodeAt(0)) % 9973;
  return {
    type, size, units: Math.max(1, drives.length),
    power: clamp(drives.reduce((a, p) => a + PARTS[p.type].power!, 0) / FULL_POWER[type]),
    tune: 0.93 + (hash / 9973) * 0.14,
  };
}

/** Engine revs 0..1. Wheels climb through gears, so the pitch drops at every shift. */
export function revs(type: ChassisType, throttle: number, speed: number): number {
  const v = Math.abs(speed);
  if (type !== 'wheels') return clamp(type === 'treads' ? v / 20 * 0.75 + throttle * 0.25 : throttle * 0.75 + v / 30 * 0.25);
  const g = Math.max(0, GEARS.findIndex((top) => v < top) - 1);
  const k = clamp((v - GEARS[g]) / (GEARS[g + 1] - GEARS[g]));
  return clamp((g ? 0.38 : 0.05) + (g ? 0.45 : 0.75) * k + throttle * 0.17);
}

interface Timbre {
  a: OscillatorType; b: OscillatorType; ratio: number; pitch: [number, number]; cut: [number, number]; body: [number, number];
  air: BiquadFilterType; airFreq: [number, number]; airQ: number; airLevel: [number, number];
  /** Tremolo: engine beat, track links, or fan blades. */
  beat: (hz: number, revs: number, speed: number) => number; depth: number; airDepth: number;
}

/** idle → full revs */
const TIMBRES: Record<ChassisType, Timbre> = {
  // Petrol buggy: raspy, with an uneven beat below it.
  wheels: { a: 'sawtooth', b: 'square', ratio: 0.5, pitch: [66, 215], cut: [900, 3400], body: [0.2, 0.3], air: 'bandpass', airFreq: [500, 1500], airQ: 0.8, airLevel: [0.02, 0.09], beat: (hz) => hz / 4, depth: 0.3, airDepth: 0 },
  // Slow diesel with metal links clattering as fast as the tracks run.
  treads: { a: 'square', b: 'sawtooth', ratio: 1.5, pitch: [47, 98], cut: [650, 1500], body: [0.22, 0.32], air: 'bandpass', airFreq: [1500, 2100], airQ: 2.2, airLevel: [0, 0.38], beat: (_hz, _r, v) => 5 + Math.abs(v) * 1.5, depth: 0.22, airDepth: 0.9 },
  // Big fan: mostly air, chopped by the blades.
  hover: { a: 'triangle', b: 'triangle', ratio: 2.01, pitch: [132, 330], cut: [900, 2600], body: [0.14, 0.22], air: 'bandpass', airFreq: [420, 1150], airQ: 0.7, airLevel: [0.16, 0.5], beat: (_hz, r) => 11 + r * 22, depth: 0.35, airDepth: 0.45 },
  // Jet: roar underneath a turbine whine.
  thruster: { a: 'sine', b: 'sawtooth', ratio: 0.125, pitch: [430, 1240], cut: [900, 3200], body: [0.05, 0.12], air: 'lowpass', airFreq: [700, 2900], airQ: 0.6, airLevel: [0.26, 0.6], beat: () => 27, depth: 0.1, airDepth: 0.16 },
};
const SKID: Record<ChassisType, [freq: number, q: number, level: number]> = { wheels: [1050, 9, 1.5], treads: [520, 2.5, 0.8], hover: [900, 0.8, 0.3], thruster: [1400, 0.9, 0.28] };

/** The running sounds of one rover: engine, skidding and flamethrower. */
export class EngineVoice {
  private out: GainNode;
  private pan: StereoPannerNode;
  private oscs: OscillatorNode[];
  private lfo: OscillatorNode;
  private hum: AudioBufferSourceNode;
  private p: Record<'cut' | 'body' | 'depth' | 'airFreq' | 'air' | 'airDepth' | 'skid' | 'skidFreq' | 'flame' | 'flameLow', AudioParam>;

  constructor(private ctx: Ctx, bus: AudioNode, public spec: EngineSpec, at = ctx.currentTime) {
    const t = TIMBRES[spec.type];
    this.pan = ctx.createStereoPanner();
    this.pan.connect(bus);
    this.out = gain(ctx, this.pan, 0);
    this.lfo = ctx.createOscillator();
    this.lfo.start(at);
    this.hum = noise(ctx, at);

    const body = gain(ctx, this.out, 0);
    const depth = gain(ctx, body.gain, 0);
    this.lfo.connect(depth);
    const cut = filter(ctx, body, 'lowpass', t.cut[0], 1.2);
    // Several motors drift slightly apart, which is what makes a pair sound like a pair.
    const voices: [OscillatorType, number, number][] = [[t.a, 0, 0.6], [t.b, 6, 0.5]];
    if (spec.units > 1) voices.push([t.a, 17, 0.45]);
    this.oscs = voices.map(([type, detune, level]) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.detune.value = detune;
      o.connect(gain(ctx, cut, level));
      o.start(at);
      return o;
    });

    const air = gain(ctx, this.out, 0);
    const airDepth = gain(ctx, air.gain, 0);
    this.lfo.connect(airDepth);
    const airFilter = filter(ctx, air, t.air, t.airFreq[0], t.airQ);
    const [sf, sq] = SKID[spec.type];
    const skid = gain(ctx, this.out, 0);
    const skidFilter = filter(ctx, skid, 'bandpass', sf, sq);
    const flame = gain(ctx, this.out, 0);
    const flameFilter = filter(ctx, flame, 'bandpass', 620, 0.5);
    const flameLow = gain(ctx, this.out, 0);
    const lowFilter = filter(ctx, flameLow, 'lowpass', 170, 0.8);
    for (const f of [airFilter, skidFilter, flameFilter, lowFilter]) this.hum.connect(f);
    this.p = { cut: cut.frequency, body: body.gain, depth: depth.gain, airFreq: airFilter.frequency, air: air.gain, airDepth: airDepth.gain, skid: skid.gain, skidFreq: skidFilter.frequency, flame: flame.gain, flameLow: flameLow.gain };
  }

  set(s: EngineState, level: number, pan = 0, at = this.ctx.currentTime) {
    const { spec } = this;
    const t = TIMBRES[spec.type];
    const r = revs(spec.type, clamp(s.throttle), s.speed);
    const pitch = SIZE_PITCH[spec.size] * spec.tune * (1.08 - 0.2 * spec.power);
    const hz = mix(...t.pitch, r) * pitch;
    const to = (p: AudioParam, v: number, slow = 0.05) => p.setTargetAtTime(v, at, slow);
    this.oscs.forEach((o, i) => to(o.frequency, i === 1 ? hz * t.ratio : hz));
    to(this.lfo.frequency, t.beat(hz, r, s.speed));
    const load = 0.75 + 0.25 * clamp(s.throttle);
    const body = mix(...t.body, r) * load * (0.85 + 0.3 * spec.power);
    const air = mix(...t.airLevel, r) * load * (0.85 + 0.3 * spec.power);
    to(this.p.cut, mix(...t.cut, r) * Math.sqrt(pitch));
    to(this.p.body, body);
    to(this.p.depth, body * t.depth);
    to(this.p.airFreq, mix(...t.airFreq, r) * Math.sqrt(pitch));
    to(this.p.air, air);
    to(this.p.airDepth, air * t.airDepth);
    const [sf, , sl] = SKID[spec.type];
    to(this.p.skid, clamp(s.slide) * sl, 0.035);
    to(this.p.skidFreq, sf * (0.88 + 0.3 * clamp(s.slide)));
    to(this.p.flame, clamp(s.flame) * 0.75, 0.03);
    to(this.p.flameLow, clamp(s.flame) * 1.1, 0.03);
    to(this.out.gain, level, 0.06);
    to(this.pan.pan, clamp(pan, -1, 1));
  }

  stop(at = this.ctx.currentTime) {
    this.out.gain.setTargetAtTime(0, at, 0.05);
    for (const n of [...this.oscs, this.lfo, this.hum]) n.stop(at + 0.4);
    this.hum.onended = () => this.pan.disconnect();
  }
}
