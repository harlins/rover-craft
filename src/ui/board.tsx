import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { blockHeight, HEAD_H, ROW_H } from '../sim/bots';
import { blockDef, logicList, LOGIC, PARTS } from '../sim/catalog';
import { footprint, pruneWires, uid } from '../sim/craft';
import type { Run } from '../sim/run';
import type { Block, Craft, FieldDef, PortDef, Wire } from '../sim/types';
import { currentCraft, editCraft, redo, undo } from '../game/store';
import { partThumbs } from '../render/thumbs';
import { CHASSIS_SIZES } from '../sim/catalog';

const W = 216;
const VARS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const GLYPH: Record<string, string> = {
  timer: 'T', delay: 'D', hold: 'H', const: '12', add: '+', sub: '−', mul: '×', div: '÷', min: 'min', max: 'max', abs: '|a|',
  clamp: '[ ]', random: '?', compare: '< >', and: '&', or: 'or', not: '!', if: 'if', latch: 'on', var: 'x', memory: 'M', counter: '#',
};
const GROUPS: [string, string][] = [['waktu', 'Waktu'], ['math', 'Hitung'], ['logika', 'Logika']];

type End = { block: string; port: string; dir: 'in' | 'out' };
type Row = { kind: 'out' | 'in'; port: PortDef } | { kind: 'field'; field: FieldDef };

export function blockLabel(craft: Craft, b: Block): string {
  const def = blockDef(b.type);
  const same = [...craft.parts, ...craft.nodes].filter((q) => q.type === b.type);
  let s = def.name.replace(' sensor', '');
  if (b.type === 'prox' || b.type === 'sonar') {
    const a = b.cfg.angle ?? 0;
    s += a === 0 ? ' depan' : Math.abs(a) === 180 ? ' belakang' : ` ${Math.abs(a)}° ${a < 0 ? 'kiri' : 'kanan'}`;
    if (same.filter((q) => (q.cfg.angle ?? 0) === a).length < 2) return s;
  }
  return same.length > 1 ? `${s} #${same.indexOf(b) + 1}` : s;
}

/** Collapsed blocks only list the ports that carry a wire. */
function rowsOf(b: Block, craft: Craft, small: boolean): Row[] {
  const def = blockDef(b.type);
  const used = (port: string, dir: 'from' | 'to') => craft.wires.some((w) => w[dir][0] === b.id && w[dir][1] === port);
  return [
    ...def.outputs.filter((p) => !small || used(p.id, 'from')).map((port): Row => ({ kind: 'out', port })),
    ...def.inputs.filter((p) => !small || used(p.id, 'to')).map((port): Row => ({ kind: 'in', port })),
    ...(small ? [] : def.fields.map((field): Row => ({ kind: 'field', field }))),
  ];
}

const fmt = (v: number) => (Math.abs(v) >= 100 || Number.isInteger(v) ? v.toFixed(0) : v.toFixed(1));

/** Number box that can also be pointed at a variable. */
export function NumField(p: {
  id: string; value: number; bound?: number; min?: number; max?: number; step?: number; unit?: string;
  onValue: (v: number) => void; onBind: (k: number | undefined) => void;
}) {
  return (
    <span class={`numfield ${p.bound !== undefined ? 'bound' : ''}`}>
      {p.bound !== undefined ? <b title="Dibaca dari variabel">{VARS[p.bound]}</b> : (
        <input id={p.id} type="number" value={p.value} min={p.min} max={p.max} step={p.step ?? 'any'}
          onChange={(e) => {
            const v = e.currentTarget.valueAsNumber;
            const ok = Number.isFinite(v) ? Math.max(p.min ?? -1e6, Math.min(p.max ?? 1e6, v)) : p.value;
            e.currentTarget.value = String(ok);
            p.onValue(ok);
          }} />
      )}
      {p.unit && p.bound === undefined && <i>{p.unit}</i>}
      <select aria-label="Sumber nilai: angka atau variabel" title="Pakai angka atau variabel" value={p.bound === undefined ? '' : String(p.bound)}
        onChange={(e) => p.onBind(e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))}>
        <option value="">Angka</option>
        {VARS.map((v, i) => <option key={v} value={i}>Variabel {v}</option>)}
      </select>
    </span>
  );
}

const editBlock = (id: string, fn: (b: Block) => void, key?: string) =>
  editCraft((c) => fn([...c.parts, ...c.nodes].find((b) => b.id === id)!), key);

