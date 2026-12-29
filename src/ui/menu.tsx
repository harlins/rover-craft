import { useEffect } from 'preact/hooks';
import { currentCraft } from '../game/store';
import type { Stage } from '../render/stage';
import type { Screen } from './app';

export function Menu({ stage, go }: { stage: Stage; go: (s: Screen) => void }) {
  const craft = currentCraft();
  useEffect(() => {
    stage.showGarage();
    const wide = innerWidth > 800;
    stage.setInset(wide ? innerWidth * 0.36 : 0, 0, wide ? 0 : innerHeight * 0.42);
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
      </nav>
      <p class="now">Rover aktif: <b>{craft.name}</b></p>
    </main>
  );
}
