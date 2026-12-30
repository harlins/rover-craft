/** Small Web Audio building blocks. Everything takes its context, so sounds can also be rendered offline and measured. */
export type Ctx = BaseAudioContext;

const noises = new WeakMap<Ctx, AudioBuffer>();
function noiseBuffer(ctx: Ctx): AudioBuffer {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}

/** Endless white noise, starting at a random point so two sources never line up. */
export function noise(ctx: Ctx, at: number): AudioBufferSourceNode {
  const n = ctx.createBufferSource();
  n.buffer = noiseBuffer(ctx);
  n.loop = true;
  n.start(at, Math.random() * 2);
  return n;
}

export function gain(ctx: Ctx, out: AudioNode | AudioParam, value: number): GainNode {
  const g = ctx.createGain();
  g.gain.value = value;
  g.connect(out as AudioNode); // both kinds work; the overloads just do not accept the union
  return g;
}

export function filter(ctx: Ctx, out: AudioNode, type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.connect(out);
  return f;
}

/** Percussive envelope: up in `attack`, then an exponential fall that is silent at `dur`. */
function pluck(ctx: Ctx, out: AudioNode, at: number, level: number, dur: number, attack: number): GainNode {
  const g = gain(ctx, out, 0);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  return g;
}

export interface Tone { type?: OscillatorType; from: number; to?: number; dur: number; level: number; attack?: number; detune?: number }

/** One note that may glide from one pitch to another. */
export function tone(ctx: Ctx, out: AudioNode, at: number, t: Tone) {
  const o = ctx.createOscillator();
  o.type = t.type ?? 'sine';
  o.detune.value = t.detune ?? 0;
  o.frequency.setValueAtTime(t.from, at);
  if (t.to) o.frequency.exponentialRampToValueAtTime(t.to, at + t.dur);
  o.connect(pluck(ctx, out, at, t.level, t.dur, t.attack ?? 0.004));
  o.start(at);
  o.stop(at + t.dur + 0.02);
}

export interface Hiss { type?: BiquadFilterType; from: number; to?: number; q?: number; dur: number; level: number; attack?: number }

/** A burst of filtered noise whose filter may sweep. */
export function hiss(ctx: Ctx, out: AudioNode, at: number, h: Hiss) {
  const f = filter(ctx, pluck(ctx, out, at, h.level, h.dur, h.attack ?? 0.003), h.type ?? 'lowpass', h.from, h.q);
  f.frequency.setValueAtTime(h.from, at);
  if (h.to) f.frequency.exponentialRampToValueAtTime(h.to, at + h.dur);
  const n = noise(ctx, at);
  n.connect(f);
  n.stop(at + h.dur + 0.02);
}
