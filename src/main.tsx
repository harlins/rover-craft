import '@fontsource-variable/rubik';
import { render } from 'preact';
import { App } from './ui/app';
import { setupPwa } from './game/install';
import { mixer } from './audio/mixer';
import { setupUpdates } from './game/update';
import './styles.css';

setupPwa();
setupUpdates();
mixer.start();

render(<App />, document.getElementById('app')!);
