import { mixer } from '../audio/mixer';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ALL_BOTS } from '../sim/bots';
import { CHASSIS_SIZES, CHASSIS_TYPES, partList, PARTS } from '../sim/catalog';
import { footprint, loadOf, missing, partAt, placeError, prune, slotFull, stats, uid } from '../sim/craft';
import type { ChassisSize, ChassisType, Craft } from '../sim/types';
import type { RaceSetup } from '../game/race';
import {
  boardSpot, canRedo, canUndo, copyCraft, currentCraft, deleteCraft, editCraft, getState, isBlank, loadCraft, newCraft, redo, saveFailed, undo,
} from '../game/store';
import type { Stage } from '../render/stage';
import { partThumbs } from '../render/thumbs';
import type { Screen } from './app';
import { Dialog, Studs } from './bits';
import { craftLine, ShareDialog, Transfer } from './share';
import { blockLabel, Board, NumField, setBind } from './board';

const COLORS = ['#d7263d', '#e4572e', '#f2b705', '#2e9e4f', '#12a5a0', '#0a6ebd', '#7a4fb5', '#e86a9e', '#f2f5f7', '#2b3238'];
const STEPS = ['Chassis', 'Komponen', 'Wiring'] as const;

export function Build({ stage, step, go, start }: { stage: Stage; step: 1 | 2 | 3; go: (s: Screen) => void; start: (s: RaceSetup) => void }) {
  const craft = currentCraft();
  const [shelf, setShelf] = useState(false);
  const need = missing(craft);

  useEffect(() => stage.showGarage(), []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (step === 3 || !(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).closest?.('input,dialog')) return;
      if (e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if (e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [step]);

  return (
    <div class="build">
      <header class="bar">
        <button class="plain" onClick={() => go({ id: 'menu' })}>Menu</button>
        <input id="craft-name" class="name" aria-label="Nama rover" maxLength={24} value={craft.name}
          onInput={(e) => { const v = e.currentTarget.value; editCraft((c) => (c.name = v), 'name'); }}
          onBlur={(e) => { if (!e.currentTarget.value.trim()) editCraft((c) => (c.name = 'Rover Tanpa Nama')); }} />
        <button class="plain" onClick={() => setShelf(true)}>Simpanan ({getState().crafts.length})</button>
        <nav class="steps">
          {STEPS.map((s, i) => (
            <button key={s} aria-current={step === i + 1 ? 'step' : undefined} onClick={() => go({ id: 'build', step: (i + 1) as 1 | 2 | 3 })}><b>{i + 1}</b>{s}</button>
          ))}
        </nav>
        <span class="history">
          <button class="plain" disabled={!canUndo()} onClick={undo}>Undo</button>
          <button class="plain" disabled={!canRedo()} onClick={redo}>Redo</button>
        </span>
        <button class="brick yellow" disabled={need.length > 0} title={need.length ? `Masih butuh ${need.join(', ')}` : ''}
          onClick={() => start({ trackId: getState().lastTrack, practice: true, bots: [], show: 'turns' })}>Uji di practice</button>
      </header>
      {saveFailed() && <p class="toast bad" role="alert">Browser menolak menyimpan. Perubahan hilang kalau tab ditutup.</p>}
      {step === 1 && <ChassisStep stage={stage} craft={craft} next={() => go({ id: 'build', step: 2 })} />}
      {step === 2 && <PartsStep stage={stage} craft={craft} next={() => go({ id: 'build', step: 3 })} />}
      {step === 3 && <Board />}
      {shelf && <Shelf onClose={() => setShelf(false)} />}
    </div>
  );
}

function Shelf({ onClose }: { onClose: () => void }) {
  const { crafts, current } = getState();
  const [ask, setAsk] = useState<string | null>(null);
  const [share, setShare] = useState<Craft | null>(null);
  return (
    <Dialog title="Rover tersimpan" onClose={onClose}>
      <p class="note">Setiap perubahan otomatis tersimpan di browser ini.</p>
      <ul class="shelf">
        {crafts.map((c) => (
          <li key={c.id} class={c.id === current ? 'cur' : ''}>
            <i style={{ background: c.color }} />
            <span><b>{c.name}</b><small>{craftLine(c)}</small></span>
            {ask === c.id ? (
              <><button class="plain" onClick={() => setAsk(null)}>Batal</button><button class="danger" onClick={() => { deleteCraft(c.id); setAsk(null); }}>Ya, hapus</button></>
            ) : (
              <>
                {c.id === current ? <em>Aktif</em> : <button onClick={() => { loadCraft(c.id); onClose(); }}>Muat</button>}
                <button class="plain" onClick={() => copyCraft(c)}>Salin</button>
                {!isBlank(c) && <button class="plain" onClick={() => setShare(c)}>Bagikan</button>}
                <button class="plain" onClick={() => setAsk(c.id)}>Hapus</button>
              </>
            )}
          </li>
        ))}
      </ul>
      <button class="brick yellow" onClick={() => { newCraft(); onClose(); }}>Rover baru</button>
      <Transfer onImport={onClose} />
      {share && <ShareDialog craft={share} onClose={() => setShare(null)} />}
      <h3>Pelajari rover bot</h3>
      <p class="note">Bot dirakit dengan komponen yang sama. Salin, buka wiring-nya, lalu ubah sesukamu.</p>
      <ul class="shelf">
        {ALL_BOTS.map((b) => (
          <li key={b.craft.id}>
            <i style={{ background: b.craft.color }} />
            <span><b>{b.craft.name}</b><small>{b.how}</small></span>
            <button onClick={() => { copyCraft(b.craft); onClose(); }}>Salin</button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

function StatBars({ craft }: { craft: Craft }) {
  const s = stats(craft);
  const load = loadOf(craft);
  const max = CHASSIS_SIZES[craft.chassis.size].load;
  const rows: [string, number, string][] = [
    ['Top speed', s.topSpeed / 30, `${s.topSpeed.toFixed(0)} m/s`],
    ['Akselerasi', s.accel / 10, `${s.accel.toFixed(1)} m/s²`],
    ['Grip', s.grip / 1.3, `${s.grip.toFixed(2)} g`],
    ['Muatan', load / max, `${load} / ${max} kg`],
  ];
  return (
    <dl class="stats">
      {rows.map(([k, v, t]) => (
        <div key={k}><dt>{k}</dt><dd>{t}</dd><span><i style={{ width: `${Math.min(100, v * 100)}%` }} /></span></div>
      ))}
      <p>Berat total {s.mass.toFixed(0)} kg, HP {CHASSIS_SIZES[craft.chassis.size].hp}</p>
    </dl>
  );
}

/** Drag for a rough value, type for an exact one, or read it from a variable. */
function Slider(p: {
  id: string; label: string; span: { min: number; max: number; step: number; unit: string }; value: number; bound?: number;
  quick?: number[]; note?: string; onValue: (v: number) => void; onBind: (k: number | undefined) => void;
}) {
  return (
    <div class="slider">
      <div class="inline"><label for={p.id}>{p.label}</label><NumField id={p.id} value={p.value} bound={p.bound} {...p.span} onValue={p.onValue} onBind={p.onBind} /></div>
      {p.bound === undefined && <>
        <input type="range" aria-label={p.label} min={p.span.min} max={p.span.max} step={p.span.step} value={p.value} onInput={(e) => p.onValue(e.currentTarget.valueAsNumber)} />
        {p.quick && <div class="quick">{p.quick.map((a) => <button key={a} aria-pressed={p.value === a} onClick={() => p.onValue(a)}>{a}°</button>)}</div>}
      </>}
      {p.note && <small>{p.note}</small>}
    </div>
  );
}

function useInset(stage: Stage, left: number, right: number) {
  useEffect(() => {
    const f = () => (innerWidth > 800 ? stage.setInset(left, right) : stage.setInset(0, 0, innerHeight * 0.4 - 62));
    f();
    addEventListener('resize', f);
    return () => { removeEventListener('resize', f); stage.setInset(0, 0); };
  }, [left, right]);
}

/** Width of the model column on screens wide enough to show library, deck and model at once; otherwise 0. */
function useSide(): number {
  const get = () => (innerWidth >= 1100 ? Math.round(Math.max(340, Math.min(540, innerWidth * 0.29))) : 0);
  const [side, setSide] = useState(get);
  useEffect(() => {
    const f = () => setSide(get());
    addEventListener('resize', f);
    return () => removeEventListener('resize', f);
  }, []);
  return side;
}

function ChassisStep({ stage, craft, next }: { stage: Stage; craft: Craft; next: () => void }) {
  const [note, setNote] = useState('');
  useInset(stage, 400, 0);
  useEffect(() => { stage.showGarage(); }, []);
  useEffect(() => stage.setCraft(craft, { spin: true }), [craft]);
  const change = (type: ChassisType, size: ChassisSize) => {
    let gone = 0;
    editCraft((c) => { c.chassis = { type, size }; gone = prune(c); });
    setNote(gone ? `${gone} komponen dilepas karena tidak cocok. Undo untuk mengembalikan.` : '');
  };
  return (
    <aside class="panel left wide">
      <h2><b>1</b>Pilih chassis{!isBlank(craft) && <button class="new" onClick={() => { newCraft(); setNote('Rover baru dibuat. Rover sebelumnya ada di Simpanan.'); }}>Rover baru</button>}</h2>
      <div class="types">
        {(Object.keys(CHASSIS_TYPES) as ChassisType[]).map((t) => (
          <button key={t} aria-pressed={craft.chassis.type === t} onClick={() => change(t, craft.chassis.size)}>
            <b>{CHASSIS_TYPES[t].name}</b><small>{CHASSIS_TYPES[t].desc}</small>
          </button>
        ))}
      </div>
      <h3>Ukuran</h3>
      <div class="sizes">
        {(Object.keys(CHASSIS_SIZES) as ChassisSize[]).map((s) => {
          const g = CHASSIS_SIZES[s];
          return (
            <button key={s} aria-pressed={craft.chassis.size === s} onClick={() => change(craft.chassis.type, s)}>
              <Studs w={g.w} h={g.h} /><b>{g.name}</b><small>{g.w}×{g.h} stud</small><small>muat {g.load} kg</small>
            </button>
          );
        })}
      </div>
      <h3>Warna</h3>
      <div class="colors">
        {COLORS.map((c) => <button key={c} aria-label={`Warna ${c}`} aria-pressed={craft.color === c} style={{ background: c }} onClick={() => editCraft((q) => (q.color = c))} />)}
      </div>
      {note && <p class="toast">{note}</p>}
      <StatBars craft={craft} />
      <button onClick={() => mixer.rev(craft)}>Dengar mesinnya</button>
      <button class="brick yellow" onClick={next}>Lanjut pasang komponen</button>
    </aside>
  );
}

function PartsStep({ stage, craft, next }: { stage: Stage; craft: Craft; next: () => void }) {
  const [tool, setTool] = useState<string | null>(null);
  const [rot, setRot] = useState<0 | 1>(0);
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [top, setTop] = useState(true);
  const thumbs = partThumbs();
  const need = missing(craft);
  const part = craft.parts.find((p) => p.id === sel);
  const ref = useRef({ craft, tool, rot, sel });
  ref.current = { craft, tool, rot, sel };
  const side = useSide();
  const split = side > 0;
  const model = useRef<HTMLDivElement>(null);
  useInset(stage, 330, split ? side + 14 : 300);

  useEffect(() => stage.setCraft(craft, { selected: sel, beams: true }), [craft, sel]);
  useEffect(() => stage.topView(top || split), [top, split, side, craft.id]);
  useEffect(() => (split ? stage.attachModel(model.current!) : undefined), [split]);
  useEffect(() => stage.frameModel(), [craft.id]);

  const cellFor = (type: string, r: 0 | 1, cx: number, cy: number) => {
    const c = stage.pickCell(ref.current.craft, cx, cy);
    if (!c) return null;
    const f = footprint(type, r);
    const g = CHASSIS_SIZES[ref.current.craft.chassis.size];
    if (c.x < -1.5 || c.y < -1.5 || c.x > g.w + 1.5 || c.y > g.h + 1.5) return null;
    const snap = (v: number, size: number, max: number) => Math.max(0, Math.min(max - size, Math.round(v - size / 2)));
    return { x: snap(c.x, f.w, g.w), y: snap(c.y, f.h, g.h) };
  };

  const place = (type: string, x: number, y: number, r: 0 | 1) => {
    const now = ref.current.craft;
    const err = placeError(now, type, x, y, r);
    if (err) return setMsg(err);
    const id = uid();
    editCraft((c) => {
      const mid = x + footprint(type, r).w / 2 - CHASSIS_SIZES[c.chassis.size].w / 2;
      // Side-mounted sensors start out looking 45° to their own side.
      const cfg: Record<string, number> = type === 'prox' && Math.abs(mid) > 0.4 ? { angle: mid < 0 ? -45 : 45 } : {};
      c.parts.push({ id, type, x, y, rot: r, cfg, inp: {}, ...boardSpot(c, type) });
    });
    setMsg('');
    setSel(id);
    setTool(null);
    stage.setGhost(now, null);
  };

  const remove = () => {
    const id = ref.current.sel;
    if (!id) return;
    editCraft((c) => {
      c.parts = c.parts.filter((p) => p.id !== id);
      c.wires = c.wires.filter((w) => w.from[0] !== id && w.to[0] !== id);
    });
    setSel(null);
  };

  const rotate = () => {
    const { tool: t, craft: c, sel: s } = ref.current;
    if (t) return setRot((r) => (r ? 0 : 1));
    const p = c.parts.find((q) => q.id === s);
    if (!p) return;
    const r = p.rot ? 0 : 1;
    const f = footprint(p.type, r);
    const g = CHASSIS_SIZES[c.chassis.size];
    const x = Math.min(p.x, g.w - f.w);
    const y = Math.min(p.y, g.h - f.h);
    const err = placeError(c, p.type, x, y, r, p.id);
    setMsg(err ?? '');
    if (!err) editCraft((q) => Object.assign(q.parts.find((k) => k.id === p.id)!, { rot: r, x, y }));
  };

  useEffect(() => {
    const cv = stage.canvas;
    let moving: { id: string; dx: number; dy: number } | null = null;
    let down = { x: 0, y: 0 };
    const over = (e: PointerEvent) => {
      const { craft: c, tool: t, rot: r } = ref.current;
      if (moving) {
        const p = c.parts.find((q) => q.id === moving!.id);
        const at = p && cellFor(p.type, p.rot, e.clientX, e.clientY);
        if (p && at && (at.x !== p.x || at.y !== p.y) && !placeError(c, p.type, at.x, at.y, p.rot, p.id))
          editCraft((q) => Object.assign(q.parts.find((k) => k.id === p.id)!, at), `drag${p.id}`);
        return;
      }
      if (!t) {
        cv.style.cursor = stage.pickPart(e.clientX, e.clientY) ? 'grab' : '';
        return;
      }
      const at = cellFor(t, r, e.clientX, e.clientY);
      stage.setGhost(c, at && { type: t, rot: r, ...at, ok: !placeError(c, t, at.x, at.y, r) });
    };
    const press = (e: PointerEvent) => {
      if (e.button !== 0) return;
      down = { x: e.clientX, y: e.clientY };
      const { craft: c, tool: t } = ref.current;
      if (t) return;
      let id = stage.pickPart(e.clientX, e.clientY);
      if (!id) {
        const cell = stage.pickCell(c, e.clientX, e.clientY);
        id = (cell && partAt(c, Math.floor(cell.x), Math.floor(cell.y))?.id) ?? null;
      }
      setSel(id);
      setMsg('');
      if (id) {
        moving = { id, dx: 0, dy: 0 };
        stage.controls.enabled = false;
      }
    };
    const release = (e: PointerEvent) => {
      const wasClick = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6;
      stage.controls.enabled = true;
      moving = null;
      const { tool: t, rot: r } = ref.current;
      if (t && wasClick && e.target === cv) {
        const at = cellFor(t, r, e.clientX, e.clientY);
        if (at) place(t, at.x, at.y, r);
      }
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input,select,dialog')) return;
      if (e.key === 'Escape') { setTool(null); setSel(null); stage.setGhost(ref.current.craft, null); }
      if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) rotate();
      if (e.key === 'Delete' || e.key === 'Backspace') remove();
    };
    // Capture phase: decide whether a part was grabbed before OrbitControls sees the event.
    cv.addEventListener('pointerdown', press, true);
    addEventListener('pointermove', over);
    addEventListener('pointerup', release);
    addEventListener('keydown', key);
    return () => {
      cv.removeEventListener('pointerdown', press, true);
      removeEventListener('pointermove', over);
      removeEventListener('pointerup', release);
      removeEventListener('keydown', key);
      cv.style.cursor = '';
      stage.setGhost(ref.current.craft, null);
      stage.controls.enabled = true;
    };
  }, []);

  const fits = partList.filter((d) => !d.chassis || d.chassis.includes(craft.chassis.type));
  const load = loadOf(craft);
  const max = CHASSIS_SIZES[craft.chassis.size].load;

  return (
    <>
      <aside class="panel left">
        <h2><b>2</b>Pasang komponen</h2>
        <p class={`need ${need.length ? '' : 'ok'}`}>{need.length ? `Masih butuh ${need.join(' dan ')}.` : 'Siap jalan. Tambah sensor lalu lanjut ke wiring.'}</p>
        {(['drive', 'sensor', 'weapon'] as const).map((g) => (
          <section key={g}>
            <h3>{{ drive: 'Penggerak', sensor: 'Sensor', weapon: 'Senjata' }[g]}</h3>
            <ul class="palette">
              {fits.filter((d) => d.group === g).map((d) => {
                const full = slotFull(craft, d);
                return (
                  <li key={d.id}>
                    <button aria-pressed={tool === d.id} disabled={full} title={full ? `Maksimal ${d.max}` : d.desc}
                      onClick={() => { setSel(null); setRot(0); setMsg(''); setTool(tool === d.id ? null : d.id); }}>
                      <img src={thumbs[d.id]} alt="" /><span><b>{d.name}</b><small>{d.desc}</small></span>
                      <span class="spec"><Studs w={d.w} h={d.h} /><small>{d.mass} kg</small></span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </aside>

      {split ? (
        <div class="model3d" ref={model} style={{ width: `${side}px` }} aria-label="Model 3D, geser untuk memutar">
          <span>Model 3D</span>
          <button onClick={() => stage.frameModel()}>Reset sudut</button>
        </div>
      ) : (
        <div class="viewmode">
          <button aria-pressed={top} onClick={() => setTop(true)}>Dari atas</button>
          <button aria-pressed={!top} onClick={() => setTop(false)}>3D</button>
        </div>
      )}
      <p class="under" role="status" style={split ? { left: `calc(50% + ${(330 - side - 14) / 2}px)` } : undefined}>
        {msg ? <b class="bad">{msg}</b> : tool ? <>Klik di chassis untuk memasang <b>{PARTS[tool].name}</b>. Tekan R untuk memutar, Esc untuk batal.</> : <>Muatan {load} dari {max} kg. Geser komponen untuk memindahkan.</>}
      </p>

      <aside class={`panel right ${split ? 'below' : ''}`} style={split ? { width: `${side}px` } : undefined}>
        {part ? (
          <>
            <h2>{blockLabel(craft, part)}</h2>
            <p>{PARTS[part.type].desc}</p>
            {PARTS[part.type].fields.map((f) => (
              <Slider key={f.key} id={`p-${f.key}`} label={f.label} span={{ min: f.min, max: f.max, step: f.step, unit: f.unit ?? '' }} value={part.cfg[f.key] ?? f.default} bound={part.bind?.[`cfg:${f.key}`]}
                onValue={(x) => editCraft((c) => (c.parts.find((p) => p.id === part.id)!.cfg[f.key] = x), `c${part.id}${f.key}`)} onBind={(k) => setBind(part.id, `cfg:${f.key}`, k)}
                quick={f.key === 'angle' ? [-90, -45, 0, 45, 90] : undefined} note={f.key === 'angle' ? '0° ke depan, minus ke kiri, plus ke kanan.' : undefined} />
            ))}
            {PARTS[part.type].inputs.filter((p) => p.kind === 'number' && !craft.wires.some((w) => w.to[0] === part.id && w.to[1] === p.id)).map((p) => {
              const own = { id: `pi-${p.id}`, value: part.inp[p.id] ?? p.default ?? 0, bound: part.bind?.[p.id],
                onValue: (x: number) => editCraft((c) => (c.parts.find((q) => q.id === part.id)!.inp[p.id] = x), `i${part.id}${p.id}`), onBind: (k: number | undefined) => setBind(part.id, p.id, k) };
              return p.span ? <Slider key={p.id} label={p.label} span={p.span} {...own} /> : (
                <div class="inline" key={p.id}><label for={own.id}>{p.label}</label><NumField {...own} /></div>
              );
            })}
            <div class="actions">
              {PARTS[part.type].w !== PARTS[part.type].h && <button onClick={rotate}>Putar (R)</button>}
              <button class="danger" onClick={remove}>Lepas</button>
            </div>
          </>
        ) : (
          <>
            <h2>{craft.name}</h2>
            <StatBars craft={craft} />
          </>
        )}
        <button class="brick yellow" onClick={next}>Lanjut ke wiring</button>
      </aside>
    </>
  );
}
