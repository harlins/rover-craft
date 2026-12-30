import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CraftView } from '../src/render/craft3d';
import { plastic } from '../src/render/parts3d';
import { emptyCraft } from '../src/sim/bots';
import type { Craft } from '../src/sim/types';

const q = new URLSearchParams(location.search);
const PLATE = '#' + (q.get('plate') ?? '0a5fb4');
const BODY = '#' + (q.get('body') ?? 'd7263d');
const SIZE = Number(q.get('size') ?? 1024);

function rover(): Craft {
  const c = emptyCraft('icon', 'Icon');
  c.chassis = { type: 'wheels', size: 'S' };
  c.color = BODY;
  const add = (type: string, x: number, y: number) => c.parts.push({ id: `${type}${x}${y}`, type, x, y, rot: 0, cfg: {}, inp: {}, bx: 0, by: 0 });
  for (const s of (q.get('parts') ?? 'laser:0:0 laser:2:0 engine-l:0:3 radar:2:3 steer-s:1:1').split(' ').filter(Boolean)) {
    const [t, x, y] = s.split(':');
    add(t, Number(x), Number(y));
  }
  return c;
}

/** `fill` is how much of the picture the rover takes; masked icons need more margin. */
function draw(fill: number): HTMLCanvasElement {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setSize(SIZE, SIZE, false);
  r.shadowMap.enabled = true;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 0.8;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PLATE);
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  const sun = new THREE.DirectionalLight('#ffffff', 3);
  sun.position.set(2.5, 9, -2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  sun.shadow.normalBias = 0.03;
  scene.add(sun);

  // One big base plate with a smooth spot for the rover. Its studs are oversized so they survive at 48 px.
  const mat = plastic(PLATE);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(90, 0.4, 90), mat);
  plate.position.y = -0.2;
  const pitch = Number(q.get('pitch') ?? 2.4);
  const studs = new THREE.InstancedMesh(new THREE.CylinderGeometry(pitch * 0.31, pitch * 0.31, 0.2, 56), mat, 21 * 21);
  for (let i = 0; i < 441; i++) {
    const [x, z] = [((i % 21) - 10) * pitch, (Math.floor(i / 21) - 10) * pitch];
    studs.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, Math.hypot(x, z) < 3.2 ? -1 : 0.1, z));
  }
  plate.receiveShadow = studs.receiveShadow = studs.castShadow = true;
  scene.add(plate, studs);

  const view = new CraftView(rover());
  view.beams.visible = false;
  scene.add(view.root);
  view.root.updateMatrixWorld(true);

  const cam = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 36), 1, 0.1, 100);
  const [x, y, z] = (q.get('cam') ?? '3.4,1.7,2.4').split(',').map(Number);
  const dir = new THREE.Vector3(x, y, z).normalize();
  const box = new THREE.Box3().setFromObject(view.body);
  const mid = box.getCenter(new THREE.Vector3());
  // Fit the outline exactly: measure the projected vertices, then correct distance and aim.
  let dist = 14;
  const aim = mid.clone();
  const v = new THREE.Vector3();
  for (let n = 0; n < 8; n++) {
    cam.position.copy(aim).addScaledVector(dir, dist);
    cam.lookAt(aim);
    cam.updateMatrixWorld();
    let [x0, x1, y0, y1] = [9, -9, 9, -9];
    view.body.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(cam);
        [x0, x1, y0, y1] = [Math.min(x0, v.x), Math.max(x1, v.x), Math.min(y0, v.y), Math.max(y1, v.y)];
      }
    });
    dist *= Math.max(x1 - x0, y1 - y0) / 2 / fill;
    const half = Math.tan((cam.fov * Math.PI) / 360) * dist;
    aim.addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), ((x0 + x1) / 2) * half);
    aim.addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion), ((y0 + y1) / 2) * half);
  }
  scene.fog = new THREE.Fog(PLATE, dist * 1.05, dist * 2.6);
  r.render(scene, cam);
  return r.domElement;
}

/** Halves the picture step by step, which stays sharper than one big jump. */
function shrink(src: HTMLCanvasElement, size: number, round: number): string {
  let cur = src;
  while (cur.width > size) {
    const c = document.createElement('canvas');
    c.width = c.height = Math.max(size, Math.ceil(cur.width / 2));
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    cur = c;
  }
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const g = out.getContext('2d')!;
  g.beginPath();
  g.roundRect(0, 0, size, size, size * round);
  g.clip();
  g.drawImage(cur, 0, 0);
  return out.toDataURL('image/png');
}

const full = draw(0.92);
const masked = draw(0.74);
const files: Record<string, string> = {
  'rover-512.png': shrink(full, 512, 0.22),
  'rover-192.png': shrink(full, 192, 0.22),
  'favicon.png': shrink(full, 48, 0.2),
  'rover-maskable.png': shrink(masked, 512, 0),
  'apple-touch-icon.png': shrink(full, 180, 0),
};
for (const [name, src] of Object.entries(files)) {
  const f = document.createElement('figure');
  f.innerHTML = `<a download="${name}" href="${src}"><img src="${src}" alt="" /></a>${name}`;
  document.body.append(f);
}
(window as unknown as { icons: typeof files }).icons = files;
