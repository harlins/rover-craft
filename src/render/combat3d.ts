import * as THREE from 'three';
import type { Battle } from '../sim/battle';
import type { Run } from '../sim/run';
import { DECK_Y } from './hull';
import { plastic } from './parts3d';

const MAX_BITS = 700;
const MUZZLE_Y = DECK_Y + 0.4;

interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; life: number; size: number; from: THREE.Color; to: THREE.Color; solid: boolean }

const HOT = new THREE.Color('#ffa21a');
const EMBER = new THREE.Color('#d8321a');
const SMOKE = new THREE.Color('#4a4f55');
const SPARK = new THREE.Color('#ff5a4d');
const BRICKS = ['#f2b705', '#0a6ebd', '#f5f7f8', '#23292f'].map((c) => new THREE.Color(c));

/** Everything a battle adds to the scene: beams, flames, missiles, debris and health bars. */
export class CombatFx {
  root = new THREE.Group();
  private bits: Bit[] = [];
  private dust: THREE.InstancedMesh;
  private rubble: THREE.InstancedMesh;
  private beams: { o: THREE.Mesh; age: number }[] = [];
  private beamGeo = new THREE.BoxGeometry(1, 0.07, 0.07).translate(0.5, 0, 0);
  private missiles = new Map<number, THREE.Group>();
  private bars = new Map<Run, { back: THREE.Sprite; fill: THREE.Sprite }>();
  private o = new THREE.Object3D();
  private c = new THREE.Color();

