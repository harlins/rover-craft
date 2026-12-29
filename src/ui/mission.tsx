import { useEffect, useState } from 'preact/hooks';
import { BOTS } from '../sim/bots';
import { missing } from '../sim/craft';
import { TRACKS, type MissionType } from '../sim/track';
import type { RaceSetup, Show } from '../game/race';
import { currentCraft, fmtTime, getState, loadCraft, type RecordEntry } from '../game/store';
import type { Stage } from '../render/stage';
import { THEMES } from '../render/track3d';
import type { Screen } from './app';
import { TrackMap } from './bits';

const TYPES: { id: MissionType | 'combat'; name: string; desc: string }[] = [
  { id: 'race', name: 'Race', desc: 'Selesaikan semua lap secepat mungkin.' },
  { id: 'stop', name: 'Rem di Garis', desc: 'Lewati garis finis, lalu berhenti sebelum menyentuh batas.' },
  { id: 'combat', name: 'Tempur', desc: 'Radar, laser, dan misil. Belum tersedia.' },
];

export function Leaderboard({ list, mark }: { list: RecordEntry[]; mark?: number | null }) {
  if (!list.length) return <p class="note">Belum ada rekor. Rover pertama yang finis langsung di puncak.</p>;
  return (
    <ol class="top10">
      {list.map((r, i) => (
        <li key={`${r.craftId}${r.time}`} class={mark === i + 1 ? 'mark' : ''}>
          <b>{i + 1}</b><i style={{ background: r.color }} /><span>{r.name}{r.bot && <small>bot</small>}</span><time>{fmtTime(r.time)}</time>
        </li>
      ))}
    </ol>
  );
}

export function Mission({ stage, go, start }: { stage: Stage; go: (s: Screen) => void; start: (s: RaceSetup) => void }) {
  const saved = getState();
  const craft = currentCraft();
  const [type, setType] = useState<MissionType>(TRACKS.find((t) => t.id === saved.lastTrack)?.mission ?? 'race');
  const [picked, setPicked] = useState(saved.lastTrack);
  const [bots, setBots] = useState<string[]>([BOTS[0].craft.id]);
  const [show, setShow] = useState<Show>('turns');
  const maps = TRACKS.filter((t) => t.mission === type);
  const track = maps.find((t) => t.id === picked) ?? maps[0];
  const need = missing(craft);

  useEffect(() => { stage.showGarage(); stage.setCraft(craft); }, []);

  const toggle = (id: string) => setBots((b) => (b.includes(id) ? b.filter((x) => x !== id) : b.length < 3 ? [...b, id] : b));
  const setup = (practice: boolean): RaceSetup => ({
    trackId: track.id, practice, show, bots: BOTS.filter((b) => bots.includes(b.craft.id)).map((b) => b.craft),
  });

  return (
    <main class="mission">
      <header class="bar">
        <button class="plain" onClick={() => go({ id: 'menu' })}>Menu</button>
        <h1>Mission</h1>
        <label class="pick">Rover
          <select id="mission-craft" value={craft.id} onChange={(e) => loadCraft(e.currentTarget.value)}>
            {saved.crafts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <button class="plain" onClick={() => go({ id: 'build', step: 2 })}>Ubah rover</button>
      </header>

      <div class="kinds" role="tablist">
        {TYPES.map((t) => (
          <button key={t.id} role="tab" aria-selected={type === t.id} disabled={t.id === 'combat'} onClick={() => t.id !== 'combat' && setType(t.id)}>
            <b>{t.name}</b><small>{t.desc}</small>
          </button>
        ))}
      </div>

      <div class="cols">
        <section class="maps" aria-label="Pilih map">
          {maps.map((t) => {
            const best = saved.records[t.id]?.[0];
            return (
              <button key={t.id} aria-pressed={t.id === track.id} style={{ '--ground': THEMES[t.theme].ground }} onClick={() => setPicked(t.id)}>
                <TrackMap def={t} />
                <span><b>{t.name}</b><em class={t.level.toLowerCase()}>{t.level}</em></span>
                <small>{best ? `Rekor ${fmtTime(best.time)}, ${best.name}` : 'Belum ada rekor'}</small>
              </button>
            );
          })}
        </section>

        <aside class="go">
          <h2>{track.name}</h2>
          <p>{track.desc}</p>
          <h3>Lawan <small>pilih 1 sampai 3 bot</small></h3>
          <ul class="bots">
            {BOTS.map((b) => (
              <li key={b.craft.id}>
                <label><input id={b.craft.id} type="checkbox" checked={bots.includes(b.craft.id)} disabled={!bots.includes(b.craft.id) && bots.length >= 3} onChange={() => toggle(b.craft.id)} />
                  <i style={{ background: b.craft.color }} /><span><b>{b.craft.name}</b><small>{b.level}</small></span></label>
              </li>
            ))}
          </ul>
          <div class="seg" role="group" aria-label="Cara main">
            <button aria-pressed={show === 'turns'} onClick={() => setShow('turns')}>Gantian</button>
            <button aria-pressed={show === 'together'} onClick={() => setShow('together')}>Bareng</button>
          </div>
          {need.length > 0 && <p class="toast bad">{craft.name} masih butuh {need.join(' dan ')}. <button class="plain" onClick={() => go({ id: 'build', step: 2 })}>Pasang</button></p>}
          <div class="actions">
            <button class="brick red big" disabled={need.length > 0 || !bots.length} onClick={() => start(setup(false))}>Mulai</button>
            <button class="brick white" disabled={need.length > 0} onClick={() => start(setup(true))}>Practice</button>
          </div>
          <h3>Top 10</h3>
          <Leaderboard list={saved.records[track.id] ?? []} />
        </aside>
      </div>
    </main>
  );
}
