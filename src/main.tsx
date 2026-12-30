import '@fontsource-variable/rubik';
import { render } from 'preact';
import { App } from './ui/app';
import { setupPwa } from './game/install';
import { mixer } from './audio/mixer';
import './styles.css';

setupPwa();
mixer.start();

render(<App />, document.getElementById('app')!);