export const setBind = (id: string, slot: string, k: number | undefined) =>
  editBlock(id, (b) => {
    b.bind = { ...b.bind };
    if (k === undefined) delete b.bind[slot];
    else b.bind[slot] = k;
  });

export function Board({ run, dock }: { run?: Run | null; dock?: boolean }) {
  const craft = currentCraft();
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 20, y: 10, k: 1 });
  const [sel, showSel] = useState<{ block?: string; wire?: number }>({});
  /** Mirrors `sel`, so Delete acts on what was just clicked even before a re-render. */
  const picked = useRef(sel);
  const setSel = (s: typeof sel) => { picked.current = s; showSel(s); };
  const [drag, showDrag] = useState<(End & { x: number; y: number }) | null>(null);
  /** The wire in hand. A ref, because pointer events can arrive before the next render. */
  const held = useRef<(End & { x: number; y: number; sx: number; sy: number }) | null>(null);
  const setDrag = (d: typeof held.current) => { held.current = d; showDrag(d); };
  const [choose, setChoose] = useState<{ end: End; block: string; x: number; y: number } | null>(null);
  const [small, setSmall] = useState<Set<string>>(new Set());
  const [group, setGroup] = useState('waktu');
  const [, live] = useState(0);
  const thumbs = partThumbs();
  const all: Block[] = [...craft.parts, ...craft.nodes];
  const byId = new Map(all.map((b) => [b.id, b]));
  const rows = new Map(all.map((b) => [b.id, rowsOf(b, craft, small.has(b.id))]));

  useEffect(() => {
    if (!run) return;
    const h = setInterval(() => live((n) => n + 1), 90);
    return () => clearInterval(h);
  }, [run]);

  const fit = () => {
    const r = box.current!.getBoundingClientRect();
    if (!all.length || !r.width) return;
    const [top, bottom] = dock ? [14, 18] : [62, 74]; // room for the toolbar and the hint
    const x0 = Math.min(...all.map((b) => b.bx));
    const y0 = Math.min(...all.map((b) => b.by));
    const x1 = Math.max(...all.map((b) => b.bx + W));
    const y1 = Math.max(...all.map((b) => b.by + HEAD_H + rows.get(b.id)!.length * ROW_H + 8));
    const k = Math.max(0.35, Math.min(1.1, (r.width - 50) / (x1 - x0), (r.height - top - bottom) / (y1 - y0)));
    setView({ k, x: (r.width - (x1 - x0) * k) / 2 - x0 * k, y: top + (r.height - top - bottom - (y1 - y0) * k) / 2 - y0 * k });
  };
  useLayoutEffect(fit, [craft.id, dock]);

  const zoom = (f: number, cx?: number, cy?: number) =>
    setView((v) => {
      const r = box.current!.getBoundingClientRect();
      const px = cx === undefined ? r.width / 2 : cx - r.left;
      const py = cy === undefined ? r.height / 2 : cy - r.top;
      const k = Math.max(0.3, Math.min(1.8, v.k * f));
      return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
    });

  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.0013), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const toBoard = (cx: number, cy: number) => {
    const r = box.current!.getBoundingClientRect();
    return { x: (cx - r.left - view.x) / view.k, y: (cy - r.top - view.y) / view.k };
  };

  const removeSel = () => {
    const { wire, block } = picked.current;
    if (wire !== undefined) editCraft((c) => void c.wires.splice(wire, 1));
    else if (block && currentCraft().nodes.some((n) => n.id === block))
      editCraft((c) => { c.nodes = c.nodes.filter((n) => n.id !== block); pruneWires(c); });
    else return;
    setSel({});
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.('input,select,textarea,dialog');
      if (e.key === 'Escape') { setDrag(null); setChoose(null); setSel({}); }
      if (typing) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const connect = (a: End, b: End) => {
    const [from, to] = a.dir === 'out' ? [a, b] : [b, a];
    if (from.dir !== 'out' || to.dir !== 'in') return;
    const wire: Wire = { from: [from.block, from.port], to: [to.block, to.port] };
    if (craft.wires.some((w) => String(w.from) === String(wire.from) && String(w.to) === String(wire.to))) return;
    editCraft((c) => void c.wires.push(wire));
  };

  /** Resolve what is under the pointer: an exact port, or a block whose port must be chosen. */
  const dropOn = (end: End, cx: number, cy: number): boolean => {
    const el = document.elementFromPoint(cx, cy);
    const port = el?.closest<HTMLElement>('[data-port]');
    const want = end.dir === 'out' ? 'in' : 'out';
    if (port && port.dataset.dir === want) {
      connect(end, { block: port.dataset.block!, port: port.dataset.port!, dir: want });
      return true;
    }
    const node = el?.closest<HTMLElement>('[data-node]');
    if (!node || node.dataset.node === end.block) return false;
    const def = blockDef(byId.get(node.dataset.node!)!.type);
    const ports = want === 'in' ? def.inputs : def.outputs;
    if (ports.length === 1) connect(end, { block: node.dataset.node!, port: ports[0].id, dir: want });
    else if (ports.length) {
      const r = box.current!.getBoundingClientRect();
      setChoose({ end, block: node.dataset.node!, x: Math.min(cx - r.left, r.width - 190), y: Math.min(cy - r.top, Math.max(8, r.height - 50 - ports.length * 38)) });
    }
    return true;
  };

  const startWire = (e: PointerEvent, end: End) => {
    e.stopPropagation();
    e.preventDefault();
    setChoose(null);
    if (held.current) {
      // second click of click-to-connect
      if (dropOn(held.current, e.clientX, e.clientY)) setDrag(null);
      return;
    }
    setDrag({ ...end, ...toBoard(e.clientX, e.clientY), sx: e.clientX, sy: e.clientY });
  };

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => held.current && setDrag({ ...held.current, ...toBoard(e.clientX, e.clientY) });
    const up = (e: PointerEvent) => {
      const h = held.current;
      // Released where it was pressed = a click: keep the wire in hand for a second click.
      if (!h || Math.hypot(e.clientX - h.sx, e.clientY - h.sy) < 5) return;
      dropOn(h, e.clientX, e.clientY);
      setDrag(null);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    return () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  });

  const panOrDrop = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-node],.choose,button')) return;
    setChoose(null);
    if (held.current) return setDrag(null);
    setSel({});
    const o = { x: e.clientX - view.x, y: e.clientY - view.y };
    const move = (ev: PointerEvent) => setView((v) => ({ ...v, x: ev.clientX - o.x, y: ev.clientY - o.y }));
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  const moveBlock = (e: PointerEvent, b: Block) => {
    if (held.current) { if (dropOn(held.current, e.clientX, e.clientY)) setDrag(null); return; }
    setSel({ block: b.id });
    const o = { x: e.clientX / view.k - b.bx, y: e.clientY / view.k - b.by };
    const move = (ev: PointerEvent) =>
      editBlock(b.id, (q) => {
        q.bx = Math.round((ev.clientX / view.k - o.x) / 10) * 10;
        q.by = Math.round((ev.clientY / view.k - o.y) / 10) * 10;
      }, `move${b.id}`);
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  const add = (type: string) => {
    const r = box.current!.getBoundingClientRect();
    const c = toBoard(r.left + r.width / 2, r.top + r.height / 2);
    const at = { x: Math.round((c.x - W / 2) / 10) * 10, y: Math.round((c.y - blockHeight(type) / 2) / 10) * 10 };
    while (all.some((b) => Math.abs(b.bx - at.x) < 24 && Math.abs(b.by - at.y) < 24)) { at.x += 30; at.y += 30; }
    const id = uid();
    editCraft((q) => void q.nodes.push({ id, type, cfg: {}, inp: {}, bx: at.x, by: at.y }));
    setSel({ block: id });
  };

  const pos = (block: string, port: string, dir: 'in' | 'out') => {
    const b = byId.get(block)!;
    const i = rows.get(block)!.findIndex((r) => r.kind === dir && r.port.id === port);
    return { x: b.bx + (dir === 'out' ? W : 0), y: b.by + HEAD_H + (i < 0 ? 0 : i * ROW_H + ROW_H / 2) };
  };
  const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const d = Math.max(40, Math.min(160, Math.abs(b.x - a.x) * 0.5 + (b.x < a.x ? 60 : 0)));
    return { d: `M${a.x} ${a.y}C${a.x + d} ${a.y} ${b.x - d} ${b.y} ${b.x} ${b.y}`,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      // tangent at t = 0.5 of the bezier
      ang: (Math.atan2(b.y - a.y, b.x - a.x - d) * 180) / Math.PI };
  };
  const outVal = (id: string, port: string) => run?.logic.out[id]?.[port] ?? 0;
  const lit = (id: string, port: string) => !!run && run.t - (run.logic.lastOn[`${id}.${port}`] ?? -9) < 0.18;

  const selBlock = sel.block ? byId.get(sel.block) : undefined;
  const g = CHASSIS_SIZES[craft.chassis.size];

  return (
    <div class={`board ${dock ? 'dock' : ''}`}>
      <aside class="boxes">
        <div class="tabs" role="tablist">
          {GROUPS.map(([id, name]) => <button key={id} role="tab" aria-selected={group === id} onClick={() => setGroup(id)}>{name}</button>)}
        </div>
        <ul>
          {logicList.filter((d) => d.group === group).map((d) => (
            <li key={d.id}>
              <button onClick={() => add(d.id)} title={d.desc}>
                <span class={`glyph ${d.group}`}>{GLYPH[d.id]}</span>
                <span><b>{d.name}</b>{!dock && <small>{d.desc}</small>}</span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <div class={`sheet ${drag ? 'wiring' : ''}`} ref={box} onPointerDown={panOrDrop}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${24 * view.k}px ${24 * view.k}px` }}>
        <div class="layer" style={{ transform: `translate(${view.x}px,${view.y}px) scale(${view.k})` }}>
          <svg class="wires">
            {craft.wires.map((w, i) => {
              const port = blockDef(byId.get(w.from[0])!.type).outputs.find((p) => p.id === w.from[1])!;
              const c = curve(pos(w.from[0], w.from[1], 'out'), pos(w.to[0], w.to[1], 'in'));
              const on = port.kind === 'event' && lit(w.from[0], w.from[1]);
              return (
                <g key={`${w.from}>${w.to}`} class={`wire ${port.kind} ${on ? 'on' : ''} ${sel.wire === i ? 'sel' : ''}`}
                  onPointerDown={(e) => { e.stopPropagation(); setSel({ wire: i }); }}>
                  <path class="hit" d={c.d} />
                  <path class="line" d={c.d} />
                  <path class="arrow" d="M-7 -7L9 0L-7 7Z" transform={`translate(${c.mid.x} ${c.mid.y}) rotate(${c.ang})`} />
                  {run && port.kind === 'number' && <text x={c.mid.x} y={c.mid.y - 13}>{fmt(outVal(w.from[0], w.from[1]))}</text>}
                </g>
              );
            })}
            {drag && (() => {
              const a = pos(drag.block, drag.port, drag.dir);
              return <path class="line temp" d={(drag.dir === 'out' ? curve(a, drag) : curve(drag, a)).d} />;
            })()}
          </svg>
          {all.map((b) => {
            const def = blockDef(b.type);
            const part = PARTS[b.type];
            const mini = small.has(b.id);
            return (
              <section key={b.id} data-node={b.id} class={`node ${part ? part.group : LOGIC[b.type].group} ${sel.block === b.id ? 'sel' : ''}`} style={{ left: `${b.bx}px`, top: `${b.by}px`, width: `${W}px` }}>
                <header onPointerDown={(e) => moveBlock(e, b)} title={def.desc}>
                  {part ? <img src={thumbs[b.type]} alt="" draggable={false} /> : <span class={`glyph ${LOGIC[b.type].group}`}>{GLYPH[b.type]}</span>}
                  <b>{blockLabel(craft, b)}</b>
                  <button class="fold" aria-label={mini ? 'Buka box' : 'Ringkas box'} title={mini ? 'Buka' : 'Ringkas: hanya port berkabel'}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setSmall((s) => { const n = new Set(s); n.has(b.id) ? n.delete(b.id) : n.add(b.id); return n; })}>{mini ? '+' : '–'}</button>
                </header>
                {rows.get(b.id)!.map((r) => {
                  if (r.kind === 'field') {
                    const f = r.field;
                    const v = b.cfg[f.key] ?? f.default;
                    const slot = `cfg:${f.key}`;
                    const set = (x: number) => editBlock(b.id, (q) => (q.cfg[f.key] = x), `f${b.id}${f.key}`);
                    return (
                      <div class="row field" key={slot}>
                        <label for={`${b.id}-${f.key}`}>{f.label}</label>
                        {f.options ? (
                          <select id={`${b.id}-${f.key}`} value={v} onChange={(e) => set(Number(e.currentTarget.value))}>
                            {f.options.map((o, i) => <option key={o} value={i}>{o}</option>)}
                          </select>
                        ) : (
                          <NumField id={`${b.id}-${f.key}`} value={v} bound={b.bind?.[slot]} min={f.min} max={f.max} step={f.step} unit={f.unit}
                            onValue={set} onBind={(k) => setBind(b.id, slot, k)} />
                        )}
                      </div>
                    );
                  }
                  const p = r.port;
                  const dir = r.kind;
                  const wired = craft.wires.some((w) => (dir === 'in' ? w.to : w.from)[0] === b.id && (dir === 'in' ? w.to : w.from)[1] === p.id);
                  const on = p.kind === 'event' && (dir === 'out' ? lit(b.id, p.id) : !!run && run.logic.input(b.id, p.id) > 0);
                  return (
                    <div key={dir + p.id} class={`row ${dir}`}>
                      <span class={`port ${p.kind} ${wired ? 'wired' : ''} ${on ? 'on' : ''}`} data-port={p.id} data-block={b.id} data-dir={dir}
                        role="button" aria-label={`${dir === 'in' ? 'Input' : 'Output'} ${p.label}`}
                        onPointerDown={(e) => startWire(e, { block: b.id, port: p.id, dir })}><i />{p.label}</span>
                      {dir === 'out' && run && p.kind === 'number' && <output>{fmt(outVal(b.id, p.id))}</output>}
                      {dir === 'in' && !wired && p.kind === 'number' && (
                        <NumField id={`${b.id}-${p.id}`} value={b.inp[p.id] ?? p.default ?? 0} bound={b.bind?.[p.id]}
                          onValue={(x) => editBlock(b.id, (q) => (q.inp[p.id] = x), `i${b.id}${p.id}`)} onBind={(k) => setBind(b.id, p.id, k)} />
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>

        {choose && (
          <div class="choose" style={{ left: `${choose.x}px`, top: `${choose.y}px` }}>
            <b>Sambungkan ke</b>
            {(choose.end.dir === 'out' ? blockDef(byId.get(choose.block)!.type).inputs : blockDef(byId.get(choose.block)!.type).outputs).map((p) => (
              <button key={p.id} onClick={() => { connect(choose.end, { block: choose.block, port: p.id, dir: choose.end.dir === 'out' ? 'in' : 'out' }); setChoose(null); }}>{p.label}</button>
            ))}
          </div>
        )}

        <div class="tools">
          <button onClick={() => zoom(1.2)} aria-label="Perbesar">+</button>
          <button onClick={() => zoom(1 / 1.2)} aria-label="Perkecil">−</button>
          <button onClick={fit}>Muat semua</button>
          {(sel.wire !== undefined || (selBlock && !PARTS[selBlock.type])) && <button class="danger" onClick={removeSel}>Hapus {sel.wire !== undefined ? 'kabel' : 'box'}</button>}
        </div>

        {!dock && (
          <figure class="mini" aria-label="Letak komponen di craft">
            <svg viewBox={`-0.4 -1.1 ${g.w + 0.8} ${g.h + 1.5}`}>
              <path d={`M${g.w / 2 - 0.5} -0.35L${g.w / 2} -0.95L${g.w / 2 + 0.5} -0.35Z`} fill="#fff" />
              <rect x="-0.15" y="-0.15" width={g.w + 0.3} height={g.h + 0.3} rx="0.35" fill={craft.color} />
              {craft.parts.map((p) => {
                const f = footprint(p.type, p.rot);
                return <image key={p.id} href={thumbs[p.type]} x={p.x} y={p.y} width={f.w} height={f.h} class={sel.block === p.id ? 'hot' : ''} />;
              })}
              {craft.parts.filter((p) => p.id === sel.block).map((p) => {
                const f = footprint(p.type, p.rot);
                return <rect key="s" x={p.x} y={p.y} width={f.w} height={f.h} fill="none" stroke="#fff" stroke-width="0.12" />;
              })}
            </svg>
          </figure>
        )}
        {!craft.parts.length && <p class="empty">Belum ada komponen untuk disambungkan. Pasang dulu di langkah 2.</p>}
        {selBlock && !dock && <p class="hint"><b>{blockLabel(craft, selBlock)}</b> {blockDef(selBlock.type).desc}</p>}
        {!selBlock && !dock && !!craft.parts.length && <p class="hint">Tarik dari titik output di kanan box ke input di box lain. Input tanpa kabel memakai angka di sebelahnya.</p>}
      </div>
    </div>
  );
}
