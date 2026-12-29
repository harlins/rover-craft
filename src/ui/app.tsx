import { useEffect, useRef, useState } from 'preact/hooks';
import { getTrack } from '../sim/track';
import type { RaceSetup } from '../game/race';
import { currentCraft, setLastTrack, useStore } from '../game/store';
import { missing } from '../sim/craft';
import { Stage } from '../render/stage';
import { Build } from './build';
import { Menu } from './menu';
import { Mission } from './mission';
import { RaceView } from './race';

export type Screen =
  | { id: 'menu' }
  | { id: 'build'; step: 1 | 2 | 3 }
  | { id: 'mission' }
  | { id: 'race'; setup: RaceSetup };

export function App() {
  useStore();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [failed, setFailed] = useState(false);
  const [screen, go] = useState<Screen>({ id: 'menu' });

  useEffect(() => {
    try {
      setStage(new Stage(canvas.current!));
    } catch (e) {
      console.error(e);
      setFailed(true);
    }
  }, []);

  const start = (setup: RaceSetup) => {
    const need = missing(currentCraft());
    if (need.length) return go({ id: 'build', step: 2 });
    getTrack(setup.trackId);
    setLastTrack(setup.trackId);
    go({ id: 'race', setup });
  };

  return (
    <div class="app">
      <canvas ref={canvas} class="stage" />
      {failed && <p class="fatal">Browser ini tidak bisa menjalankan WebGL. Aktifkan akselerasi hardware atau coba browser lain.</p>}
      {stage && screen.id === 'menu' && <Menu stage={stage} go={go} />}
      {stage && screen.id === 'build' && <Build stage={stage} step={screen.step} go={go} start={start} />}
      {stage && screen.id === 'mission' && <Mission stage={stage} go={go} start={start} />}
      {stage && screen.id === 'race' && <RaceView key={JSON.stringify(screen.setup)} stage={stage} setup={screen.setup} go={go} start={start} />}
    </div>
  );
}
