import { describe, expect, it } from 'vitest';
import { BOTS } from '../../src/sim/bots';
import { starterCraft } from '../starter';
import { missing, placeError } from '../../src/sim/craft';
import { blockDef } from '../../src/sim/catalog';
import { Run } from '../../src/sim/run';
import { getTrack, TRACKS } from '../../src/sim/track';
import type { Craft } from '../../src/sim/types';

/** The hardest stop map is allowed to beat these bots; everything else must be finished. */
const MAY_FAIL: Record<string, string[]> = { Toki: ['rem3'], Badak: ['rem3'], 'Si Kembar': ['rem3'] };

export function legal(craft: Craft) {
  it('is a legal craft with valid wires', () => {
    expect(missing(craft)).toEqual([]);
    for (const p of craft.parts) expect(placeError(craft, p.type, p.x, p.y, p.rot, p.id)).toBeNull();
    const all = [...craft.parts, ...craft.nodes];
    for (const w of craft.wires) {
      const from = blockDef(all.find((b) => b.id === w.from[0])!.type);
      const to = blockDef(all.find((b) => b.id === w.to[0])!.type);
      expect(from.outputs.map((p) => p.id)).toContain(w.from[1]);
      expect(to.inputs.map((p) => p.id)).toContain(w.to[1]);
    }
  });
}

/** Each bot has its own test file so vitest spreads the races over workers. */
export function checkBot(name: string) {
  const craft: Craft = name === 'starter' ? starterCraft('s') : BOTS.find((b) => b.craft.name === name)!.craft;
  describe(name, () => {
    legal(craft);
    const tracks = name === 'starter' ? TRACKS.filter((t) => t.id === 'oval' || t.id === 'pantai') : TRACKS;
    for (const t of tracks) {
      if (MAY_FAIL[name]?.includes(t.id)) continue;
      it(`finishes ${t.name}`, () => {
        const run = new Run(craft, getTrack(t.id), 1);
        run.finish();
        if (process.env.VERBOSE) console.log(`${name} ${t.id} ${run.finishTime?.toFixed(2) ?? run.dnf}`);
        expect(run.dnf).toBeNull();
      });
    }
  });
}
