import { useEffect, useState } from 'preact/hooks';
import { BOTS, FIGHTERS } from '../sim/bots';
import { PARTS } from '../sim/catalog';
import { missing } from '../sim/craft';
import { MAPS, type MissionType } from '../sim/track';
import type { RaceSetup, Show } from '../game/race';
import { currentCraft, fmtRecord, getState, loadCraft, type RecordEntry } from '../game/store';
import type { Stage } from '../render/stage';
import { THEMES } from '../render/track3d';
import type { Screen } from './app';
import { TrackMap } from './bits';

const TYPES: { id: MissionType; name: string; desc: string }[] = [
  { id: 'race', name: 'Race', desc: 'Selesaikan semua lap secepat mungkin.' },
  { id: 'stop', name: 'Rem di Garis', desc: 'Lewati garis finish, lalu berhenti sebelum menyentuh batas.' },
  { id: 'combat', name: 'Tempur', desc: 'Cari musuh dengan radar, lalu jadi yang terakhir bertahan.' },
];

const MODES: { id: Show; name: string; desc: string }[] = [
  { id: 'solo', name: 'Time trial', desc: 'Sendirian di lintasan, mengejar rekor map ini.' },
  { id: 'turns', name: 'Gantian', desc: 'Satu per satu dengan bot, lalu waktunya dibandingkan.' },
  { id: 'together', name: 'Bareng', desc: 'Jalan bersamaan dengan bot. Lawan tembus pandang dan tidak bisa ditabrak.' },
];

export function Leaderboard({ track, list, mark }: { track: string; list: RecordEntry[]; mark?: number | null }) {
  if (!list.length) return <p class="note">Belum ada rekor. Rover pertama yang berhasil langsung di puncak.</p>;
  return (
    <ol class="top10">
      {list.map((r, i) => (
        <li key={`${r.craftId}${r.time}`} class={mark === i + 1 ? 'mark' : ''}>
          <b>{i + 1}</b><i style={{ background: r.color }} /><span>{r.name}{r.bot && <small>bot</small>}</span><time>{fmtRecord(track, r.time)}</time>
        </li>
      ))}
    </ol>
  );
}

export function Mission({ stage, go, start }: { stage: Stage; go: (s: Screen) => void; start: (s: RaceSetup) => void }) {
  const saved = getState();
  const craft = currentCraft();
  const [type, setType] = useState<MissionType>(MAPS.find((t) => t.id === saved.lastTrack)?.mission ?? 'race');
  const [picked, setPicked] = useState(saved.lastTrack);
  const [bots, setBots] = useState<string[]>([BOTS[0].craft.id, FIGHTERS[0].craft.id]);
  const [show, setShow] = useState<Show>('solo');
  const combat = type === 'combat';
  const alone = !combat && show === 'solo';
  const rivals = combat ? FIGHTERS : BOTS;
  const chosen = rivals.filter((b) => bots.includes(b.craft.id));
  const armed = craft.parts.some((p) => PARTS[p.type].weapon);
  const maps = MAPS.filter((t) => t.mission === type);
  const track = maps.find((t) => t.id === picked) ?? maps[0];
  const need = missing(craft);

  useEffect(() => { stage.showGarage(); stage.setCraft(craft); }, []);

  const toggle = (id: string) => setBots((b) => (b.includes(id) ? b.filter((x) => x !== id) : chosen.length < 3 ? [...b, id] : b));
  const setup = (practice: boolean): RaceSetup => ({
    trackId: track.id, practice, show, bots: alone ? [] : chosen.map((b) => b.craft),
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
          <button key={t.id} role="tab" aria-selected={type === t.id} onClick={() => setType(t.id)}>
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
                <small>{best ? `Rekor ${fmtRecord(t.id, best.time)}, ${best.name}` : 'Belum ada rekor'}</small>
              </button>
            );
          })}
        </section>

        <aside class="go">
          <h2>{track.name}</h2>
          <p>{track.desc}</p>
          {!combat && <>
            <h3>Cara main</h3>
            <div class="seg" role="group" aria-label="Cara main">
              {MODES.map((m) => <button key={m.id} aria-pressed={show === m.id} onClick={() => setShow(m.id)}>{m.name}</button>)}
            </div>
            <p class="note">{MODES.find((m) => m.id === show)!.desc}</p>
          </>}
          {!alone && <><h3>Lawan <small>pilih 1 sampai 3 bot</small></h3>
          <ul class="bots">
            {rivals.map((b) => (
              <li key={b.craft.id}>
                <label><input id={b.craft.id} type="checkbox" checked={bots.includes(b.craft.id)} disabled={!bots.includes(b.craft.id) && chosen.length >= 3} onChange={() => toggle(b.craft.id)} />
                  <i style={{ background: b.craft.color }} /><span><b>{b.craft.name}</b><small>{b.level}</small></span></label>
              </li>
            ))}
          </ul></>}
          {combat && !armed && !need.length && <p class="toast bad">{craft.name} belum punya senjata. <button class="plain" onClick={() => go({ id: 'build', step: 2 })}>Pasang</button></p>}
          {combat && <p class="note">Practice tanpa lawan memakai sasaran latihan yang tidak menembak.</p>}
          {need.length > 0 && <p class="toast bad">{craft.name} masih butuh {need.join(' dan ')}. <button class="plain" onClick={() => go({ id: 'build', step: 2 })}>Pasang</button></p>}
          <div class="actions">
            <button class="brick red big" disabled={need.length > 0 || (!alone && !chosen.length)} onClick={() => start(setup(false))}>Mulai</button>
            <button class="brick white" disabled={need.length > 0} onClick={() => start(setup(true))}>Practice</button>
          </div>
          <h3>Top 10</h3>
          <Leaderboard track={track.id} list={saved.records[track.id] ?? []} />
        </aside>
      </div>
    </main>
  );
}
