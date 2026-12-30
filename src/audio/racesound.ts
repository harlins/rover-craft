import type { Race } from '../game/race';
import { PARTS } from '../sim/catalog';
import { SLIDE_AT, type Run } from '../sim/run';
import { EngineVoice, engineSpec } from './engine';
import { mixer } from './mixer';

interface Heard { voice: EngineVoice | null; craft: unknown; vx: number; vy: number; bumpAt: number; laps: number; over: boolean }

/** Distance at which a sound has lost half its strength, in metres. */
const NEAR = 14;
/** Rovers you are not following stay in the background. */
const OTHERS = 0.55;
const GHOSTS = 0.3;

/** Listens to a race once per frame and turns what happened into sound. Never touches the simulation. */
export class RaceSound {
  private heard = new Map<Run, Heard>();
  private missile = -1;
  private count = 0;
  private counting = false;
  private won = false;
  private battle: unknown = null;
  private since = 0;

  constructor(private race: Race, private right: () => { x: number; y: number }) {}

  /** Loudness and stereo position as heard from the rover being followed. */
  private place(x: number, y: number): [level: number, pan: number] {
    const me = this.race.active.run;
    const [dx, dy] = [x - me.x, y - me.y];
    const d = Math.hypot(dx, dy);
    const r = this.right();
    return [1 / (1 + (d / NEAR) ** 2), (dx * r.x + dy * r.y) / (d + 8) * 0.8];
  }

  update(dt: number) {
    const { race } = this;
    mixer.duck(race.paused);
    this.phase();
    this.shots();
    this.events();
    // Thirty updates a second are plenty for the engines.
    this.since += dt;
    if (this.since < 0.03) return;
    this.since = 0;
    this.engines();
  }

  private phase() {
    const { race } = this;
    const n = race.phase === 'countdown' && !race.setup.practice ? Math.max(1, Math.ceil(race.wait)) : 0;
    if (n && n !== this.count) mixer.play('count');
    if (this.counting && race.phase === 'run') mixer.play('go');
    this.count = n;
    this.counting = n > 0;
  }

  private shots() {
    const b = this.race.battle;
    if (!b) return;
    if (this.battle !== b) {
      this.battle = b;
      this.missile = -1;
      this.won = b.done;
    }
    // The renderer empties this list later in the same frame.
    for (const e of b.fx) {
      if (e.kind === 'flame') continue; // continuous, see engines()
      const at = this.place(e.x, e.y);
      if (e.kind === 'laser') {
        mixer.play('laser', ...at);
        if (e.hit) mixer.play('zap', ...this.place(e.tx, e.ty));
      } else mixer.play(e.kind, Math.sqrt(at[0]), at[1]); // explosions carry further
    }
    for (const m of b.missiles) {
      if (m.id <= this.missile) continue;
      this.missile = m.id;
      mixer.play('missile', ...this.place(m.x, m.y));
    }
    if (b.done && !this.won) {
      this.won = true;
      mixer.play(this.race.ranking[0].player ? 'finish' : 'fail');
    }
  }

  private listen(run: Run): Heard {
    let h = this.heard.get(run);
    if (!h) this.heard.set(run, h = { voice: null, craft: null, vx: run.vx, vy: run.vy, bumpAt: run.bumpAt, laps: run.lapTimes.length, over: run.done });
    return h;
  }

  private events() {
    for (const e of this.race.entries) {
      const { run } = e;
      const h = this.listen(run);
      const jolt = Math.hypot(run.vx - h.vx, run.vy - h.vy);
      if (run.bumpAt > h.bumpAt) {
        const [level, pan] = this.place(run.x, run.y);
        // Scraping along a wall touches it every tick; only real knocks make a sound.
        if (jolt > 0.8 && this.audible(run)) mixer.play('bump', level * Math.min(1, jolt / 7) * this.share(run), pan);
        h.bumpAt = run.bumpAt;
      }
      [h.vx, h.vy] = [run.vx, run.vy];
      const mine = e === this.race.active;
      if (run.done && !h.over) {
        h.over = true;
        if (mine) mixer.play(run.finishTime === null ? 'fail' : 'finish');
      } else if (mine && run.lapTimes.length > h.laps && !run.done) mixer.play('lap');
      h.laps = run.lapTimes.length;
    }
  }

  private audible(run: Run) {
    const { race } = this;
    if (race.phase === 'done') return false;
    if (race.battle) return race.battle.fighters.some((f) => f.run === run && f.diedAt === null);
    return race.together || race.active.run === run;
  }

  private share(run: Run) {
    return run === this.race.active.run ? 1 : this.race.battle ? OTHERS : GHOSTS;
  }

  private engines() {
    const bus = mixer.fx;
    const runs = new Set(this.race.entries.map((e) => e.run));
    for (const [run, h] of this.heard) {
      if (!bus || !runs.has(run) || !this.audible(run) || h.craft !== run.craft) {
        h.voice?.stop();
        h.voice = null;
      }
      if (!runs.has(run)) this.heard.delete(run);
    }
    if (!bus) return;
    for (const run of runs) {
      if (!this.audible(run)) continue;
      const h = this.listen(run);
      if (!h.voice) {
        h.voice = new EngineVoice(mixer.ctx!, bus, engineSpec(run.craft));
        h.craft = run.craft;
      }
      const drives = run.craft.parts.filter((p) => PARTS[p.type].power);
      const waiting = this.race.phase === 'countdown';
      const throttle = waiting || run.done ? 0 : drives.reduce((a, p) => a + Math.abs(run.act[p.id].power), 0) / (drives.length || 1);
      const flame = Math.max(0, ...run.craft.parts.filter((p) => PARTS[p.type].weapon?.kind === 'flame').map((p) => run.act[p.id].power));
      const [level, pan] = this.place(run.x, run.y);
      h.voice.set({
        throttle, speed: run.speed, flame: flame > 0.05 ? 1 : 0,
        slide: run.done ? 0 : (Math.abs(run.slip) - SLIDE_AT) / 4,
      }, this.race.paused ? 0 : level * this.share(run) * 0.8, pan);
    }
  }

  dispose() {
    for (const h of this.heard.values()) h.voice?.stop();
    this.heard.clear();
    mixer.duck(false);
  }
}
