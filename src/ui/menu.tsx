import { useEffect, useState } from 'preact/hooks';
import { install, manualSteps, useInstalled } from '../game/install';
import { currentCraft, getState, isBlank, loadCraft, newCraft } from '../game/store';
import type { Stage } from '../render/stage';
import type { Screen } from './app';
import { Dialog, SoundButton } from './bits';

export function Menu({ stage, go }: { stage: Stage; go: (s: Screen) => void }) {
  const craft = currentCraft();
  const installed = useInstalled();
  const [help, setHelp] = useState(false);
  const [pick, setPick] = useState(false);
  const { crafts } = getState();
  const build = (step: 1 | 2) => go({ id: 'build', step });
  useEffect(() => {
    stage.showGarage();
    const wide = innerWidth > 800;
    stage.setInset(wide ? innerWidth * 0.36 : 0, 0, wide ? 0 : innerHeight * 0.56);
    stage.setCraft(craft, { spin: true, beams: false });
    return () => stage.setInset(0, 0);
  }, []);
  return (
    <main class="menu">
      <h1>Rover<br />Craft</h1>
      <p>Rakit dari bata, sambungkan kabelnya, lalu lepas kemudinya. Rover jalan sendiri.</p>
      <nav>
        <button class="brick big yellow" onClick={() => (crafts.every(isBlank) ? build(1) : setPick(true))}>Build Craft</button>
        <button class="brick big red" onClick={() => go({ id: 'mission' })}>Mission</button>
        <div class="pair">
          {!installed && <button class="brick white" onClick={async () => { if (!(await install())) setHelp(true); }}>Install game</button>}
          <SoundButton class="brick white" />
        </div>
      </nav>
      <p class="now">Rover aktif: <b>{craft.name}</b></p>
      {pick && (
        <Dialog title="Build Craft" onClose={() => setPick(false)}>
          <div class="pick-craft">
            <button class="brick big yellow" onClick={() => {
              const blank = crafts.find(isBlank); // an unused one first, so the list does not fill up with empties
              if (blank) loadCraft(blank.id);
              else newCraft();
              build(1);
            }}>Rover baru</button>
            <h3>Lanjutkan rover</h3>
            {[craft, ...crafts.filter((c) => c.id !== craft.id)].filter((c) => !isBlank(c)).map((c) => (
              <button key={c.id} onClick={() => { loadCraft(c.id); build(2); }}>
                <i style={{ background: c.color }} /><b>{c.name}</b><small>{c.parts.length} komponen</small>
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {help && (
        <Dialog title="Install Rover Craft" onClose={() => setHelp(false)}>
          <p>{manualSteps()}</p>
          <p class="note">Setelah terpasang, game terbuka layar penuh dan bisa dimainkan tanpa internet.</p>
        </Dialog>
      )}
    </main>
  );
}
