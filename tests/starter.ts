import { make } from '../src/sim/bots';
import type { Craft } from '../src/sim/types';

/** The smallest craft that can lap the easy tracks: two proximity sensors wired to the steering. */
export const starterCraft = (id: string): Craft =>
  make(id, 'Rover Uji', '#d7263d', 'wheels', 'S', [
    ['pl', 'prox', 0, 0, { angle: -45 }, { max: 6.5 }],
    ['pr', 'prox', 2, 0, { angle: 45 }, { max: 6.5 }],
    ['st', 'steer-s', 1, 1],
    ['en', 'engine-s', 1, 3],
  ], [], ['pl.hit > st.right', 'pr.hit > st.left']);
