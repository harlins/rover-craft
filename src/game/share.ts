import { CHASSIS_SIZES, CHASSIS_TYPES, LOGIC, PARTS } from '../sim/catalog';
import { placeError, uid } from '../sim/craft';
import type { Block, BlockDef, ChassisSize, ChassisType, Craft, Part, Wire } from '../sim/types';

/**
 * Turning rovers into text and back. Codes and backup files come from strangers, so nothing in them is trusted:
 * a craft is rebuilt field by field from known values, and must obey the same rules as one built in the workshop.
 */
export class ShareError extends Error {}

const MAX_CODE = 60_000;
const MAX_JSON = 300_000;
const MAX = { parts: 60, nodes: 200, wires: 800 };
const BROKEN = 'Kodenya rusak atau tidak lengkap. Minta pengirim menyalinnya lagi.';
const NEWER = 'Rover ini memakai komponen yang belum ada di versi game-mu. Perbarui game, lalu coba lagi.';
const ILLEGAL = 'Susunan komponennya tidak mungkin dirakit, jadi rover ini ditolak.';

type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown, max: number): unknown[] => {
  if (!Array.isArray(v) || v.length > max) throw new ShareError(BROKEN);
  return v;
};
const num = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : fallback);

export const cleanName = (v: unknown) => (typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 24) : '') || 'Rover Tanpa Nama';
export const cleanColor = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '#d7263d');
/** Ids become object keys, so names like __proto__ must never get through. */
export const cleanId = (v: unknown): string | null => (typeof v === 'string' && /^[a-z0-9][\w-]{0,31}$/i.test(v) && !(v in {}) ? v : null);

function cleanBlock(raw: unknown, defs: Record<string, BlockDef>, seen: Set<string>): Block {
  if (!isObj(raw)) throw new ShareError(BROKEN);
  const id = cleanId(raw.id);
  if (!id || seen.has(id) || typeof raw.type !== 'string') throw new ShareError(BROKEN);
  if (!Object.hasOwn(defs, raw.type)) throw new ShareError(NEWER);
  seen.add(id);
  const def = defs[raw.type];
  const [cfg, inp, bind] = [raw.cfg, raw.inp, raw.bind].map((v) => (isObj(v) ? v : {}));
  const out: Block = { id, type: raw.type, cfg: {}, inp: {}, bx: Math.round(num(raw.bx, -20000, 20000, 30)), by: Math.round(num(raw.by, -20000, 20000, 30)) };
  const links: Record<string, number> = {};
  const link = (key: string) => {
    const k = Object.hasOwn(bind, key) ? bind[key] : null;
    if (Number.isInteger(k) && (k as number) >= 0 && (k as number) < 8) links[key] = k as number;
  };
  for (const f of def.fields) {
    if (Object.hasOwn(cfg, f.key)) out.cfg[f.key] = num(cfg[f.key], f.min, f.max, f.default);
    link(`cfg:${f.key}`);
  }
  for (const p of def.inputs) {
    if (Object.hasOwn(inp, p.id)) out.inp[p.id] = num(inp[p.id], p.span?.min ?? -1e6, p.span?.max ?? 1e6, p.default ?? 0);
    link(p.id);
  }
  if (Object.keys(links).length) out.bind = links;
  return out;
}

/** Rebuild a craft from untrusted data, or throw a ShareError that says why not. */
export function cleanCraft(raw: unknown): Craft {
  if (!isObj(raw) || !isObj(raw.chassis)) throw new ShareError(BROKEN);
  const { type, size } = raw.chassis;
  if (typeof type !== 'string' || typeof size !== 'string') throw new ShareError(BROKEN);
  if (!Object.hasOwn(CHASSIS_TYPES, type) || !Object.hasOwn(CHASSIS_SIZES, size)) throw new ShareError(NEWER);
  const craft: Craft = {
    id: cleanId(raw.id) ?? uid(), name: cleanName(raw.name), color: cleanColor(raw.color),
    chassis: { type: type as ChassisType, size: size as ChassisSize }, parts: [], nodes: [], wires: [],
  };
  const seen = new Set<string>();
  for (const p of list(raw.parts, MAX.parts)) {
    const b = cleanBlock(p, PARTS, seen);
    const { x, y, rot } = p as Raw;
    if (!Number.isInteger(x) || !Number.isInteger(y) || (rot !== 0 && rot !== 1)) throw new ShareError(BROKEN);
    const part: Part = { ...b, x: x as number, y: y as number, rot };
    if (placeError(craft, part.type, part.x, part.y, part.rot)) throw new ShareError(ILLEGAL);
    craft.parts.push(part);
  }
  craft.nodes = list(raw.nodes, MAX.nodes).map((n) => cleanBlock(n, LOGIC, seen));

  const ports = (dir: 'inputs' | 'outputs') => new Set([...craft.parts, ...craft.nodes].flatMap((b) => (PARTS[b.type] ?? LOGIC[b.type])[dir].map((p) => `${b.id}.${p.id}`)));
  const [ins, outs, had] = [ports('inputs'), ports('outputs'), new Set<string>()];
  for (const w of list(raw.wires, MAX.wires)) {
    if (!isObj(w) || !Array.isArray(w.from) || !Array.isArray(w.to)) throw new ShareError(BROKEN);
    const [from, to] = [w.from, w.to].map((e) => `${e[0]}.${e[1]}`);
    // A port that no longer exists only costs that one wire.
    if (!outs.has(from) || !ins.has(to) || had.has(`${from}>${to}`)) continue;
    had.add(`${from}>${to}`);
    craft.wires.push({ from: from.split('.'), to: to.split('.') } as Wire);
  }
  return craft;
}