  constructor(public battle: Battle) {
    this.dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, toneMapped: false }), MAX_BITS);
    this.rubble = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.6, 0.7), plastic('#ffffff'), MAX_BITS);
    for (const m of [this.dust, this.rubble]) {
      m.frustumCulled = false;
      m.count = 0;
      m.setColorAt(0, HOT);
      this.root.add(m);
    }
    for (const f of battle.fighters) {
      const mk = (color: string, order: number) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ color, depthTest: false, transparent: true, fog: false }));
        s.renderOrder = order;
        this.root.add(s);
        return s;
      };
      this.bars.set(f.run, { back: mk('#14222d', 10), fill: mk('#2e9e4f', 11) });
    }
  }

  private bit(b: Partial<Bit> & { x: number; y: number; z: number }) {
    if (this.bits.length >= MAX_BITS) this.bits.shift();
    this.bits.push({ vx: 0, vy: 0, vz: 0, age: 0, life: 0.4, size: 0.4, from: HOT, to: EMBER, solid: false, ...b });
  }

  private burst(x: number, z: number, n: number, speed: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 7;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.bit({ x, y: 0.8, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: Math.random() * speed * 0.8, life: 0.35 + Math.random() * 0.4, size: 0.9, to: i % 3 ? EMBER : SMOKE });
    }
  }

  private collect() {
    for (const e of this.battle.fx) {
      if (e.kind === 'laser') {
        const o = new THREE.Mesh(this.beamGeo, new THREE.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, toneMapped: false }));
        o.position.set(e.x, MUZZLE_Y, e.y);
        o.rotation.y = -Math.atan2(e.ty - e.y, e.tx - e.x);
        o.scale.x = Math.hypot(e.tx - e.x, e.ty - e.y);
        this.root.add(o);
        this.beams.push({ o, age: 0 });
        if (e.hit) for (let i = 0; i < 6; i++) this.bit({ x: e.tx, y: MUZZLE_Y, z: e.ty, vx: (Math.random() - 0.5) * 7, vy: Math.random() * 5, vz: (Math.random() - 0.5) * 7, life: 0.25, size: 0.22, to: SPARK });
      } else if (e.kind === 'flame') {
        const life = 0.34;
        for (let i = 0; i < 2; i++) {
          const a = e.h + (Math.random() - 0.5) * 0.42;
          const v = (e.range / life) * (0.75 + Math.random() * 0.25);
          this.bit({ x: e.x + Math.cos(a) * 0.5, y: DECK_Y + 0.32, z: e.y + Math.sin(a) * 0.5, vx: Math.cos(a) * v, vy: Math.random() * 1.2, vz: Math.sin(a) * v, life, size: 0.75 });
        }
      } else if (e.kind === 'boom') this.burst(e.x, e.y, 34, 9);
      else {
        this.burst(e.x, e.y, 40, 8);
        const own = new THREE.Color(e.color);
        for (let i = 0; i < 46; i++) {
          const a = Math.random() * 7;
          const v = 2 + Math.random() * 7;
          const color = i % 2 ? own : BRICKS[i % BRICKS.length];
          this.bit({ x: e.x, y: 0.8, z: e.y, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: 4 + Math.random() * 7, life: 3 + Math.random() * 2, size: 0.32 + Math.random() * 0.25, from: color, to: color, solid: true });
        }
      }
    }
    this.battle.fx.length = 0;
  }

  private moveBits(dt: number) {
    let [d, r] = [0, 0];
    this.bits = this.bits.filter((b) => (b.age += dt) < b.life);
    for (const b of this.bits) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      if (b.solid) {
        b.vy -= 18 * dt;
        if (b.y < b.size * 0.3) {
          b.y = b.size * 0.3;
          b.vy *= -0.35;
          b.vx *= 0.6;
          b.vz *= 0.6;
        }
      }
      const k = b.age / b.life;
      this.o.position.set(b.x, b.y, b.z);
      if (b.solid) this.o.rotation.set(b.x * 2, b.z * 2, 0);
      else this.o.rotation.set(0, 0, 0);
      this.o.scale.setScalar(b.solid ? b.size * Math.min(1, (1 - k) * 6) : b.size * (0.45 + k) * (1 - k * k));
      this.o.updateMatrix();
      const mesh = b.solid ? this.rubble : this.dust;
      const i = b.solid ? r++ : d++;
      mesh.setMatrixAt(i, this.o.matrix);
      mesh.setColorAt(i, this.c.lerpColors(b.from, b.to, k));
    }
    this.dust.count = d;
    this.rubble.count = r;
    for (const m of [this.dust, this.rubble]) {
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor!.needsUpdate = true;
    }
  }

  private moveMissiles() {
    const live = new Set<number>();
    for (const m of this.battle.missiles) {
      live.add(m.id);
      let g = this.missiles.get(m.id);
      if (!g) {
        g = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.7, 12), plastic('#f5f7f8'));
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.3, 12), plastic('#d7263d'));
        body.rotation.z = tip.rotation.z = -Math.PI / 2;
        tip.position.x = 0.5;
        g.add(body, tip);
        this.missiles.set(m.id, g);
        this.root.add(g);
      }
      g.position.set(m.x, MUZZLE_Y, m.y);
      g.rotation.y = -m.h;
      this.bit({ x: m.x - Math.cos(m.h) * 0.6, y: MUZZLE_Y, z: m.y - Math.sin(m.h) * 0.6, life: 0.5, size: 0.4, to: SMOKE });
    }
    for (const [id, g] of this.missiles) {
      if (live.has(id)) continue;
      g.removeFromParent();
      g.traverse((q) => q instanceof THREE.Mesh && q.geometry.dispose());
      this.missiles.delete(id);
    }
  }

  update(dt: number, at: (run: Run) => THREE.Vector3) {
    this.collect();
    this.moveMissiles();
    this.moveBits(dt);
    this.beams = this.beams.filter((b) => {
      b.age += dt;
      const m = b.o.material as THREE.MeshBasicMaterial;
      m.opacity = 1 - b.age / 0.16;
      if (b.age < 0.16) return true;
      b.o.removeFromParent();
      m.dispose();
      return false;
    });
    for (const f of this.battle.fighters) {
      const { back, fill } = this.bars.get(f.run)!;
      back.visible = fill.visible = f.diedAt === null;
      if (f.diedAt !== null) continue;
      const hp = f.run.hp / f.run.maxHp;
      const p = at(f.run);
      back.position.set(p.x, 2.7, p.z);
      fill.position.copy(back.position);
      back.scale.set(1.8, 0.26, 1);
      const w = Math.max(0.02, 1.7 * hp);
      fill.scale.set(w, 0.16, 1);
      fill.center.set(0.85 / w, 0.5); // anchors the left edge, whatever the camera angle
      fill.material.color.set(hp > 0.5 ? '#35b45a' : hp > 0.25 ? '#f2b705' : '#e11d2e');
    }
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      } else if (o instanceof THREE.Sprite) o.material.dispose();
    });
  }
}
