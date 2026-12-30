import { hiss, tone, type Ctx } from './synth';

type Sound = (ctx: Ctx, out: AudioNode, at: number) => void;
const some = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

/** One-shot effects. Continuous sounds (engine, skid, flames) live in engine.ts. */
export const SFX = {
  /** Short and bright: a falling zap. */
  laser: (c, o, t) => {
    const k = some(0.94, 1.06);
    tone(c, o, t, { type: 'sawtooth', from: 2100 * k, to: 190, dur: 0.24, level: 0.6 });
    tone(c, o, t, { type: 'square', from: 3200 * k, to: 420, dur: 0.13, level: 0.26 });
    hiss(c, o, t, { type: 'highpass', from: 5200, dur: 0.05, level: 0.4 });
  },
  /** Sparks where the beam lands. */
  zap: (c, o, t) => {
    hiss(c, o, t, { type: 'bandpass', from: 3600, to: 1500, q: 2, dur: 0.14, level: 1.3 });
    tone(c, o, t, { type: 'triangle', from: some(700, 900), to: 260, dur: 0.12, level: 0.4 });
  },
  /** A thump out of the tube, then the motor pulling away. */
  missile: (c, o, t) => {
    tone(c, o, t, { from: 170, to: 48, dur: 0.22, level: 0.7 });
    hiss(c, o, t, { type: 'bandpass', from: 380, to: 2600, q: 0.9, dur: 0.95, level: 1.7, attack: 0.07 });
    hiss(c, o, t + 0.05, { type: 'lowpass', from: 900, to: 240, dur: 1.1, level: 0.4, attack: 0.1 });
  },
  /** Missile impact. */
  boom: (c, o, t) => {
    hiss(c, o, t, { type: 'highpass', from: 1800, dur: 0.09, level: 0.9 });
    hiss(c, o, t, { type: 'lowpass', from: 5200, to: 110, dur: 1.2, level: 1.5 });
    tone(c, o, t, { from: 130, to: 32, dur: 0.75, level: 0.9 });
    tone(c, o, t, { type: 'triangle', from: 210, to: 60, dur: 0.3, level: 0.35 });
  },
  /** A rover blowing up: a longer double blast, then plastic bricks raining down. */
  wreck: (c, o, t) => {
    SFX.boom(c, o, t);
    hiss(c, o, t + 0.13, { type: 'lowpass', from: 3200, to: 80, dur: 2, level: 1.3 });
    tone(c, o, t + 0.13, { from: 95, to: 26, dur: 1.2, level: 0.75 });
    for (let i = 0; i < 20; i++) {
      const at = t + 0.3 + (i / 20) ** 1.3 * 1.3 + some(0, 0.05);
      const f = some(1100, 3300);
      tone(c, o, at, { type: 'triangle', from: f, to: f * 0.8, dur: 0.045, level: some(0.15, 0.35), attack: 0.001 });
      hiss(c, o, at, { type: 'bandpass', from: f * 1.6, q: 4, dur: 0.03, level: 0.22, attack: 0.001 });
    }
  },
  /** Hull against wall or another rover. */
  bump: (c, o, t) => {
    tone(c, o, t, { from: some(150, 185), to: 58, dur: 0.16, level: 0.75 });
    hiss(c, o, t, { type: 'bandpass', from: 1300, to: 500, q: 0.9, dur: 0.12, level: 1.5 });
  },
  count: (c, o, t) => tone(c, o, t, { type: 'square', from: 440, dur: 0.2, level: 0.3 }),
  go: (c, o, t) => {
    tone(c, o, t, { type: 'square', from: 880, dur: 0.55, level: 0.26 });
    tone(c, o, t, { type: 'square', from: 1318.5, dur: 0.55, level: 0.12 });
  },
  lap: (c, o, t) => [1046.5, 1568].forEach((f, i) => tone(c, o, t + i * 0.09, { type: 'triangle', from: f, dur: 0.4, level: 0.4 })),
  finish: (c, o, t) => [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    const at = t + i * 0.12;
    const dur = i === 3 ? 1.1 : 0.3;
    tone(c, o, at, { type: 'square', from: f, dur, level: 0.2 });
    tone(c, o, at, { type: 'triangle', from: f / 2, dur, level: 0.32 });
  }),
  fail: (c, o, t) => [392, 311.13, 233.08].forEach((f, i) => tone(c, o, t + i * 0.19, { type: 'sawtooth', from: f, to: f * 0.94, dur: i === 2 ? 0.8 : 0.28, level: 0.28 })),
} satisfies Record<string, Sound>;

export type SfxName = keyof typeof SFX;
