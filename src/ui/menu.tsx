import { useEffect, useState } from 'preact/hooks';
import { install, manualSteps, useInstalled } from '../game/install';
import { currentCraft } from '../game/store';
import type { Stage } from '../render/stage';
import type { Screen } from './app';
import { Dialog, SoundButton } from './bits';

export function Menu({ stage, go }: { stage: Stage; go: (s: Screen) => void }) {
  const craft = currentCraft();
  const installed = useInstalled();
  const [help, setHelp] = useState(false);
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
        <button class="brick big yellow" onClick={() => go({ id: 'build', step: 1 })}>Build Craft</button>
        <button class="brick big red" onClick={() => go({ id: 'mission' })}>Mission</button>
        <div class="pair">
          {!installed && <button class="brick white" onClick={async () => { if (!(await install())) setHelp(true); }}>Install game</button>}
          <SoundButton class="brick white" />
        </div>
      </nav>
      <p class="now">Rover aktif: <b>{craft.name}</b></p>
      {help && (
        <Dialog title="Install Rover Craft" onClose={() => setHelp(false)}>
          <p>{manualSteps()}</p>
          <p class="note">Setelah terpasang, game terbuka layar penuh dan bisa dimainkan tanpa internet.</p>
        </Dialog>
      )}
    </main>
  );
}
