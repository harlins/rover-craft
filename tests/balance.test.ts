import { expect, it } from 'vitest';
import { Battle } from '../src/sim/battle';
import { DUMMIES, FIGHTERS } from '../src/sim/bots';
import { ARENAS, getTrack, insideArena } from '../src/sim/track';

it('starts everyone near a marked spot, inside the arena, facing anywhere', () => {
  const quarters = new Set<number>();
  for (const a of ARENAS) {
    const t = getTrack(a.id);
    for (let seed = 0; seed < 40; seed++) {
      const b = new Battle([FIGHTERS[3].craft, FIGHTERS[0].craft, ...DUMMIES], t, seed);
      const homes = b.fighters.map(({ run }) => {
        expect(insideArena(t, run.x, run.y)).toBe(true);
        for (const e of run.ends()) for (const g of t.segs) expect(Math.hypot(g.ax - e.x, g.ay - e.y)).toBeGreaterThan(run.radius);
        quarters.add(Math.floor((run.h + Math.PI) / (Math.PI / 2)) % 4);
        return t.starts.findIndex((s) => Math.hypot(s.x - run.x, s.y - run.y) <= 1.5);
      });
      expect(new Set(homes).size).toBe(4);
      expect(homes).not.toContain(-1);
    }
  }
  expect(quarters.size).toBe(4);
});

it('no fighter bot runs away with the wins', () => {
  const wins = FIGHTERS.map(() => 0);
  for (const a of ARENAS) {
    for (let seed = 1; seed <= 6; seed++) {
      const b = new Battle(FIGHTERS.map((f) => f.craft), getTrack(a.id), seed * 7919);
      b.finish();
      wins[b.fighters.indexOf(b.ranking[0])]++;
    }
  }
  expect(Math.max(...wins), wins.join('/')).toBeLessThanOrEqual(11); // of 18
  expect(Math.min(...wins.slice(1)), wins.join('/')).toBeGreaterThan(0);
}, 60000);
