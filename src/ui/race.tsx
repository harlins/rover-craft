import { useEffect, useRef, useState } from 'preact/hooks';
import { Race, type Entry, type RaceSetup } from '../game/race';
import { BATTLE_LIMIT } from '../sim/battle';
import { PARTS } from '../sim/catalog';
import { addRecord, currentCraft, fmtRecord, fmtTime, getState, useStore } from '../game/store';
import type { CamMode, Stage } from '../render/stage';
import { missing } from '../sim/craft';
import type { Screen } from './app';
import { TrackMap } from './bits';
import { Board } from './board';
import { Leaderboard } from './mission';

const CAMS: [CamMode, string][] = [['chase', 'Kejar'], ['cockpit', 'Kokpit'], ['top', 'Atas'], ['orbit', 'Bebas']];

/** What goes on the board: seconds on a track, points in a finished battle, or null for no result. */
function resultOf(race: Race, e: Entry): number | null {
  if (!race.battle) return e.run.finishTime;
  return race.battle.done && race.fighter(e).damage > 0 ? race.battle.score(race.fighter(e)) : null;
}

function versus(time: number, old: number): string {
  const d = time - old;
  if (Math.abs(d) < 0.005) return 'Sama persis dengan';
  return `${Math.abs(d).toFixed(2)} detik ${d < 0 ? 'lebih cepat dari' : 'lebih lambat dari'}`;
}

