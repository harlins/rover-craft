import { useEffect, useRef, useState } from 'preact/hooks';
import { getTrack } from '../sim/track';
import type { RaceSetup } from '../game/race';
import { currentCraft, getState, setLastTrack, setSound, useStore } from '../game/store';
import { useMusic } from '../audio/mixer';
import { tuneFor, WORKSHOP } from '../audio/music';
import { resumed, useJustUpdated, useUpdates } from '../game/update';
import { missing } from '../sim/craft';
import { Stage } from '../render/stage';
import { Build } from './build';
import { Menu } from './menu';
import { Mission } from './mission';
import { RaceView } from './race';
import { Incoming } from './share';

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
  const [screen, go] = useState<Screen>({ id: resumed === 'mission' ? 'mission' : 'menu' });
  const updated = useJustUpdated();

  useEffect(() => {
    try {
      setStage(new Stage(canvas.current!));
    } catch (e) {
      console.error(e);
      setFailed(true);
    }
  }, []);

  useUpdates(screen.id);
  useMusic(screen.id === 'race' ? tuneFor(getTrack(screen.setup.trackId)) : WORKSHOP);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'm' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement).closest?.('input:not([type=range],[type=checkbox]),select,textarea')) return;
      setSound({ on: !getState().sound.on });
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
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
      {updated && <p class="updated" role="status">Game sudah diperbarui ke versi terbaru</p>}
      {failed && <p class="fatal">Browser ini tidak bisa menjalankan WebGL. Aktifkan akselerasi hardware atau coba browser lain.</p>}
      {stage && screen.id !== 'race' && <Incoming onOpen={() => go({ id: 'build', step: 2 })} />}
      {stage && screen.id === 'menu' && <Menu stage={stage} go={go} />}
      {stage && screen.id === 'build' && <Build stage={stage} step={screen.step} go={go} start={start} />}
      {stage && screen.id === 'mission' && <Mission stage={stage} go={go} start={start} />}
      {stage && screen.id === 'race' && <RaceView key={JSON.stringify(screen.setup)} stage={stage} setup={screen.setup} go={go} start={start} />}
    </div>
  );
}
