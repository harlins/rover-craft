import { describe, expect, it } from 'vitest';
import { Battle } from '../src/sim/battle';
import { DUMMIES, FIGHTERS } from '../src/sim/bots';
import { ARENAS, getTrack, insideArena } from '../src/sim/track';
import { legal } from './bots/check';

for (const { craft } of FIGHTERS) {
  describe(craft.name, () => {
    legal(craft);
    for (const a of ARENAS) {
      it(`hurts a moving target in ${a.name} and stays inside`, () => {
        // Seeds 4 and 5 start several bots nose-first in a corner.
        for (const seed of [2, 4, 5]) {
          const b = new Battle([craft, DUMMIES[1]], getTrack(a.id), seed);
          while (!b.done) {
            b.step();
            for (const f of b.fighters) if (!insideArena(b.arena, f.run.x, f.run.y)) throw new Error(`${f.run.craft.name} escaped`);
          }
          expect(b.fighters[0].damage, `seed ${seed}`).toBeGreaterThan(0);
        }
      });
    }
  });
}

it('spawns are clear of bricks', () => {
  for (const a of ARENAS) {
    const t = getTrack(a.id);
    for (const s of t.starts) for (const g of t.segs) expect(Math.hypot(g.ax - s.x, g.ay - s.y)).toBeGreaterThan(3);
  }
});
