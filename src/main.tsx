import '@fontsource-variable/rubik';
import { render } from 'preact';
import { App } from './ui/app';
import { setupPwa } from './game/install';
import './styles.css';

setupPwa();

render(<App />, document.getElementById('app')!);
