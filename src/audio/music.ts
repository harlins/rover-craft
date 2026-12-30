import { MAPS, type TrackDef } from '../sim/track';
import { filter, gain, hiss, tone, type Ctx } from './synth';

/**
 * Music is data: a chord per bar, sixteenth-note patterns, and melodies written as "note:length" in sixteenths.
 * Bass patterns hold semitones above the chord root in hex, arpeggios hold the index of a chord note.
 */
export interface Section { chords: string[]; lead?: string; drums?: boolean; arp?: boolean }
export interface Song {
  bpm: number; /** Delay of every second sixteenth, 0..0.33. */ swing: number;
  bass: string; arp: string; kick: string; snare: string; hat: string;
  lead: 'mallet' | 'synth' | 'brass'; form: Section[];
}

const CHORDS: Record<string, string> = {
  Fmaj7: 'f3 a3 c4 e4', Dm7: 'd3 f3 a3 c4', Bbmaj7: 'bb2 d3 f3 a3', C7: 'c3 e3 g3 bb3', Gm7: 'g2 bb2 d3 f3', Am7: 'a2 c3 e3 g3',
  Em: 'e3 g3 b3 e4', C: 'c3 e3 g3 c4', G: 'g2 b2 d3 g3', D: 'd3 f#3 a3 d4', Am: 'a2 c3 e3 a3', B: 'b2 d#3 f#3 b3',
  Dm: 'd3 f3 a3 d4', Bb: 'bb2 d3 f3 bb3', Eb: 'eb3 g3 bb3 eb4', A: 'a2 c#3 e3 a3',
};
const STEP: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "f#4" → MIDI number. */
export function midi(note: string): number {
  const m = /^([a-g])([#b]?)(\d)$/.exec(note);
  if (!m) throw new Error(`Bad note: ${note}`);
  return 12 * (Number(m[3]) + 1) + STEP[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
export const chord = (name: string): number[] => CHORDS[name].split(' ').map(midi);

/** Melody → [start step, MIDI, length]. */
export function parseLead(s: string): { notes: [number, number, number][]; steps: number } {
  let at = 0;
  const notes: [number, number, number][] = [];
  for (const tok of s.trim().split(/\s+/)) {
    const [n, len] = tok.split(':');
    if (n !== '.') notes.push([at, midi(n), Number(len)]);
    at += Number(len);
  }
  return { notes, steps: at };
}

export const SONGS = {
  /** Menu and workshop: unhurried, wooden, like tidying bricks on a table. */
  workshop: {
    bpm: 92, swing: 0.18, lead: 'mallet',
    bass: '0.....0...7.....', arp: '..1.2...3.2.1...', kick: 'x.......x.......', snare: '....x.......x...', hat: '..x...x...x...x.',
    form: [
      { chords: ['Fmaj7', 'Dm7', 'Bbmaj7', 'C7'], arp: true },
      {
        chords: ['Fmaj7', 'Dm7', 'Bbmaj7', 'C7', 'Fmaj7', 'Dm7', 'Gm7', 'C7'], arp: true, drums: true,
        lead: `a4:2 c5:2 e5:4 c5:2 a4:2 .:4  f5:4 e5:2 d5:2 a4:4 .:4  d5:2 f5:2 a5:4 f5:2 d5:2 .:4  g5:4 e5:2 c5:2 bb4:4 .:4
          a4:2 c5:2 e5:4 g5:4 e5:4  f5:2 d5:2 a4:4 d5:4 .:4  bb4:2 d5:2 f5:4 d5:4 bb4:4  c5:6 .:10`,
      },
      {
        chords: ['Gm7', 'C7', 'Am7', 'Dm7', 'Gm7', 'C7', 'Fmaj7', 'Fmaj7'], drums: true, arp: true,
        lead: `d5:6 .:2 bb4:4 .:4  e5:6 .:2 c5:4 .:4  c5:6 .:2 g5:4 .:4  f5:4 e5:4 d5:4 .:4
          bb4:4 d5:4 f5:4 a5:4  g5:6 e5:2 c5:8  a4:12 .:4  .:16`,
      },
    ],
  },
  /** Race: straight eighths and a tune that keeps climbing. */
  race: {
    bpm: 134, swing: 0, lead: 'synth',
    bass: '0.0.c.0.0.c.0.7.', arp: '0.12.3210.12.321', kick: 'x...x...x...x...', snare: '....x.......x..x', hat: '..x...x...x.x.x.',
    form: [
      { chords: ['Em', 'C', 'G', 'D'], drums: true, arp: true },
      {
        chords: ['Em', 'C', 'G', 'D', 'Em', 'C', 'Am', 'B'], drums: true, arp: true,
        lead: `e5:3 g5:3 b5:2 a5:2 g5:2 f#5:2 g5:2  e5:6 d5:2 c5:4 e5:4  d5:3 g5:3 b5:2 a5:4 g5:4  f#5:6 e5:2 d5:4 .:4
          e5:3 g5:3 b5:2 d6:2 b5:2 a5:2 g5:2  g5:6 a5:2 g5:4 e5:4  a5:3 g5:3 e5:2 a5:2 g5:2 e5:2 d5:2  d#5:4 f#5:4 b5:8`,
      },
      {
        chords: ['Am', 'C', 'G', 'D', 'Am', 'C', 'Em', 'B'], drums: true,
        lead: `c6:8 b5:4 a5:4  g5:12 e5:4  b5:8 a5:4 g5:4  a5:12 .:4  c6:6 b5:2 c6:4 e6:4  d6:4 c6:4 g5:8  b5:8 g5:4 e5:4  f#5:8 d#5:8`,
      },
      { chords: ['Em', 'C', 'G', 'D'], arp: true },
    ],
  },
  /** Combat: low, stubborn riff with brass on top. */
  battle: {
    bpm: 118, swing: 0, lead: 'brass',
    bass: '0.00.0.c0.00.7.c', arp: '0...2...0..32...', kick: 'x..x..x.x..x..x.', snare: '....x.......x.xx', hat: 'x.x.x.x.x.x.x.x.',
    form: [
      { chords: ['Dm', 'Dm', 'Bb', 'A'], drums: true },
      {
        chords: ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Eb', 'A'], drums: true, arp: true,
        lead: `d5:3 .:1 d5:2 f5:6 e5:4  d5:3 .:1 d5:2 a5:6 g5:4  f5:4 d5:4 bb4:8  c5:4 e5:4 g5:8
          d5:3 .:1 d5:2 f5:6 e5:4  d5:3 .:1 a5:2 d6:6 c6:4  bb5:4 g5:4 eb5:8  e5:4 c#5:4 a4:8`,
      },
      { chords: ['Dm', 'Bb', 'Eb', 'A'], drums: true, arp: true },
      { chords: ['Dm', 'Dm', 'Bb', 'A'], lead: 'a4:8 d5:8  f5:8 e5:8  d5:12 .:4  c#5:8 e5:8' },
    ],
  },
} satisfies Record<string, Song>;

/** What to play: a song, moved by some semitones and played a little faster or slower. */
export interface Tune { song: keyof typeof SONGS; shift: number; pace: number }
export const WORKSHOP: Tune = { song: 'workshop', shift: 0, pace: 1 };

/** Maps share a song per mission type, each in its own key and tempo. */
export function tuneFor(def: TrackDef): Tune {
  const i = MAPS.filter((m) => m.mission === def.mission).findIndex((m) => m.id === def.id);
  const shift = [0, 3, -2, 5, 2][i % 5];
  if (def.mission === 'combat') return { song: 'battle', shift, pace: 1 + i * 0.03 };
  return { song: 'race', shift, pace: (def.mission === 'race' ? 1 : 0.86) + i * 0.015 };
}

const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

/** Plays one tune into its own gain node, a little ahead of the clock. */
export class Player {
  private out: GainNode;
  private bars: { chord: number[]; lead: [number, number, number][]; s: Section }[];
  private step = 0;
  private next: number;
  private sixteenth: number;
  private song: Song;

  constructor(private ctx: Ctx, bus: AudioNode, public tune: Tune, at = ctx.currentTime + 0.1) {
    this.song = SONGS[tune.song];
    this.sixteenth = 60 / (this.song.bpm * tune.pace) / 4;
    this.next = at;
    this.out = gain(ctx, bus, 0);
    this.out.gain.setValueAtTime(0, at);
    this.out.gain.linearRampToValueAtTime(1, at + 0.4);
    this.bars = this.song.form.flatMap((s) => {
      const lead = s.lead ? parseLead(s.lead).notes : [];
      return s.chords.map((c, i) => ({ s, chord: chord(c), lead: lead.filter(([t]) => t >= i * 16 && t < i * 16 + 16).map(([t, m, l]) => [t - i * 16, m, l] as [number, number, number]) }));
    });
  }

  /** Schedule every note before `until`. */
  fill(until: number) {
    // After a stall, carry on from now instead of playing the backlog at once.
    if (this.next < this.ctx.currentTime - 0.05) this.next = this.ctx.currentTime + 0.05;
    while (this.next < until) {
      this.play(this.next + (this.step % 2 ? this.song.swing * this.sixteenth : 0));
      this.step = (this.step + 1) % (this.bars.length * 16);
      this.next += this.sixteenth;
    }
  }

  private play(t: number) {
    const { ctx, out, song } = this;
    const { shift } = this.tune;
    const bar = this.bars[this.step >> 4];
    const i = this.step & 15;
    const len = this.sixteenth;
    const b = song.bass[i];
    if (b !== '.') {
      const low = filter(ctx, out, 'lowpass', 900, 1);
      low.frequency.setValueAtTime(1000, t);
      low.frequency.exponentialRampToValueAtTime(220, t + len * 1.8);
      const f = hz(bar.chord[0] - 12 + parseInt(b, 16) + shift);
      const soft = song.lead === 'mallet';
      tone(ctx, low, t, { type: soft ? 'triangle' : 'sawtooth', from: f, dur: len * (soft ? 5 : 2), level: soft ? 0.3 : 0.19 });
    }
    const a = song.arp[i];
    if (bar.s.arp && a !== '.') tone(ctx, out, t, { type: 'triangle', from: hz(bar.chord[Number(a)] + 12 + shift), dur: len * 3.2, level: 0.17 });
    if (bar.s.drums) {
      if (song.kick[i] === 'x') tone(ctx, out, t, { from: 150, to: 44, dur: 0.17, level: song.lead === 'mallet' ? 0.22 : 0.42 });
      if (song.snare[i] === 'x') {
        const k = song.lead === 'mallet' ? 0.35 : 1;
        hiss(ctx, out, t, { type: 'bandpass', from: 1900, q: 0.6, dur: 0.15, level: 0.34 * k });
        tone(ctx, out, t, { type: 'triangle', from: 210, to: 150, dur: 0.09, level: 0.2 * k });
      }
      if (song.hat[i] === 'x') hiss(ctx, out, t, { type: 'highpass', from: 7500, dur: 0.045, level: 0.09 });
    }
    for (const [at, m, l] of bar.lead) if (at === i) this.sing(t, hz(m + shift), l * len);
  }

  private sing(t: number, f: number, dur: number) {
    const { ctx, out } = this;
    if (this.song.lead === 'mallet') {
      tone(ctx, out, t, { from: f, dur: 0.8, level: 0.34, attack: 0.003 });
      tone(ctx, out, t, { from: f * 4, dur: 0.14, level: 0.12, attack: 0.002 });
      return;
    }
    const brass = this.song.lead === 'brass';
    const low = filter(ctx, out, 'lowpass', brass ? 1700 : 2600, 0.9);
    for (const detune of [-7, 7]) tone(ctx, low, t, { type: brass ? 'sawtooth' : 'square', from: brass ? f / 2 : f, dur: dur + 0.12, level: brass ? 0.19 : 0.12, attack: brass ? 0.03 : 0.01, detune });
  }

  stop() {
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, 0.15);
    setTimeout(() => this.out.disconnect(), 900);
  }
}
