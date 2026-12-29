import * as THREE from 'three';
import { CELL, partList } from '../sim/catalog';
import { buildPart } from './parts3d';

let cache: Record<string, string> | null = null;

/** Small PNGs of every part, rendered once from the real 3D models and reused as icons. */
export function partThumbs(): Record<string, string> {
  if (cache) return cache;
  cache = {};
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(112, 112, false);
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const sun = new THREE.DirectionalLight('#ffffff', 2.8);
  sun.position.set(-2, 5, 2);
  scene.add(new THREE.HemisphereLight('#ffffff', '#8fa3b2', 2.4), sun);
  for (const p of partList) {
    const g = buildPart({ id: p.id, type: p.id, rot: 0, cfg: {} }).group;
    scene.add(g);
    const s = Math.max(p.w, p.h) * CELL * 0.62 + (p.slot === 'fan' ? 0.42 : 0.12);
    const cam = new THREE.OrthographicCamera(-s, s, s, -s, 0.1, 30);
    cam.position.set(-3.4, 4, 3);
    cam.lookAt(0, p.slot === 'fan' ? 0.4 : 0.2, 0);
    r.render(scene, cam);
    cache[p.id] = r.domElement.toDataURL();
    scene.remove(g);
  }
  r.dispose();
  r.forceContextLoss();
  return cache;
}
