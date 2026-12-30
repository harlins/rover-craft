import { describe, expect, it } from 'vitest';
import { BOTS } from '../src/sim/bots';
import { starterCraft } from './starter';
import { missing, placeError, prune } from '../src/sim/craft';
import { Run } from '../src/sim/run';
import { getTrack, TRACKS } from '../src/sim/track';

describe('tracks', () => {
  for (const def of TRACKS) {
    it(`${def.name}: walls keep their distance from the centre line`, () => {
      const t = getTrack(def.id);
      for (const w of [...t.walls.left, ...t.walls.right]) {
        const d = Math.min(...t.center.map((c) => Math.hypot(c.x - w.x, c.y - w.y)));
        expect(d).toBeGreaterThan(def.width / 2 - 0.2);
      }
      for (const s of t.segs) expect(Math.hypot(s.bx - s.ax, s.by - s.ay)).toBeLessThan(def.width + 0.5);
    });
  }
});

describe('run', () => {
  it('is deterministic for the same seed', () => {
    const go = () => { const r = new Run(BOTS[0].craft, getTrack('oval'), 5); r.finish(); return r.finishTime; };
    expect(go()).toBe(go());
  });

  it('a craft that never brakes touches the barrier in a stop mission', () => {
    const r = new Run(starterCraft('s'), getTrack('rem1'), 1);
    r.finish();
    expect(r.dnf).toBe('Menyentuh batas');
  });

  it('a craft without power times out as stuck', () => {
    const c = starterCraft('s');
    c.parts.find((p) => p.type === 'engine-s')!.inp.power = 0;
    const r = new Run(c, getTrack('oval'), 1);
    r.finish();
    expect(r.dnf).toMatch(/Tidak maju/);
  });

  it('skids when cornering too fast', () => {
    const fast = structuredClone(BOTS[4].craft);
    fast.wires = [];
    fast.parts.find((p) => p.type === 'steer-m')!.inp.angle = 0;
    const r = new Run(fast, getTrack('pantai'), 1, true);
    for (let i = 0; i < 150; i++) r.step();
    expect(r.sliding).toBe(false);
    fast.parts.find((p) => p.type === 'steer-m')!.inp.angle = 100;
    let slid = false;
    for (let i = 0; i < 30; i++) { r.step(); slid ||= r.sliding; }
    expect(slid).toBe(true);
  });
});

describe('building', () => {
  it('rejects overlap, overflow, wrong chassis and extra steering', () => {
    const c = starterCraft('s');
    expect(placeError(c, 'speedo', 0, 0, 0)).toMatch(/terpakai/);
    expect(placeError(c, 'sonar', 2, 2, 0)).toMatch(/Keluar/);
    expect(placeError(c, 'fan-s', 0, 2, 0)).toMatch(/chassis/);
    expect(placeError(c, 'steer-s', 0, 2, 0)).toMatch(/Maksimal/);
    expect(placeError(c, 'speedo', 0, 2, 0)).toBeNull();
  });

  it('switching chassis type drops the parts that no longer fit, with their wires', () => {
    const c = starterCraft('s');
    c.chassis.type = 'hover';
    expect(prune(c)).toBe(2);
    expect(c.wires).toEqual([]);
    expect(missing(c)).toEqual(['hover controller']);
  });
});