export function RaceView({ stage, setup, go, start }: { stage: Stage; setup: RaceSetup; go: (s: Screen) => void; start: (s: RaceSetup) => void }) {
  useStore();
  const [race, setRace] = useState<Race | null>(null);
  const [, tick] = useState(0);
  const [cam, setCam] = useState<CamMode>(stage.cam);
  const [open, setOpen] = useState(setup.practice);
  const filed = useRef(new Set<string>());
  const craft = currentCraft();
  /** Best results before this race: on the map, and by this craft. */
  const oldTop = useRef(getState().records[setup.trackId]?.[0]);
  const oldBest = oldTop.current?.time;
  const oldOwn = useRef(getState().records[setup.trackId]?.find((r) => r.craftId === craft.id)?.time);
  const practice = setup.practice;

  useEffect(() => {
    const r = new Race(stage, setup, craft);
    setRace(r);
    const h = setInterval(() => {
      for (const e of r.entries) {
        const result = resultOf(r, e);
        if (practice || result === null || filed.current.has(e.craft.id)) continue;
        filed.current.add(e.craft.id);
        addRecord(setup.trackId, e.craft, result);
      }
      tick((n) => n + 1);
    }, 80);
    return () => { clearInterval(h); r.dispose(); stage.setInset(0, 0); };
  }, []);

  useEffect(() => { if (practice && race && !missing(craft).length) race.updateCraft(craft); }, [craft, race]);
  useEffect(() => stage.setInset(0, 0, practice && open ? innerHeight * 0.44 : 0), [open]);

  const setCamera = (c: CamMode) => { stage.setCam(c); setCam(c); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!race || (e.target as HTMLElement).closest?.('input,select,button') || e.ctrlKey || e.metaKey) return;
      if (e.key === ' ') { e.preventDefault(); race.paused = !race.paused; }
      if (e.key.toLowerCase() === 'r') race.restart();
      if (e.key.toLowerCase() === 'c') setCamera(CAMS[(CAMS.findIndex((c) => c[0] === stage.cam) + 1) % CAMS.length][0]);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [race]);

  if (!race) return null;
  const e = race.active;
  const run = e.run;
  const t = race.track;
  const { battle } = race;
  const lost = battle ? race.fighter(race.entries[0]).diedAt !== null : false;
  const verdict = battle
    ? battle.done ? `${race.ranking[0].craft.name} menang!` : lost ? `${race.entries[0].craft.name} hancur${practice ? ', sebentar lagi muncul lagi' : ''}` : null
    : run.finishTime !== null ? (t.closed ? 'Finis!' : 'Berhenti tepat waktu!') : run.dnf;
  const bad = battle ? lost : !!run.dnf;
  const others = race.together ? race.entries : [e];

  if (race.phase === 'done') {
    const list = race.ranking;
    const me = list.findIndex((x) => x.player);
    const mine = list[me];
    const board = getState().records[t.id] ?? [];
    const time = resultOf(race, mine);
    const rank = time === null ? 0 : board.findIndex((r) => r.craftId === mine.craft.id && Math.abs(r.time - time) < 0.005) + 1;
    const beaten = oldBest === undefined || (battle ? time! > oldBest : time! < oldBest - 0.005);
    const detail = (x: Entry) => {
      if (!battle) return x.run.dnf ?? (x.run.lapTimes.length > 1 ? `Lap terbaik ${fmtTime(Math.min(...x.run.lapTimes))}` : `Top speed ${x.run.topSpeed.toFixed(1)} m/s`);
      const f = race.fighter(x);
      const fate = f.diedAt === null ? `sisa HP ${Math.ceil((x.run.hp / x.run.maxHp) * 100)}%` : `hancur di detik ${Math.ceil(f.diedAt)}`;
      return `Damage ${Math.round(f.damage)}, ${f.kills} musuh dihancurkan, ${fate}`;
    };
    const armed = mine.craft.parts.some((p) => PARTS[p.type].weapon);
    return (
      <main class="results">
        <section>
          <h1>{!battle && time === null ? `${mine.craft.name} gagal` : race.solo ? `${mine.craft.name} finis` : me === 0 ? `${mine.craft.name} menang` : `${mine.craft.name} posisi ${me + 1}`}</h1>
          {battle && !armed && <p>Rover ini belum punya senjata. Pasang satu di langkah Komponen.</p>}
          {mine.run.dnf && <p>{mine.run.dnf}. Coba lihat sensornya di practice.</p>}
          {rank === 1 && beaten && <p>Rekor baru di {t.name}!</p>}
          {race.solo && time !== null && !(rank === 1 && beaten) && oldTop.current && <p>{versus(time, oldTop.current.time)} rekor {oldTop.current.name}.</p>}
          {race.solo && time !== null && oldOwn.current !== undefined && oldTop.current?.craftId !== craft.id && <p>{versus(time, oldOwn.current)} waktu terbaik {mine.craft.name} sebelumnya.</p>}
          <ol class="podium">
            {list.map((x, i) => (
              <li key={x.craft.id} class={x.player ? 'me' : ''}>
                <b>{i + 1}</b><i style={{ background: x.craft.color }} />
                <span>{x.craft.name}<small>{detail(x)}</small></span>
                <time>{battle ? fmtRecord(t.id, battle.score(race.fighter(x))) : x.run.finishTime === null ? `${Math.floor(x.run.fraction * 100)}%` : fmtTime(x.run.finishTime)}</time>
              </li>
            ))}
          </ol>
          <div class="actions">
            <button class="brick red" onClick={() => start({ ...setup, again: (setup.again ?? 0) + 1 })}>Ulangi</button>
            <button class="brick yellow" onClick={() => go({ id: 'build', step: 3 })}>Ubah wiring</button>
            <button class="brick white" onClick={() => go({ id: 'mission' })}>Pilih map</button>
          </div>
        </section>
        <section>
          <h2>Top 10 {t.name}</h2>
          <Leaderboard track={t.id} list={board} mark={rank} />
        </section>
      </main>
    );
  }

  return (
    <div class="race">
      <header class="hud">
        <button class="plain" onClick={() => go(practice ? { id: 'build', step: 3 } : { id: 'mission' })}>{practice ? 'Kembali merakit' : 'Keluar'}</button>
        <div class="who"><i style={{ background: e.craft.color }} /><b>{e.craft.name}</b><small>{practice ? `Practice di ${t.name}` : race.solo ? `Time trial di ${t.name}` : race.together ? t.name : `Giliran ${race.cur + 1} dari ${race.entries.length}`}</small></div>
        <time class="clock">{battle ? fmtTime(practice ? battle.t : Math.max(0, BATTLE_LIMIT - battle.t)) : fmtTime(run.finishTime ?? run.t)}</time>
        <div class="gauges">
          {battle && <span><small>HP</small><b>{Math.ceil(run.hp)}</b></span>}
          {battle && <span><small>Energi</small><b>{Math.floor(run.energy)}</b></span>}
          {t.closed && !battle && <span><small>Lap</small><b>{practice ? run.lapTimes.length + 1 : `${run.lap}/${t.laps}`}</b></span>}
          {race.solo && oldBest !== undefined && <span><small>Rekor</small><b>{fmtTime(oldBest)}</b></span>}
          <span><small>m/s</small><b>{Math.abs(run.speed).toFixed(0)}</b></span>
          {run.lapTimes.length > 0 && <span><small>Lap terakhir</small><b>{fmtTime(run.lapTimes.at(-1)!)}</b></span>}
        </div>
      </header>

      <div class="corner">
        <TrackMap def={t} dots={others.filter((x) => !battle || race.fighter(x).diedAt === null).map((x) => ({ x: x.run.x, y: x.run.y, color: x.craft.color, big: x === e }))} />
        {race.together && (
          <ul class="watch">{race.ranking.map((x) => <li key={x.craft.id}><button aria-pressed={x === e} onClick={() => race.watch(race.entries.indexOf(x))}><i style={{ background: x.craft.color }} />{x.craft.name}<time>{battle ? `${Math.ceil((x.run.hp / x.run.maxHp) * 100)}%` : x.run.finishTime !== null ? fmtTime(x.run.finishTime) : x.run.dnf ? 'gagal' : `${Math.floor(x.run.fraction * 100)}%`}</time></button></li>)}</ul>
        )}
      </div>

      {race.phase === 'countdown' && !practice && <p class="count">{Math.max(1, Math.ceil(race.wait))}</p>}
      {race.phase !== 'countdown' && run.sliding && !verdict && <p class="slide">Ngesot!</p>}
      {verdict && <p class={`verdict ${bad ? 'bad' : ''}`} role="status">{verdict}{run.finishTime !== null && ` ${fmtTime(run.finishTime)}`}{practice && !battle && <button class="brick yellow" onClick={() => race.restart()}>Ulang dari start</button>}</p>}

      <div class={`controls ${practice && open ? 'up' : ''}`}>
        <button onClick={() => (race.paused = !race.paused)}>{race.paused ? 'Lanjut' : 'Jeda'}</button>
        <div class="seg">{[1, 2, 4].map((s) => <button key={s} aria-pressed={race.speed === s} onClick={() => (race.speed = s)}>{s}×</button>)}</div>
        <div class="seg">{CAMS.map(([id, name]) => <button key={id} aria-pressed={cam === id} onClick={() => setCamera(id)}>{name}</button>)}</div>
        {practice ? (
          <>
            <button onClick={() => race.restart()}>Ulang (R)</button>
            <button aria-pressed={open} onClick={() => setOpen(!open)}>{open ? 'Tutup board' : 'Buka board'}</button>
          </>
        ) : <button onClick={() => race.skip()}>{race.together || race.solo ? 'Langsung ke hasil' : 'Lewati giliran'}</button>}
      </div>
      {practice && open && <Board run={race.entries[0].run} dock />}
    </div>
  );
}
