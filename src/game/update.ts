import { useEffect, useState } from 'preact/hooks';

/**
 * Keeps the game on the newest release without interrupting anyone.
 * Checking is cheap and happens often; reloading waits for a screen where nothing can be lost.
 */
const RESUME = 'rover-craft:resume';
const GAP = 60_000;
const EVERY = 30 * 60_000;

export type Place = 'menu' | 'build' | 'mission' | 'race';

let reg: ServiceWorkerRegistration | null = null;
let ready = false;
let place: Place = 'menu';
let checkedAt = -Infinity;

/** Look for a new release, at most once a minute. */
function check() {
  if (!reg || !navigator.onLine || performance.now() - checkedAt < GAP) return;
  checkedAt = performance.now();
  reg.update().catch(() => {}); // offline or a flaky connection: the next check will do
}

function apply() {
  // Sliders and lists in an open dialog would vanish under the player's finger.
  if (!ready || document.querySelector('dialog[open]')) return;
  ready = false;
  sessionStorage.setItem(RESUME, place);
  location.reload();
}

export function setupUpdates() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let had = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    // The very first worker taking over is an install, not an update.
    if (had) {
      ready = true;
      if (place === 'menu') apply();
    }
    had = true;
  });
  addEventListener('load', async () => {
    try {
      reg = await sw.register('./sw.js', { updateViaCache: 'none' });
      check();
    } catch (e) {
      console.warn('Mode offline tidak aktif', e);
    }
  });
  // Installed apps are resumed far more often than they are started.
  document.addEventListener('visibilitychange', () => document.hidden || check());
  addEventListener('online', check);
  setInterval(check, EVERY);
}

/** Call on every screen change. Entering the menu or the mission list is a safe moment to reload. */
export function useUpdates(now: Place) {
  useEffect(() => {
    place = now;
    if (now === 'menu' || now === 'mission') apply();
    check();
  }, [now]);
}

/** Set when this page load is the result of an update: the screen the player was on. */
export const resumed: Place | null = (() => {
  try {
    const p = sessionStorage.getItem(RESUME) as Place | null;
    sessionStorage.removeItem(RESUME);
    return p;
  } catch {
    return null;
  }
})();

/** True for a few seconds after an update. */
export function useJustUpdated(): boolean {
  const [show, setShow] = useState(resumed !== null);
  useEffect(() => {
    const t = setTimeout(() => setShow(false), 5000);
    return () => clearTimeout(t);
  }, []);
  return show;
}