// ---------- codes ----------

const toText = (b: Uint8Array) => btoa(Array.from(b, (c) => String.fromCharCode(c)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const toBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Reads a stream, giving up early on anything that unpacks to an absurd size. */
async function drain(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      void reader.cancel().catch(() => {});
      throw new ShareError(BROKEN);
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all;
}
const pipe = (b: Uint8Array, t: CompressionStream | DecompressionStream, limit = Infinity) => drain(new Blob([b as BlobPart]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>), limit);

/** Without ids and key names, so links stay short. R1 is packed; R0 is for browsers that cannot. */
export async function encodeCraft(c: Craft): Promise<string> {
  const blocks = [...c.parts, ...c.nodes];
  const at = new Map(blocks.map((b, i) => [b.id, i]));
  const tail = (b: Block) => [b.cfg, b.inp, b.bind ?? 0, Math.round(b.bx), Math.round(b.by)];
  const json = JSON.stringify([
    c.name, c.color, c.chassis.type, c.chassis.size,
    c.parts.map((p) => [p.type, p.x, p.y, p.rot, ...tail(p)]),
    c.nodes.map((n) => [n.type, ...tail(n)]),
    c.wires.map((w) => [at.get(w.from[0]), w.from[1], at.get(w.to[0]), w.to[1]]),
  ]);
  const bytes = new TextEncoder().encode(json);
  if (typeof CompressionStream === 'undefined') return `R0.${toText(bytes)}`;
  return `R1.${toText(await pipe(bytes, new CompressionStream('deflate-raw')))}`;
}

/** Accepts a bare code, a link, or a chat message that contains either. The craft and all its blocks get new ids. */
export async function decodeCraft(text: string): Promise<Craft> {
  const m = /(?:^|[^\w.-])(R[01])\.([\w-]+)/.exec(text.slice(0, MAX_CODE + 2000));
  if (!m) throw new ShareError(/\bR\d+\.[\w-]{20}/.test(text) ? NEWER : 'Tidak ada kode rover di teks itu. Kode diawali R1.');
  if (m[2].length > MAX_CODE) throw new ShareError(BROKEN);
  let raw: unknown;
  try {
    let bytes = toBytes(m[2]);
    if (m[1] === 'R1') bytes = (await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_JSON)) as typeof bytes;
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new ShareError(BROKEN);
  }
  if (!Array.isArray(raw)) throw new ShareError(BROKEN);
  const [name, color, type, size, parts, nodes, wires] = raw;
  const ids: string[] = [];
  const block = (kind: unknown, [cfg, inp, bind, bx, by]: unknown[]) => {
    ids.push(`b${ids.length}${uid()}`);
    return { id: ids.at(-1), type: kind, cfg, inp, bind, bx, by };
  };
  const row = (v: unknown) => list(v, 9);
  return cleanCraft({
    id: uid(), name, color, chassis: { type, size },
    parts: list(parts, MAX.parts).map(row).map(([t, x, y, rot, ...rest]) => ({ ...block(t, rest), x, y, rot })),
    nodes: list(nodes, MAX.nodes).map(row).map(([t, ...rest]) => block(t, rest)),
    wires: list(wires, MAX.wires).map(row).map(([a, p, b, q]) => ({ from: [ids[a as number], p], to: [ids[b as number], q] })),
  });
}

/** After the #, so the rover never reaches the web server. */
export const linkFor = (code: string) => `${location.origin}${location.pathname}#${code}`;
export const codeInUrl = (): string | null => (/^#R\d+\./.test(location.hash) ? location.hash.slice(1) : null);
export const clearUrl = () => history.replaceState(null, '', location.pathname + location.search);
