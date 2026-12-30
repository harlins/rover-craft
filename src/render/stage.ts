import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CELL, CHASSIS_SIZES, HULL } from '../sim/catalog';
import { footprint, mount } from '../sim/craft';
import { SLIDE_AT, type Run } from '../sim/run';
import type { Battle } from '../sim/battle';
import type { Track } from '../sim/track';
import type { Craft } from '../sim/types';
import { CombatFx } from './combat3d';
import { CraftView } from './craft3d';
import { DECK_Y } from './hull';
import { buildPart, plastic } from './parts3d';
import { buildTrack, THEMES } from './track3d';

export type CamMode = 'chase' | 'cockpit' | 'top' | 'orbit';
export interface Ghost { type: string; x: number; y: number; rot: 0 | 1; ok: boolean }

const SKY = '#a9d6f0';
const MARKS = 900;
const PUFFS = 90;

/** Owns the single WebGL canvas behind the UI and shows either the garage or a track. */
export class Stage {
  onFrame: ((dt: number) => void) | null = null;
  cam: CamMode = 'chase';
  controls: OrbitControls;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(45, 1, 0.1, 900);
  private sun = new THREE.DirectionalLight('#fff6e8', 2.6);
  private garage = new THREE.Group();
  private garageView: CraftView | null = null;
  private ghost: { key: string; group: THREE.Group; plate: THREE.Mesh } | null = null;
  private halo: THREE.Mesh;
  private trackGroup: THREE.Group | null = null;
  private runs: { run: Run; view: CraftView }[] = [];
  private fx: CombatFx | null = null;
  private focus = 0;
  private alpha = 1;
  private marks!: THREE.InstancedMesh;
  private markAt = 0;
  private puffs!: THREE.InstancedMesh;
  private puffState: { x: number; y: number; z: number; age: number }[] = [];
  private puffAt = 0;
  private last = performance.now();
  private snap = true;
  /** 0 = full. Raised when frames stay slow; never lowered, to avoid flicker. */
  private quality = 0;
  private slow = 0;
  private inset = { left: 0, right: 0, bottom: 0 };
  /** A second, freely turning view of the garage craft, drawn over the area of a page element. */
  private model: { el: HTMLElement; camera: THREE.PerspectiveCamera; controls: OrbitControls } | null = null;

  constructor(public canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV; // the check blocks the first frame
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target, this.garage);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = 1.45;

