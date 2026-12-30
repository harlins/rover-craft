import { useEffect } from 'preact/hooks';
import { getState, onChange } from '../game/store';
import type { Craft } from '../sim/types';
import { EngineVoice, engineSpec } from './engine';
import { Player, WORKSHOP, type Tune } from './music';
import { SFX, type SfxName } from './sfx';
import { gain, type Ctx } from './synth';

/** Gain per bus at 100%. Tuned by measuring rendered sound above 300 Hz too, because phone speakers play little below that. */
export const MIX = { music: 1.5, fx: 1.15 };

/** Music and effects through one limiter. */
export function buildMix(ctx: Ctx) {
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -9;
  limit.knee.value = 6;
  limit.ratio.value = 14;
  limit.attack.value = 0.002;
  limit.release.value = 0.18;
  limit.connect(gain(ctx, ctx.destination, 0.85));
  return { music: gain(ctx, limit, 0), fx: gain(ctx, limit, 0) };
}

/** The page's one audio context. Browsers only allow it to start after a tap or key press. */
class Mixer {
  ctx: AudioContext | null = null;
  private bus: ReturnType<typeof buildMix> | null = null;
  private player: Player | null = null;
  private tune: Tune = WORKSHOP;
  private ducked = false;
  private lastAt: Partial<Record<SfxName, number>> = {};
  private test: EngineVoice | null = null;

  get running() { return this.ctx?.state === 'running'; }
  /** Where continuous voices connect; null while nothing should sound. */
  get fx(): GainNode | null { return this.running ? this.bus!.fx : null; }

  start() {
    const wake = () => this.wake();
    for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, wake, { capture: true, passive: true });
    document.addEventListener('visibilitychange', wake);
    onChange(() => this.apply());
    setInterval(() => this.running && this.player?.fill(this.ctx!.currentTime + 0.3), 80);
  }

  private wake() {
    const want = getState().sound.on && !document.hidden;
    if (!want) {
      if (this.running) void this.ctx!.suspend();
      return;
    }
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') return;
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.bus = buildMix(this.ctx);
      this.player = new Player(this.ctx, this.bus.music, this.tune);
      this.apply();
    }
    if (!this.running) void this.ctx.resume().catch(() => {});
  }

  /** Follow the volume settings. */
  private apply() {
    const { sound } = getState();
    if (this.bus && this.ctx) {
      const t = this.ctx.currentTime;
      // Squared, so the slider feels even to the ear.
      this.bus.music.gain.setTargetAtTime(sound.music ** 2 * MIX.music * (this.ducked ? 0.35 : 1), t, 0.08);
      this.bus.fx.gain.setTargetAtTime(sound.fx ** 2 * MIX.fx, t, 0.03);
    }
    if (this.ctx && sound.on !== this.running) this.wake();
  }

  /** Quieter music while a race is paused. */
  duck(on: boolean) {
    if (this.ducked === on) return;
    this.ducked = on;
    this.apply();
  }

  music(tune: Tune) {
    if (JSON.stringify(tune) === JSON.stringify(this.tune)) return;
    this.tune = tune;
    if (!this.ctx) return;
    this.player?.stop();
    this.player = new Player(this.ctx, this.bus!.music, tune);
  }

  play(name: SfxName, level = 1, pan = 0) {
    if (!this.running || level < 0.01) return;
    const t = this.ctx!.currentTime;
    // Fast-forward can fire many of the same sound in one frame; one is enough.
    if (t - (this.lastAt[name] ?? -1) < 0.035) return;
    this.lastAt[name] = t;
    const p = this.ctx!.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(this.bus!.fx);
    SFX[name](this.ctx!, gain(this.ctx!, p, level), t);
    setTimeout(() => p.disconnect(), 4000);
  }

  /** Let the player hear a craft in the workshop: idle, pull away, let go. */
  async rev(craft: Craft) {
    this.wake();
    if (!this.ctx || !getState().sound.on) return;
    await this.ctx.resume().catch(() => {});
    if (!this.running) return;
    this.test?.stop();
    const v = (this.test = new EngineVoice(this.ctx, this.bus!.fx, engineSpec(craft)));
    const t = this.ctx.currentTime + 0.02;
    for (let s = 0; s < 3.6; s += 0.05) {
      const pull = s > 0.5 && s < 2.7;
      v.set({ throttle: pull ? 1 : 0, speed: pull ? (s - 0.5) * 8.5 : s <= 0.5 ? 0 : 18 * (1 - (s - 2.7) / 0.9), slide: 0, flame: 0 }, 0.8, 0, t + s);
    }
    v.stop(t + 3.6);
  }
}

export const mixer = new Mixer();

export function useMusic(tune: Tune) {
  useEffect(() => mixer.music(tune), [tune.song, tune.shift, tune.pace]);
}
