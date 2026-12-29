import { useEffect, useState } from 'preact/hooks';

/** Chromium only; other browsers install from their own menu. */
interface InstallPrompt extends Event { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> }

let offer: InstallPrompt | null = null;
let installed = false;
const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Call before rendering: the browser fires its offer once, early. */
export function setupPwa() {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e as InstallPrompt;
    changed();
  });
  addEventListener('appinstalled', () => {
    offer = null;
    installed = true;
    changed();
  });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Mode offline tidak aktif', e)));
  }
}

/** Shows the browser's own dialog. False means this browser has none to show, so explain the manual way. */
export async function install(): Promise<boolean> {
  if (!offer) return false;
  const o = offer;
  offer = null; // an offer can only be used once
  await o.prompt();
  changed();
  return true;
}

export function useInstalled(): boolean {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    return () => void subs.delete(f);
  }, []);
  return installed || standalone();
}

/** How to install by hand, in the words the browser itself uses. */
export function manualSteps(ua = navigator.userAgent, touch = navigator.maxTouchPoints): string {
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touch > 1); // iPads claim to be Macs
  if (ios) return 'Ketuk tombol Bagikan di Safari, lalu pilih "Tambahkan ke Layar Utama".';
  if (/Firefox/.test(ua) && /Android/.test(ua)) return 'Buka menu titik tiga di Firefox, lalu pilih "Install" atau "Tambahkan ke layar utama".';
  if (/Firefox/.test(ua)) return 'Firefox di komputer belum tentu bisa memasang game web. Buka halaman ini di Chrome atau Edge, lalu tekan Install lagi.';
  if (/Macintosh/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return 'Di Safari, buka menu File, lalu pilih "Tambahkan ke Dock".';
  return 'Buka menu browser, lalu pilih "Install Rover Craft" atau "Tambahkan ke layar utama". Kalau pilihannya tidak ada, mungkin gamenya sudah terpasang.';
}