    const floor = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 0.3, 72), plastic('#f4f8fa', { roughness: 0.6 }));
    floor.position.y = -0.15;
    floor.receiveShadow = true;
    const arrow = new THREE.Shape();
    arrow.moveTo(0.9, 0).lineTo(0, 0.62).lineTo(0, 0.24).lineTo(-0.7, 0.24).lineTo(-0.7, -0.24).lineTo(0, -0.24).lineTo(0, -0.62);
    const nose = new THREE.Mesh(new THREE.ShapeGeometry(arrow), new THREE.MeshBasicMaterial({ color: '#0a6ebd', side: THREE.DoubleSide }));
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(4.6, 0.01, 0);
    this.halo = new THREE.Mesh(new THREE.BoxGeometry(1, 0.05, 1), new THREE.MeshBasicMaterial({ color: '#0a6ebd', transparent: true, opacity: 0.55 }));
    this.halo.visible = false;
    this.garage.add(floor, nose, this.halo);
    this.makeEffects();
    this.showGarage();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  private makeEffects() {
    const mg = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.marks = new THREE.InstancedMesh(mg, new THREE.MeshBasicMaterial({ color: '#15181b', transparent: true, opacity: 0.5, depthWrite: false }), MARKS);
    this.puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 1), new THREE.MeshStandardMaterial({ color: '#f3f5f6', transparent: true, opacity: 0.45, depthWrite: false, roughness: 1 }), PUFFS);
    this.marks.frustumCulled = this.puffs.frustumCulled = false;
    this.scene.add(this.marks, this.puffs);
    this.clearEffects();
  }

  private clearEffects() {
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < MARKS; i++) this.marks.setMatrixAt(i, zero);
    for (let i = 0; i < PUFFS; i++) this.puffs.setMatrixAt(i, zero);
    this.marks.instanceMatrix.needsUpdate = this.puffs.instanceMatrix.needsUpdate = true;
    this.puffState = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, age: 9 }));
  }

  resize() {
    const p = this.canvas.parentElement!;
    const w = Math.max(1, p.clientWidth);
    const h = Math.max(1, p.clientHeight);
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio) * [1, 0.75, 0.5][this.quality]);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.applyInset();
  }

  /** Reserve screen space for UI panels so the subject stays centred in what is left. */
  setInset(left: number, right: number, bottom = 0) {
    this.inset = { left, right, bottom };
    this.applyInset();
  }

  private applyInset() {
    const p = this.canvas.parentElement!;
    const { left, right, bottom } = this.inset;
    this.camera.setViewOffset(p.clientWidth, p.clientHeight, (right - left) / 2, bottom / 2, p.clientWidth, p.clientHeight);
    this.camera.updateProjectionMatrix();
  }

  // ---------- garage ----------

  showGarage() {
    this.clearTrack();
    this.onFrame = null;
    this.garage.visible = true;
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = null;
    this.sun.position.set(5, 9, 4);
    this.sun.target.position.set(0, 0, 0);
    this.shadowBox(8);
    this.controls.enabled = true;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 32;
    this.controls.target.set(0, 0.6, 0);
    this.camera.position.set(-5.2, 5.4, 4.6);
    this.camera.fov = 40;
    this.camera.updateProjectionMatrix();
  }

  /** Straight-down view with the nose pointing up, or the usual three-quarter view. */
  topView(on: boolean) {
    this.controls.target.set(0, 0.6, 0);
    const c = this.garageView?.craft.chassis;
    if (on && c) {
      // Far enough that the whole hull fits between the title bar, the view buttons and the hint.
      const long = CHASSIS_SIZES[c.size].h * CELL + HULL[c.type].nose + HULL[c.type].tail;
      const h = this.canvas.parentElement!.clientHeight;
      const free = Math.max(120, h - this.inset.bottom - 260);
      const d = 1.2 + (long * h) / free / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
      this.camera.position.set(-0.02, Math.min(this.controls.maxDistance - 1, Math.max(9, d)), 0);
    }
    else this.camera.position.set(-5.2, 5.4, 4.6);
    this.controls.update();
  }

  /** Show the craft in 3D inside `el` while the main view stays on the stud deck. Returns the undo. */
  attachModel(el: HTMLElement): () => void {
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    const controls = new OrbitControls(camera, el);
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.maxPolarAngle = 1.5;
    controls.minDistance = 5;
    controls.maxDistance = 26;
    controls.target.set(0, 0.6, 0);
    this.model = { el, camera, controls };
    this.controls.enableRotate = false;
    this.frameModel();
    return () => {
      controls.dispose();
      this.model = null;
      this.controls.enableRotate = true;
    };
  }

  /** Back to the default angle, at a distance that suits the chassis. */
  frameModel() {
    const c = this.garageView?.craft.chassis;
    if (!this.model || !c) return;
    this.model.camera.position.set(0.66, 0.5, 0.62).multiplyScalar(4.4 + CHASSIS_SIZES[c.size].h * CELL * 1.5);
    this.model.controls.update();
  }

  private renderModel() {
    if (!this.model || !this.garageView) return;
    const { el, camera, controls } = this.model;
    const all = this.canvas.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    controls.update();
    camera.aspect = r.width / r.height;
    camera.updateProjectionMatrix();
    const beams = this.garageView.beams.visible;
    this.garageView.beams.visible = false;
    const area = [r.left - all.left, all.bottom - r.bottom, r.width, r.height] as const;
    this.renderer.setViewport(...area);
    this.renderer.setScissor(...area);
    this.renderer.setScissorTest(true);
    this.renderer.shadowMap.autoUpdate = false; // same craft, same light
    this.renderer.render(this.scene, camera);
    this.renderer.shadowMap.autoUpdate = true;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, all.width, all.height);
    this.garageView.beams.visible = beams;
  }

  private shadowBox(r: number) {
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -r;
    c.right = c.top = r;
    c.far = 90;
    c.updateProjectionMatrix();
  }

  setCraft(craft: Craft, opts: { selected?: string | null; beams?: boolean; spin?: boolean } = {}) {
    this.garageView?.dispose();
    this.garageView = new CraftView(craft);
    this.garageView.beams.visible = opts.beams ?? false;
    this.garage.add(this.garageView.root);
    this.controls.autoRotate = opts.spin ?? false;
    this.controls.autoRotateSpeed = 1.1;
    const sel = craft.parts.find((p) => p.id === opts.selected);
    this.halo.visible = !!sel;
    if (sel) {
      const m = mount(craft, sel);
      const f = footprint(sel.type, sel.rot);
      this.halo.position.set(m.fwd, DECK_Y + 0.03, m.right);
      this.halo.scale.set(f.h * CELL + 0.1, 1, f.w * CELL + 0.1);
    }
  }

  setGhost(craft: Craft, g: Ghost | null) {
    const key = g ? `${g.type}/${g.rot}` : '';
    if (this.ghost && this.ghost.key !== key) {
      this.ghost.group.removeFromParent();
      this.ghost = null;
    }
    if (!g) return;
    if (!this.ghost) {
      const group = new THREE.Group();
      const f = footprint(g.type, g.rot);
      const plate = new THREE.Mesh(new THREE.BoxGeometry(f.h * CELL, 0.08, f.w * CELL), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.7 }));
      const part = buildPart({ id: '', type: g.type, rot: g.rot, cfg: {} }).group;
      group.add(plate, part);
      this.garage.add(group);
      this.ghost = { key, group, plate };
    }
    const m = mount(craft, { ...g, id: '', cfg: {}, inp: {}, bx: 0, by: 0 });
    this.ghost.group.position.set(m.fwd, DECK_Y + 0.06, m.right);
    (this.ghost.plate.material as THREE.MeshBasicMaterial).color.set(g.ok ? '#2e9e4f' : '#d7263d');
  }

  private ray(cx: number, cy: number) {
    const r = this.canvas.getBoundingClientRect();
    const rc = new THREE.Raycaster();
    rc.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    return rc;
  }

  /** Fractional stud coordinates under the pointer, or null when it misses the deck plane. */
  pickCell(craft: Craft, cx: number, cy: number): { x: number; y: number } | null {
    const hit = this.ray(cx, cy).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -DECK_Y), new THREE.Vector3());
    if (!hit) return null;
    const g = CHASSIS_SIZES[craft.chassis.size];
    return { x: hit.z / CELL + g.w / 2, y: g.h / 2 - hit.x / CELL };
  }

  pickPart(cx: number, cy: number): string | null {
    if (!this.garageView) return null;
    const hits = this.ray(cx, cy).intersectObjects([...this.garageView.parts.values()].map((p) => p.group), true);
    let o: THREE.Object3D | null = hits[0]?.object ?? null;
    while (o && o.userData.partId === undefined) o = o.parent;
    return (o?.userData.partId as string) ?? null;
  }

  // ---------- track ----------

  showTrack(track: Track) {
    this.clearTrack();
    this.garage.visible = false;
    const th = THEMES[track.theme];
    this.scene.background = new THREE.Color(th.sky);
    this.scene.fog = new THREE.Fog(th.sky, 90, 330);
    this.trackGroup = buildTrack(track);
    this.scene.add(this.trackGroup);
    this.shadowBox(32);
    this.controls.autoRotate = false;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 160;
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
    this.clearEffects();
    this.snap = true;
  }

  private clearTrack() {
    this.setRuns([]);
    this.trackGroup?.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material as THREE.MeshStandardMaterial;
        m.map?.dispose();
        m.dispose();
      }
    });
    this.trackGroup?.removeFromParent();
    this.trackGroup = null;
    this.clearEffects();
  }

  /** With a battle the crafts are solid; otherwise everyone but the focused one is a ghost. */
  setRuns(runs: Run[], focus = 0, battle: Battle | null = null) {
    for (const r of this.runs) r.view.dispose();
    this.fx?.dispose();
    this.fx = battle && new CombatFx(battle);
    if (this.fx) this.scene.add(this.fx.root);
    this.runs = runs.map((run, i) => {
      const view = new CraftView(run.craft);
      view.beams.visible = i === focus;
      if (i !== focus && !battle) view.setGhost(true);
      this.scene.add(view.root);
      return { run, view };
    });
    this.focus = focus;
    this.snap = true;
    this.clearEffects();
  }

  /** Rebuild one craft after a live edit without disturbing camera or skid marks. */
  refreshRun(run: Run) {
    const r = this.runs.find((q) => q.run === run);
    if (!r) return;
    const beams = r.view.beams.visible;
    r.view.dispose();
    r.view = new CraftView(run.craft);
    r.view.beams.visible = beams;
    this.scene.add(r.view.root);
  }

  setFocus(i: number) {
    this.focus = i;
    this.runs.forEach((r, k) => {
      r.view.beams.visible = k === i;
      if (!this.fx) r.view.setGhost(k !== i);
    });
  }

  /** Direction on the ground plane that is to the right on screen, for stereo sound. */
  get right() {
    const m = this.camera.matrixWorld.elements;
    return { x: m[0], y: m[2] };
  }

  setAlpha(a: number) { this.alpha = a; }

  setCam(mode: CamMode) {
    this.cam = mode;
    this.snap = true;
  }

  /** Call once per simulated tick so skid marks do not depend on frame rate. */
  skid(run: Run) {
    if (Math.abs(run.slip) < SLIDE_AT) return;
    const hovering = run.craft.chassis.type === 'hover' || run.craft.chassis.type === 'thruster';
    const g = CHASSIS_SIZES[run.craft.chassis.size];
    const o = new THREE.Object3D();
    const [c, s] = [Math.cos(run.h), Math.sin(run.h)];
    const v = Math.hypot(run.vx, run.vy);
    for (const side of [-1, 1]) {
      const f = (-g.h / 2) * CELL + 0.4;
      const r = side * ((g.w / 2) * CELL + 0.3);
      const x = run.x + f * c - r * s;
      const z = run.y + f * s + r * c;
      if (!hovering) {
        o.position.set(x, 0.03, z);
        o.rotation.set(0, -Math.atan2(run.vy, run.vx), 0);
        o.scale.set(v / 60 + 0.12, 1, 0.36);
        o.updateMatrix();
        this.marks.setMatrixAt(this.markAt++ % MARKS, o.matrix);
        this.marks.instanceMatrix.needsUpdate = true;
      }
      if (Math.random() < 0.35) this.puffState[this.puffAt++ % PUFFS] = { x, y: 0.2, z, age: 0 };
    }
  }

  private frame() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.onFrame?.(dt);
    const t = now / 1000;
    if (this.garage.visible) {
      this.garageView?.update(null, 1, dt, t);
      this.controls.update();
    } else {
      for (const r of this.runs) r.view.update(r.run, this.alpha, dt, t);
      if (this.fx) {
        for (const f of this.fx.battle.fighters) {
          const v = this.runs.find((r) => r.run === f.run);
          if (v) v.view.root.visible = f.diedAt === null;
        }
        this.fx.update(dt, (run) => this.runs.find((r) => r.run === run)!.view.root.position);
      }
      this.updatePuffs(dt);
      this.follow(dt);
    }
    this.adapt(dt); // may resize, which clears the canvas, so it has to come before drawing
    this.renderer.render(this.scene, this.camera);
    if (this.garage.visible) this.renderModel();
  }

  /** Trade resolution, then shadows, for frame rate on weak GPUs. */
  private adapt(dt: number) {
    this.slow = document.hidden || dt < 0.036 ? Math.max(0, this.slow - 1) : this.slow + 1;
    if (this.slow < 25 || this.quality >= 2) return;
    this.slow = 0;
    this.quality++;
    if (this.quality === 2) this.sun.castShadow = false;
    this.resize();
  }

  private updatePuffs(dt: number) {
    const m = new THREE.Matrix4();
    this.puffState.forEach((p, i) => {
      p.age += dt;
      const k = p.age / 0.8;
      p.y += dt * 0.9;
      const s = k < 1 ? (0.3 + k * 1.3) * (1 - k * k) : 0;
      this.puffs.setMatrixAt(i, m.makeScale(s, s, s).setPosition(p.x, p.y, p.z));
    });
    this.puffs.instanceMatrix.needsUpdate = true;
  }

  private follow(dt: number) {
    const r = this.runs[this.focus];
    if (!r) return;
    const p = r.view.root.position;
    const h = -r.view.root.rotation.y;
    this.sun.target.position.copy(p);
    this.sun.position.set(p.x + 16, 34, p.z + 12);
    this.controls.enabled = this.cam === 'orbit';
    const cam = this.camera.position;
    if (this.cam === 'orbit') {
      const d = p.clone().sub(this.controls.target);
      if (this.snap) cam.set(p.x - 14, 12, p.z + 14);
      else cam.add(d);
      this.controls.target.copy(p);
      this.controls.update();
    } else if (this.cam === 'cockpit') {
      const nose = (CHASSIS_SIZES[r.run.craft.chassis.size].h / 2) * CELL;
      cam.set(p.x + Math.cos(h) * (nose - 0.1), DECK_Y + 0.85, p.z + Math.sin(h) * (nose - 0.1));
      this.camera.lookAt(p.x + Math.cos(h) * 12, 0.7, p.z + Math.sin(h) * 12);
    } else if (this.cam === 'top') {
      const goal = new THREE.Vector3(p.x, 62, p.z + 0.01);
      cam.lerp(goal, this.snap ? 1 : Math.min(1, dt * 5));
      this.camera.lookAt(cam.x, 0, cam.z - 0.01);
    } else {
      const goal = new THREE.Vector3(p.x - Math.cos(h) * 8.5, 4.6, p.z - Math.sin(h) * 8.5);
      cam.lerp(goal, this.snap ? 1 : 1 - Math.exp(-dt * 4.5));
      this.camera.lookAt(p.x + Math.cos(h) * 3, 0.9, p.z + Math.sin(h) * 3);
    }
    this.snap = false;
  }
}
