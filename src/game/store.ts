import { useEffect, useState } from 'preact/hooks';
import { emptyCraft, blockHeight, isBot } from '../sim/bots';
import { getTrack } from '../sim/track';
import { PARTS } from '../sim/catalog';
import { uid, upgrade } from '../sim/craft';
import type { Block, Craft } from '../sim/types';

const KEY = 'rover-craft:v1';
const TOP = 10;
const FIRST = 'Rover Pertama';

/** `time` is seconds on tracks and points in arenas. */
export interface RecordEntry { craftId: string; name: string; color: string; time: number; at: number; bot: boolean }

/** Volumes run from 0 to 1. */
export interface Sound { on: boolean; music: number; fx: number }

interface Saved {
  crafts: Craft[];
  current: string;
  records: Record<string, RecordEntry[]>;
  /** Last mission choices, so "try it" is one click from the wiring board. */
  lastTrack: string;
  sound: Sound;
}

/**
 * Early versions started everyone with a wired sample rover. Changing its chassis dropped the steering and engine
 * but left its two sensors behind, which looked like parts on a brand-new rover. Such a leftover becomes blank.
 */
export function dropLeftovers(c: Craft): Craft {
  const leftover = c.parts.length > 0 && !c.nodes.length && c.parts.every((p) => p.type === 'prox' && (p.id === 'pl' || p.id === 'pr'));
  return leftover ? { ...c, parts: [], wires: [] } : c;
}

function load(): Saved {
  const fresh = (): Saved => {
    const c = emptyCraft(uid(), FIRST);
    return { crafts: [c], current: c.id, records: {}, lastTrack: 'oval', sound: { on: true, music: 0.6, fx: 0.8 } };
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const s = { ...fresh(), ...JSON.parse(raw) } as Saved;
    if (!Array.isArray(s.crafts) || !s.crafts.length) return fresh();
    s.crafts = s.crafts.map(upgrade).map(dropLeftovers);
    if (!s.crafts.some((c) => c.id === s.current)) s.current = s.crafts[0].id;
    return s;
  } catch {
    return fresh();
  }
}

let state: Saved = load();
let persistFailed = false;
const subs = new Set<() => void>();
const undoStack: Craft[] = [];
const redoStack: Craft[] = [];
let lastKey = '';
let lastAt = 0;

function commit(next: Partial<Saved>) {
  state = { ...state, ...next };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    persistFailed = false;
  } catch {
    persistFailed = true;
  }
  subs.forEach((f) => f());
}

export const getState = () => state;
export const saveFailed = () => persistFailed;
export const currentCraft = () => state.crafts.find((c) => c.id === state.current)!;

export function useStore(): Saved {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    return () => void subs.delete(f);
  }, []);
  return state;
}

const putCraft = (c: Craft) => commit({ crafts: state.crafts.map((o) => (o.id === c.id ? c : o)) });

/**
 * Edit the current craft. Consecutive edits sharing a `key` (dragging, sliders,
 * typing) collapse into a single undo step.
 */
export function editCraft(fn: (c: Craft) => void, key = '') {
  const before = currentCraft();
  const next = structuredClone(before);
  fn(next);
  const now = Date.now();
  if (!key || key !== lastKey || now - lastAt > 900) {
    undoStack.push(before);
    if (undoStack.length > 80) undoStack.shift();
  }
  lastKey = key;
  lastAt = now;
  redoStack.length = 0;
  putCraft(next);
}

const travel = (from: Craft[], to: Craft[]) => {
  const c = from.pop();
  if (!c) return;
  to.push(currentCraft());
  lastKey = '';
  putCraft(c);
};
export const undo = () => travel(undoStack, redoStack);
export const redo = () => travel(redoStack, undoStack);
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;

function select(id: string, extra: Partial<Saved> = {}) {
  undoStack.length = redoStack.length = 0;
  lastKey = '';
  commit({ ...extra, current: id });
}

export const loadCraft = (id: string) => select(id);

export function freeName(base: string): string {
  const names = new Set(state.crafts.map((c) => c.name));
  if (!names.has(base)) return base;
  let n = 2;
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

const addCraft = (c: Craft) => select(c.id, { crafts: [...state.crafts, c] });

export const isBlank = (c: Craft) => !c.parts.length && !c.nodes.length;
export const newCraft = () => addCraft(emptyCraft(uid(), freeName('Rover Baru')));

export function copyCraft(src: Craft) {
  addCraft({ ...structuredClone(src), id: uid(), name: freeName(`${src.name} salinan`) });
}

export function deleteCraft(id: string) {
  let crafts = state.crafts.filter((c) => c.id !== id);
  if (!crafts.length) crafts = [emptyCraft(uid(), FIRST)];
  if (id === state.current) select(crafts[0].id, { crafts });
  else commit({ crafts });
}

export const setSound = (s: Partial<Sound>) => commit({ sound: { ...state.sound, ...s } });
/** For code outside the components; they use useStore. */
export const onChange = (f: () => void) => void subs.add(f);
export const setLastTrack = (id: string) => commit({ lastTrack: id });

/** Insert a finished run. Returns its rank (1-10), or null when it did not make the board. */
export function addRecord(trackId: string, craft: Craft, time: number): number | null {
  const { list, rank } = rankInto(state.records[trackId] ?? [], {
    craftId: craft.id, name: craft.name, color: craft.color, time, at: Date.now(),
    bot: isBot(craft.id),
  }, getTrack(trackId).arena);
  if (rank !== null) commit({ records: { ...state.records, [trackId]: list } });
  return rank;
}

/** Lowest time first, or highest score first with `high`. Runs are deterministic, so the same craft with the same time is the same run, not a new record. */
export function rankInto(list: RecordEntry[], e: RecordEntry, high = false): { list: RecordEntry[]; rank: number | null } {
  const same = list.findIndex((r) => r.craftId === e.craftId && Math.abs(r.time - e.time) < 0.005);
  if (same >= 0) return { list, rank: same + 1 };
  const next = [...list, e].sort((a, b) => (high ? b.time - a.time : a.time - b.time)).slice(0, TOP);
  const at = next.indexOf(e);
  return { list: next, rank: at < 0 ? null : at + 1 };
}

/** Board position for a freshly added part: sensors stack on the left, drives and weapons on the right. */
export function boardSpot(craft: Craft, type: string): { bx: number; by: number } {
  const left = PARTS[type].group === 'sensor';
  const same = craft.parts.filter((p) => (PARTS[p.type].group === 'sensor') === left);
  const nodesRight = craft.nodes.reduce((m, n) => Math.max(m, n.bx + 296), 326);
  const bx = same[0]?.bx ?? (left ? 30 : Math.max(560, nodesRight));
  const by = same.reduce((m: number, p: Block) => Math.max(m, p.by + blockHeight(p.type) + 26), 30);
  return { bx, by };
}

export const fmtRecord = (trackId: string, v: number) => (getTrack(trackId).arena ? `${v} poin` : fmtTime(v));

export const fmtTime = (s: number) => {
  const m = Math.floor(s / 60);
  const r = (s - m * 60).toFixed(2).padStart(5, '0');
  return `${m}:${r}`;
};
