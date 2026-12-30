import { beforeAll, describe, expect, it } from 'vitest';
import { cleanCraft, decodeCraft, encodeCraft } from '../src/game/share';
import { mergeBackup, type RecordEntry } from '../src/game/store';
import { ALL_BOTS, BOTS, emptyCraft, FIGHTERS } from '../src/sim/bots';
import { Run } from '../src/sim/run';
import { getTrack } from '../src/sim/track';
import type { Craft } from '../src/sim/types';

beforeAll(() => void ((globalThis as any).location ??= { origin: 'https://x.test', pathname: '/g/', hash: '' }));

/** Same rover, whatever its blocks are called. */
const shape = (c: Craft) => {
  const at = new Map([...c.parts, ...c.nodes].map((b, i) => [b.id, i]));
  const b = ({ id: _id, ...rest }: any) => rest;
  return { ...c, id: 0, parts: c.parts.map(b), nodes: c.nodes.map(b), wires: c.wires.map((w) => [at.get(w.from[0]), w.from[1], at.get(w.to[0]), w.to[1]]) };
};
const pack = async (rows: unknown) => `R0.${btoa(JSON.stringify(rows)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
const clone = <T,>(v: T): any => structuredClone(v);

describe('rover codes', () => {
  it.each(ALL_BOTS.map((b) => [b.craft.name, b.craft] as const))('%s survives a round trip', async (_n, craft) => {
    const code = await encodeCraft(craft);
    expect(code.length).toBeLessThan(2000);
    const back = await decodeCraft(`Coba ini: https://x.test/g/#${code} seru!`);
    expect(shape(back)).toEqual(shape(craft));
    expect(back.id).not.toBe(craft.id);
  });

  it('drives exactly like the original', async () => {
    const time = (c: Craft) => { const r = new Run(c, getTrack('oval'), 1); r.finish(); return r.finishTime; };
    expect(time(await decodeCraft(await encodeCraft(BOTS[0].craft)))).toBe(time(BOTS[0].craft));
  });

  it('keeps variables and odd names', async () => {
    const c = clone(BOTS[0].craft);
    c.name = 'Kilat ⚡ é';
    c.parts[0].bind = { max: 3 };
    c.nodes.push({ id: 'v', type: 'var', cfg: { name: 3, init: 7 }, inp: {}, bx: 10.4, by: 20 });
    const back = await decodeCraft(await encodeCraft(c));
    expect([back.name, back.parts[0].bind, back.nodes.at(-1)!.cfg]).toEqual(['Kilat ⚡ é', { max: 3 }, { name: 3, init: 7 }]);
  });

  it('refuses damaged, foreign and newer codes with a message', async () => {
    const code = await encodeCraft(BOTS[0].craft);
    for (const bad of [code.slice(0, -20), `${code.slice(0, 40)}AAAA${code.slice(44)}`, 'R1.@@', 'R1.AAAA', await pack({}), await pack([1, 2, 3])]) {
      await expect(decodeCraft(bad), bad.slice(0, 20)).rejects.toThrow(/rusak|Tidak ada/);
    }
    await expect(decodeCraft('halo')).rejects.toThrow('Tidak ada kode');
    await expect(decodeCraft(`R7.${'a'.repeat(40)}`)).rejects.toThrow('Perbarui game');
  });

  it('gives up on a small code that unpacks to something huge', async () => {
    const zip = new Blob([new Uint8Array(20_000_000).fill(32)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(zip as any).arrayBuffer());
    const code = `R1.${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
    expect(code.length).toBeLessThan(60_000);
    await expect(decodeCraft(code)).rejects.toThrow('rusak');
  });
});

describe('untrusted rovers', () => {
  const base = () => clone(FIGHTERS[3].craft);
  it.each<[string, (c: any) => void, RegExp]>([
    ['overlapping parts', (c) => { c.parts[1].x = c.parts[0].x; c.parts[1].y = c.parts[0].y; }, /tidak mungkin/],
    ['parts off the deck', (c) => { c.parts[0].x = 99; }, /tidak mungkin/],
    ['parts for another chassis', (c) => { c.chassis.type = 'hover'; }, /tidak mungkin/],
    ['too much weight', (c) => { c.chassis = { type: 'treads', size: 'S' }; }, /tidak mungkin/],
    ['unknown parts', (c) => { c.parts[0].type = 'warp'; }, /Perbarui game/],
    ['inherited names as parts', (c) => { c.nodes[0].type = 'constructor'; }, /Perbarui game/],
    ['inherited names as ids', (c) => { c.nodes[0].id = '__proto__'; }, /rusak/],
    ['duplicate ids', (c) => { c.nodes[0].id = c.nodes[1].id; }, /rusak/],
    ['a flood of boxes', (c) => { c.nodes = Array.from({ length: 5000 }, (_, i) => ({ ...c.nodes[0], id: `n${i}` })); }, /rusak/],
  ])('refuses %s', (_n, spoil, why) => {
    const c = base();
    spoil(c);
    expect(() => cleanCraft(c)).toThrow(why);
  });

  it('keeps numbers in range and drops what it does not know', () => {
    const c = base();
    const prox = c.parts.find((p: any) => p.type === 'prox');
    prox.inp = { max: 1e9, hack: 5 };
    prox.cfg = { angle: null };
    c.color = 'red;background:url(//evil)';
    c.name = `  ${'x'.repeat(80)}\u202e`;
    c.wires.push({ from: ['nope', 'hit'], to: [prox.id, 'max'] }, clone(c.wires[0]));
    const out = cleanCraft(c);
    expect(out.parts.find((p) => p.id === prox.id)).toMatchObject({ inp: { max: 20 } });
    expect([out.color, out.name.length, out.wires.length]).toEqual(['#d7263d', 24, base().wires.length]);
  });
});

describe('backup', () => {
  const rec = (craftId: string, time: number): RecordEntry => ({ craftId, name: craftId, color: '#d7263d', time, at: 1, bot: false });
  const own = (id: string, name: string, from = BOTS[0].craft): Craft => ({ ...clone(from), id, name });
  const file = (crafts: Craft[], records: object = {}, current = crafts[0].id) => JSON.stringify({ app: 'rover-craft', version: 1, crafts, records, current });

  it('fills a fresh install, replacing only the unused blank', () => {
    const now = { crafts: [emptyCraft('new', 'Rover Pertama')], current: 'new', records: {} };
    const m = mergeBackup(file([own('a', 'Kilat'), own('b', 'Kilat 2')], { oval: [rec('a', 50)], alun: [rec('a', 300)], ghost: [rec('a', 1)] }, 'b'), now);
    expect([m.crafts.map((c) => c.name), m.current, m.added, m.scores]).toEqual([['Kilat', 'Kilat 2'], 'b', 2, 2]);
    expect(Object.keys(m.records).filter((k) => m.records[k].length)).toEqual(['oval', 'alun']);
  });

  it('never touches what is there, and restoring twice adds nothing', () => {
    const mine = own('a', 'Kilat', BOTS[1].craft);
    const now = { crafts: [mine], current: 'a', records: { oval: [rec('a', 60)] } };
    const text = file([own('a', 'Kilat')], { oval: [rec('a', 50)] });
    const m = mergeBackup(text, now);
    expect(m.crafts[0]).toBe(mine);
    expect([m.crafts.length, m.crafts[1].name, m.current]).toEqual([2, 'Kilat 2', 'a']);
    expect(m.crafts[1].id).not.toBe('a');
    expect(m.records.oval.map((r) => [r.craftId, r.time])).toEqual([[m.crafts[1].id, 50], ['a', 60]]);
    expect(now.records.oval).toHaveLength(1);
    const again = mergeBackup(text, m);
    expect([again.added, again.same, again.scores]).toEqual([0, 1, 0]);
  });

  it('recognises a rover that already arrived through a link', async () => {
    const shared = await decodeCraft(await encodeCraft(own('a', 'Kilat')));
    const m = mergeBackup(file([own('a', 'Kilat')], { oval: [rec('a', 50)] }), { crafts: [shared], current: shared.id, records: {} });
    expect([m.added, m.same, m.records.oval[0].craftId]).toEqual([0, 1, shared.id]);
  });

  it('skips broken rovers and records but keeps the rest', () => {
    const broken = own('b', 'Rusak');
    broken.parts[0].type = 'warp';
    const m = mergeBackup(file([broken, own('c', 'Bagus')], { oval: [null, rec('c', -1), rec('__proto__', 9), rec('c', 55)] }), { crafts: [own('z', 'Z', BOTS[2].craft)], current: 'z', records: {} });
    expect([m.added, m.bad, m.scores]).toEqual([1, 1, 1]);
  });

  it('refuses other files', () => {
    const now = { crafts: [], current: '', records: {} };
    for (const t of ['', 'null', '[]', '{"crafts":[]}']) expect(() => mergeBackup(t, now)).toThrow('bukan cadangan');
    expect(() => mergeBackup('{"app":"rover-craft","version":2,"crafts":[]}', now)).toThrow('Perbarui game');
  });
});
