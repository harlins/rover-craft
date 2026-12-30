import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { getState, setSound, useStore } from '../game/store';
import type { TrackDef } from '../sim/track';
import { getTrack } from '../sim/track';
import { THEMES } from '../render/track3d';

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <header>
        <h2>{title}</h2>
        <button class="plain" onClick={() => ref.current?.close()}>Tutup</button>
      </header>
      {children}
    </dialog>
  );
}

/** Opens the volume settings. */
export function SoundButton({ class: cls }: { class?: string }) {
  const { sound } = useStore();
  const [open, setOpen] = useState(false);
  const row = (key: 'music' | 'fx', name: string) => (
    <div class="slider">
      <div class="inline"><label for={`vol-${key}`}>{name}</label><span>{Math.round(sound[key] * 100)}%</span></div>
      <input id={`vol-${key}`} type="range" min={0} max={100} step={5} value={sound[key] * 100} disabled={!sound.on}
        onInput={(e) => setSound({ [key]: e.currentTarget.valueAsNumber / 100 })} />
    </div>
  );
  return (
    <>
      <button class={cls} onClick={() => setOpen(true)}>{sound.on ? 'Suara' : 'Suara mati'}</button>
      {open && (
        <Dialog title="Suara" onClose={() => setOpen(false)}>
          <div class="volumes">
            <button class="brick yellow" aria-pressed={!sound.on} onClick={() => setSound({ on: !getState().sound.on })}>{sound.on ? 'Matikan semua suara' : 'Nyalakan suara'}</button>
            {row('music', 'Musik')}
            {row('fx', 'Mesin dan efek')}
            <p class="note keys">Tombol M mematikan atau menyalakan suara kapan saja.</p>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Part footprint drawn as studs, like the parts callout in a building manual. */
export function Studs({ w, h }: { w: number; h: number }) {
  return (
    <svg class="studs" viewBox={`0 0 ${w * 10} ${h * 10}`} width={w * 10} height={h * 10} aria-label={`${w}x${h} stud`}>
      <rect width={w * 10} height={h * 10} rx="1.5" />
      {Array.from({ length: w * h }, (_, i) => <circle key={i} cx={(i % w) * 10 + 5} cy={Math.floor(i / w) * 10 + 5} r="3" />)}
    </svg>
  );
}

const path = (pts: { x: number; y: number }[], close: boolean) =>
  pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('') + (close ? 'Z' : '');

export function trackBox(def: TrackDef) {
  const t = getTrack(def.id);
  const xs = t.center.map((p) => p.x);
  const ys = t.center.map((p) => p.y);
  const pad = t.arena ? 3 : 12;
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return { x, y, w: Math.max(...xs) + pad - x, h: Math.max(...ys) + pad - y };
}

export function TrackMap({ def, dots }: { def: TrackDef; dots?: { x: number; y: number; color: string; big?: boolean }[] }) {
  const t = getTrack(def.id);
  const b = trackBox(def);
  const f = t.finishSeg;
  const marks = dots?.map((d, i) => <circle key={i} cx={d.x} cy={d.y} r={(d.big ? 6 : 4.5) * (t.arena ? 0.4 : 1)} fill={d.color} stroke="#fff" stroke-width={t.arena ? 0.6 : 1.6} />);
  if (t.arena) {
    return (
      <svg class="trackmap" viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} role="img" aria-label={`Bentuk arena ${def.name}`}>
        <path d={path(t.points.map(([x, y]) => ({ x, y })), true)} fill={THEMES[def.theme].road} stroke="#fff" stroke-width="1" />
        {t.boxes.map((o, i) => <rect key={i} x={-o.size / 2} y={-o.size / 2} width={o.size} height={o.size} transform={`translate(${o.x} ${o.y}) rotate(${(o.heading * 180) / Math.PI})`} fill="#f2b705" />)}
        {marks}
      </svg>
    );
  }
  return (
    <svg class="trackmap" viewBox={`${b.x} ${b.y} ${b.w} ${b.h}`} role="img" aria-label={`Bentuk lintasan ${def.name}`}>
      <path d={path(t.center, t.closed)} fill="none" stroke={THEMES[def.theme].road} stroke-width={def.width} stroke-linejoin="round" />
      {!t.closed && <path d={path(t.center.slice(t.finishIdx), false)} fill="none" stroke="#d7263d" stroke-width={def.width} />}
      <path d={`M${f.ax} ${f.ay}L${f.bx} ${f.by}`} stroke="#fff" stroke-width="3.5" />
      {t.boxes.map((o, i) => <circle key={i} cx={o.x} cy={o.y} r="2.2" fill="#f2b705" />)}
      {marks}
    </svg>
  );
}
