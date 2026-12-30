import { beforeEach, describe, expect, it, vi } from 'vitest';

const played: string[] = [];
vi.mock('../src/audio/mixer', () => ({ mixer: { play: (n: string) => played.push(n), duck: () => {}, fx: null, ctx: null } }));

import { engineSpec, revs } from '../src/audio/engine';
import { chord, parseLead, SONGS, tuneFor, type Song } from '../src/audio/music';
import { Race, type RaceSetup } from '../src/game/race';
import { BOTS, FIGHTERS } from '../src/sim/bots';
import { MAPS } from '../src/sim/track';

describe('music', () => {
  it.each(Object.entries(SONGS) as [string, Song][])('%s fits its bars', (_name, song) => {
    for (const k of ['bass', 'arp', 'kick', 'snare', 'hat'] as const) expect(song[k], k).toHaveLength(16);
    expect(song.bass).toMatch(/^[0-9a-f.]+$/);
    expect(song.arp).toMatch(/^[0-3.]+$/);
    for (const s of song.form) {
      for (const c of s.chords) expect(chord(c)).toHaveLength(4);
      if (s.lead) expect(parseLead(s.lead).steps).toBe(s.chords.length * 16);
    }
  });

  it('gives every map of a mission its own tune', () => {
    const keys = MAPS.map((m) => m.mission + JSON.stringify(tuneFor(m)));
    expect(new Set(keys).size).toBe(MAPS.length);
  });
});

describe('engines', () => {
  it('drop in pitch when a wheeled craft changes gear, and never leave 0..1', () => {
    expect(revs('wheels', 1, 6.1)).toBeLessThan(revs('wheels', 1, 5.9));
    for (const type of ['wheels', 'treads', 'hover', 'thruster'] as const) {
      for (let v = -10; v < 60; v++) {
        const r = revs(type, 1, v);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(1);
      }
      expect(revs(type, 1, 15)).toBeGreaterThan(revs(type, 0, 0));
    }
  });

  it('sound different for every bot', () => {
    const all = [...BOTS, ...FIGHTERS].map((b) => JSON.stringify(engineSpec(b.craft)));
    expect(new Set(all).size).toBe(all.length);
  });
});

/** Runs a race the way the renderer would, at 60 frames a second. */
function watch(setup: RaceSetup, player = FIGHTERS[0].craft) {
  const stage: any = { showTrack() {}, setRuns() {}, setAlpha() {}, setFocus() {}, skid() {}, right: { x: 1, y: 0 }, onFrame: null };
  const race = new Race(stage, setup, player);
  for (let i = 0; i < 60 * 150 && race.phase !== 'done'; i++) {
    stage.onFrame(1 / 60);
    if (race.battle) race.battle.fx.length = 0;
  }
  race.dispose();
  return race;
}
const times = (n: string) => played.filter((p) => p === n).length;

describe('race sounds', () => {
  beforeEach(() => void (played.length = 0));

  it('counts down, marks the lap and ends with one jingle', () => {
    const race = watch({ trackId: 'oval', practice: false, bots: [], show: 'solo' }, BOTS[0].craft);
    expect(race.entries[0].run.finishTime).not.toBeNull();
    expect([times('count'), times('go'), times('lap'), times('finish'), times('fail')]).toEqual([3, 1, 1, 1, 0]);
  });

  it('gives every weapon and every wreck a sound', () => {
    const arena = MAPS.find((m) => m.mission === 'combat')!.id;
    const race = watch({ trackId: arena, practice: false, bots: FIGHTERS.slice(1).map((f) => f.craft), show: 'together' });
    expect(times('laser')).toBeGreaterThan(0);
    expect(times('missile')).toBeGreaterThan(0);
    expect(times('boom')).toBeGreaterThan(0);
    expect(times('wreck')).toBe(race.battle!.fighters.filter((f) => f.diedAt !== null).length);
    expect(times('finish') + times('fail')).toBe(1);
  });
});
