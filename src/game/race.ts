import { Battle, type Fighter } from '../sim/battle';
import { DUMMIES } from '../sim/bots';
import { DT, Run } from '../sim/run';
import { getTrack, type Track } from '../sim/track';
import type { Craft } from '../sim/types';
import type { Stage } from '../render/stage';
import { RaceSound } from '../audio/racesound';

/** solo: time trial against the record. turns: one after another. together: all at once, as ghosts. */
export type Show = 'solo' | 'turns' | 'together';
export interface RaceSetup { trackId: string; practice: boolean; bots: Craft[]; show: Show; /** Bumped to replay the same mission. */ again?: number }
export interface Entry { craft: Craft; player: boolean; run: Run }

const COUNTDOWN = 3;

/** Drives the runs of one mission and mirrors them onto the stage. */
export class Race {
  track: Track;
  entries: Entry[];
  battle: Battle | null = null;
  phase: 'countdown' | 'run' | 'between' | 'done' = 'countdown';
  wait = COUNTDOWN;
  /** Entry on track (turns) or being watched (together). */
  cur = 0;
  speed = 1;
  paused = false;
  private acc = 0;
  private sound: RaceSound;
  private seed = Math.floor(Math.random() * 1e9);

  constructor(private stage: Stage, public setup: RaceSetup, player: Craft) {
    this.track = getTrack(setup.trackId);
    this.entries = this.track.arena ? this.newBattle(player) : [player, ...(setup.practice || setup.show === 'solo' ? [] : setup.bots)].map((craft, i) => ({ craft, player: i === 0, run: this.newRun(craft) }));
    if (setup.practice) this.wait = 0.4;
    stage.showTrack(this.track);
    this.mount();
    this.sound = new RaceSound(this, () => stage.right);
    stage.onFrame = (dt) => {
      this.advance(dt);
      this.sound.update(dt);
    };
  }

  private newRun(craft: Craft) {
    return new Run(craft, this.track, this.seed, this.setup.practice);
  }

  /** Practice without opponents gets unarmed targets instead. */
  private newBattle(player: Craft): Entry[] {
    const { bots, practice } = this.setup;
    this.battle = new Battle([player, ...(practice && !bots.length ? DUMMIES : bots)], this.track, this.seed, practice);
    return this.battle.fighters.map((f, i) => ({ craft: f.run.craft, player: i === 0, run: f.run }));
  }

  fighter(e: Entry): Fighter { return this.battle!.fighters.find((f) => f.run === e.run)!; }

  get solo() { return !this.battle && !this.setup.practice && this.setup.show === 'solo'; }
  get together() { return !!this.battle || (this.setup.show === 'together' && !this.setup.practice); }
  get active(): Entry { return this.entries[this.cur]; }
  /** Best known order: finishers by time, then the rest by distance. */
  get ranking(): Entry[] {
    if (this.battle) return this.battle.ranking.map((f) => this.entries.find((e) => e.run === f.run)!);
    return [...this.entries].sort((a, b) => {
      const [x, y] = [a.run.finishTime, b.run.finishTime];
      if (x !== null && y !== null) return x - y;
      if (x !== null) return -1;
      if (y !== null) return 1;
      return b.run.fraction - a.run.fraction;
    });
  }

  private mount() {
    if (this.together) this.stage.setRuns(this.entries.map((e) => e.run), this.cur, this.battle);
    else this.stage.setRuns([this.active.run]);
    this.stage.setAlpha(1);
  }

  watch(i: number) {
    if (!this.together) return;
    this.cur = i;
    this.stage.setFocus(i);
  }

  private advance(dt: number) {
    if (this.paused || this.phase === 'done') return;
    if (this.phase !== 'run') {
      this.wait -= dt * (this.speed > 1 ? 2 : 1);
      if (this.wait > 0) return;
      if (this.phase === 'between') this.next();
      else this.phase = 'run';
      return;
    }
    this.acc += dt * this.speed;
    const live = this.together ? this.entries : [this.active];
    // Bounded so a slow machine drops into slow motion instead of freezing.
    for (let n = 0; this.acc >= DT && n < 40; n++) {
      this.acc -= DT;
      if (this.battle) {
        this.battle.step();
        for (const f of this.battle.fighters) if (f.diedAt === null) this.stage.skid(f.run);
        continue;
      }
      for (const e of live) {
        if (e.run.done) continue;
        e.run.step();
        this.stage.skid(e.run);
      }
    }
    this.acc = Math.min(this.acc, DT * 4);
    this.stage.setAlpha(Math.min(1, this.acc / DT));
    this.settle(live);
  }

  private settle(live: Entry[]) {
    // Practice only ends a run when a stop mission hits its barrier or succeeds; the player restarts it.
    if (this.battle ? !this.battle.done : !live.every((e) => e.run.done)) return;
    this.stage.setAlpha(1);
    if (this.setup.practice) return;
    const last = this.together || this.cur === this.entries.length - 1;
    this.phase = 'between';
    this.wait = last ? 1.6 : 2.4;
  }

  private next() {
    if (this.together || this.cur === this.entries.length - 1) {
      this.phase = 'done';
      return;
    }
    this.cur++;
    this.phase = 'countdown';
    this.wait = 1.5;
    this.acc = 0;
    this.mount();
  }

  /** Finish the current turn instantly; the simulation is deterministic, so the result is the same. */
  skip() {
    if (this.setup.practice || this.phase === 'done') return;
    if (this.phase === 'between') return this.next();
    const live = this.together ? this.entries : [this.active];
    if (this.battle) this.battle.finish();
    else live.forEach((e) => e.run.finish());
    this.phase = 'run';
    this.settle(live);
    this.next();
  }

  /** Practice: put the craft back on the start line. */
  restart() {
    if (!this.setup.practice) return;
    this.seed++;
    const e = this.entries[0];
    if (this.battle) {
      this.entries = this.newBattle(e.craft);
      this.cur = 0;
    } else e.run = this.newRun(e.craft);
    this.phase = 'countdown';
    this.wait = 0.4;
    this.acc = 0;
    this.paused = false;
    this.mount();
  }

  /** Practice: hot-swap an edited craft into the running simulation. */
  updateCraft(craft: Craft) {
    const e = this.entries[0];
    if (e.craft === craft) return;
    e.craft = craft;
    e.run.setCraft(craft);
    this.stage.refreshRun(e.run);
  }

  dispose() {
    this.stage.onFrame = null;
    this.sound.dispose();
  }
}
