import { describe, expect, it } from 'vitest';
import { BOTS, make } from '../src/sim/bots';
import { missing, placeError } from '../src/sim/craft';
import { Run } from '../src/sim/run';
import { getTrack } from '../src/sim/track';

const cart = (rollers: boolean) =>
  make('x', 'Lurus', '#fff', 'wheels', 'S', [
    ...(rollers ? [['rl', 'roller', 0, 0], ['rr', 'roller', 2, 0]] as [string, string, number, number][] : []),
    ['en', 'engine-m', 1, 2],
  ], [], []);
const time = (c: ReturnType<typeof cart>, id: string) => {
  const r = new Run(c, getTrack(id), 1);
  r.finish();
  return r.finishTime ?? Infinity;
};

describe('roller', () => {
  it('stands in for the steering wheel only as a front pair', () => {
    expect(missing(cart(true))).toEqual([]);
    expect(missing(cart(false))).toEqual(['steering wheel']);
    const c = cart(true);
    c.parts.find((p) => p.id === 'rr')!.y = 4;
    expect(missing(c)).toEqual(['steering wheel']);
  });

  it('only fits on the edge', () => {
    expect(placeError(cart(false), 'roller', 1, 0, 0)).toMatch(/tepi/);
    expect(placeError(cart(false), 'roller', 2, 0, 0)).toBeNull();
  });

  it('reports the wall on its own side, and does not count as a bump', () => {
    const c = cart(true);
    // rear corners guarded too, otherwise a swinging tail is a real bump
    c.parts.push(...make('y', '', '', 'wheels', 'S', [['bu', 'bumper', 1, 0], ['tl', 'roller', 0, 4], ['tr', 'roller', 2, 4]], [], []).parts);
    const r = new Run(c, getTrack('oval'), 1);
    let [left, right, bump] = [0, 0, 0];
    for (let i = 0; i < 60 * 30; i++) {
      r.step();
      left += r.logic.out.rl?.hit ?? 0;
      right += r.logic.out.rr?.hit ?? 0;
      bump += r.logic.out.bu?.hit ?? 0;
    }
    expect(left).toBeGreaterThan(60); // the oval turns right, so the craft leans on its left
    expect(left).toBeGreaterThan(right * 2);
    expect(bump).toBe(0);
  });

  it.each(['oval', 'gurun', 'pantai', 'salju'])('gets a cart without sensors around %s, but behind every bot', (id) => {
    const t = time(cart(true), id);
    expect(t).toBeLessThan(Infinity);
    for (const b of BOTS) expect(time(b.craft, id)).toBeLessThan(t);
  });

  it('does not get past crates', () => expect(time(cart(true), 'pabrik')).toBe(Infinity));
});
