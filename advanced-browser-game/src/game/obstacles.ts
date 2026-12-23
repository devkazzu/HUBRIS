import * as THREE from "three";
import type { Geometry, Materials } from "./marble";
import type { Motes } from "./effects";

export interface Cap {
  a: THREE.Vector3;
  b: THREE.Vector3;
  r: number;
  live: boolean;
}

export interface Item {
  g: THREE.Object3D;
  z: number;
  caps: Cap[];
  ring?: { x: number; y: number; R: number; r: number };
  /** Rewards for threading the shape: tested as the item passes the player. */
  thread?: { x: number; w: number; y: number; h: number; points: number; label: string };
  gate?: boolean;
  near: number;
  done: boolean;
  update?: (dt: number, time: number) => void;
  dispose?: () => void;
}

const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
const cap = (a: THREE.Vector3, b: THREE.Vector3, r: number, live = true): Cap => ({ a, b, r, live });

export interface Cues {
  rumble(): void;
  thunder(): void;
}

export class Builder {
  constructor(
    private geo: Geometry,
    private mat: Materials,
    private foamMat: THREE.Material,
    private motes: Motes,
    private cues: Cues,
  ) {}

  private mesh(g: THREE.BufferGeometry, m: THREE.Material) {
    const o = new THREE.Mesh(g, m);
    o.layers.enable(1);
    return o;
  }

  private foam(x: number, r: number, z = 0) {
    const f = new THREE.Mesh(this.geo.foam, this.foamMat);
    f.position.set(x, 0, z);
    f.scale.setScalar(r);
    f.frustumCulled = false;
    f.renderOrder = 6;
    return f;
  }

  private item(z: number, caps: Cap[] = []): Item {
    const g = new THREE.Group();
    g.position.z = z;
    return { g, z, caps, near: 99, done: false };
  }

  column(x: number, z: number): Item {
    const it = this.item(z, [cap(V(x, -2), V(x, 26), 1.55)]);
    const m = this.mesh(this.geo.column, this.mat.marble);
    m.position.x = x;
    m.rotation.y = Math.floor(Math.random() * 4) * (Math.PI / 2);
    it.g.add(m, this.foam(x, 4.6));
    return it;
  }

  broken(x: number, z: number, size: number): Item {
    const h = [6.5, 8.5, 10.5][size];
    const it = this.item(z, [cap(V(x, -2), V(x, h - 0.7), 1.5)]);
    const m = this.mesh(this.geo.broken[size], this.mat.marble);
    m.position.x = x;
    m.rotation.y = Math.random() * 6.28;
    it.g.add(m, this.foam(x, 4.4));
    return it;
  }

  gate(x: number, z: number): Item {
    const it = this.item(z, [
      cap(V(x - 5.6, -2), V(x - 5.6, 12), 1.3),
      cap(V(x + 5.6, -2), V(x + 5.6, 12), 1.3),
      cap(V(x - 7, 12.1), V(x + 7, 12.1), 1.3),
    ]);
    for (const s of [-5.6, 5.6]) {
      const p = this.mesh(this.geo.post, this.mat.marble);
      p.position.x = x + s;
      it.g.add(p, this.foam(x + s, 3.9));
    }
    const l = this.mesh(this.geo.lintel, this.mat.marble);
    l.position.set(x, 11, 0);
    it.g.add(l);
    it.thread = { x, w: 4.2, y: 5.4, h: 5.4, points: 50, label: "Under the lintel" };
    return it;
  }

  /** Column on one flank that falls across the corridor. side is where it stands. */
  topple(side: number, z: number, speed: number): Item {
    const x = side * 13;
    const c = cap(V(x, 0), V(x, 20), 1.45);
    const it = this.item(z, [c]);
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.2, 0);
    const m = this.mesh(this.geo.fallen, this.mat.marble);
    pivot.add(m);
    it.g.add(pivot, this.foam(x, 4.6));
    let t = -1;
    let splashed = false;
    const lead = speed * 1.9;
    it.update = (dt) => {
      if (t < 0 && it.z > -lead) {
        t = 0;
        this.cues.rumble();
        for (let i = 0; i < 26; i++)
          this.motes.emit(x + (Math.random() - 0.5) * 4, 1 + Math.random() * 3, it.z, (Math.random() - 0.5) * 7, 3 + Math.random() * 7, (Math.random() - 0.5) * 5, "#ffe9c8", 0.5, 1.1, 1.1, 9);
      }
      if (t < 0) return;
      t += dt;
      const shake = t < 0.35 ? Math.sin(t * 70) * 0.012 : 0;
      const ang = Math.min(1.5, 0.06 * Math.min(t, 0.35) + Math.pow(Math.max(0, t - 0.3), 2.1) * 0.56) + shake;
      pivot.rotation.z = side * ang;
      c.b.set(x - side * Math.sin(ang) * 19, Math.cos(ang) * 19, 0);
      if (ang >= 1.48 && !splashed) {
        splashed = true;
        for (let i = 0; i < 80; i++)
          this.motes.emit(x - side * Math.random() * 20, 0.4, it.z, (Math.random() - 0.5) * 5, 5 + Math.random() * 11, (Math.random() - 0.5) * 6, "#dff4ff", 0.6, 1, 1.2, 14);
      }
    };
    return it;
  }

  /** Sea glows, then lightning lands there just ahead of the player. */
  bolt(x: number, z: number, speed: number, flash: () => void): Item {
    const c = cap(V(x, 0), V(x, 30), 1.1, false);
    const it = this.item(z, [c]);
    const ringG = new THREE.RingGeometry(0.75, 1, 48).rotateX(-Math.PI / 2);
    const warn = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.6, 4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const rings = [0, 1, 2].map(() => {
      const r = new THREE.Mesh(ringG, warn);
      r.position.set(x, 0.6, 0);
      r.renderOrder = 7;
      it.g.add(r);
      return r;
    });
    const beamG = new THREE.CylinderGeometry(0.09, 0.09, 40, 6, 1, true).translate(0, 20, 0);
    const beamM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.1, 1.8), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
    const beam = new THREE.Mesh(beamG, beamM);
    beam.position.x = x;
    it.g.add(beam);

    const n = 22;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 6), 3));
    const idx: number[] = [];
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(idx);
    const boltM = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 13, 20), side: THREE.DoubleSide });
    const bolt = new THREE.Mesh(g, boltM);
    bolt.frustumCulled = false;
    bolt.visible = false;
    bolt.layers.enable(1);
    it.g.add(bolt);
    let struck = false;
    let jit = 0;
    it.update = (dt, time) => {
      rings.forEach((r, i) => {
        const k = (time * 0.9 + i / 3) % 1;
        r.scale.setScalar(0.4 + (1 - k) * 4);
      });
      warn.opacity = 0.55 + 0.4 * Math.sin(time * 18);
      if (!struck && it.z > -speed * 0.42) {
        struck = true;
        c.live = true;
        bolt.visible = true;
        flash();
        this.cues.thunder();
        this.motes.burst(x, 0.6, it.z, 34, 13, "#a8d8ff", 2, 0.7, 0.8, 12, 10);
      }
      if (struck) {
        jit -= dt;
        if (jit <= 0) {
          jit = 0.045;
          const p = g.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < n; i++) {
            const y = (i / (n - 1)) * 48;
            const j = i ? 1.3 : 0;
            const w = 0.1 + Math.random() * 0.2;
            const px = x + (Math.random() - 0.5) * j * 1.4;
            p.setXYZ(i * 2, px - w, y, 0);
            p.setXYZ(i * 2 + 1, px + w, y, 0);
          }
          p.needsUpdate = true;
        }
      }
    };
    it.dispose = () => {
      [ringG, beamG, g].forEach((q) => q.dispose());
      [warn, beamM, boltM].forEach((q) => q.dispose());
    };
    return it;
  }

  ring(x: number, y: number, z: number): Item {
    const it = this.item(z);
    const m = this.mesh(this.geo.ring, this.mat.marble);
    m.position.set(x, y, 0);
    it.g.add(m);
    it.ring = { x, y, R: 5.6, r: 1 };
    it.thread = { x, w: 4, y, h: 4, points: 150, label: "Through the ring" };
    const spin = Math.random() < 0.5 ? 1 : -1;
    it.update = (dt) => {
      m.rotation.z += dt * 0.9 * spin;
    };
    return it;
  }

  /** Falls out of the sun onto the given point as it reaches the player. */
  meteor(x: number, y: number, z: number): Item {
    const c = cap(V(x, y), V(x, y), 1.5);
    const it = this.item(z, [c]);
    const g = new THREE.IcosahedronGeometry(1.35, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.18 * Math.sin(p.getX(i) * 5 + p.getY(i) * 7 + p.getZ(i) * 3);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    const mt = new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 1.25, 0.12) });
    const m = new THREE.Mesh(g, mt);
    m.layers.enable(1);
    it.g.add(m);
    let acc = 0;
    it.update = (dt) => {
      const d = Math.max(0, -it.z);
      const yy = y + d * 0.42;
      const xx = x * (1 - Math.min(1, d / 420));
      m.position.set(xx, yy, 0);
      m.rotation.x += dt * 5;
      c.a.set(xx, yy, 0);
      c.b.copy(c.a);
      acc += dt;
      while (acc > 0.016) {
        acc -= 0.016;
        this.motes.emit(xx + (Math.random() - 0.5), yy + 0.4 + Math.random() * 0.7, it.z - Math.random() * 2, (Math.random() - 0.5) * 3, 5 + Math.random() * 5, -14, Math.random() < 0.5 ? "#ff6a14" : "#ffb040", 1.6, 2.4, 0.65);
      }
    };
    it.dispose = () => {
      g.dispose();
      mt.dispose();
    };
    return it;
  }

  greatGate(z: number): Item {
    const it = this.item(z, [cap(V(-17.5, 0), V(-17.5, 25), 1.9), cap(V(17.5, 0), V(17.5, 25), 1.9)]);
    it.g.add(this.mesh(this.geo.gate, this.mat.marble));
    const s = this.mesh(this.geo.coin, this.mat.gold);
    s.scale.setScalar(3);
    s.position.set(0, 32.6, 2.6);
    it.g.add(s);
    for (const x of [-24.5, -17.5, 17.5, 24.5]) it.g.add(this.foam(x, 6));
    it.gate = true;
    return it;
  }

  scenery(z: number): Item {
    const it = this.item(z);
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = side * (52 + Math.random() * 90);
    const r = 13 + Math.random() * 20;
    const h = r * (0.55 + Math.random() * 0.8);
    const rock = this.mesh(this.geo.islets[Math.floor(Math.random() * 3)], this.mat.rock);
    rock.scale.set(r, h, r * 0.85);
    rock.position.set(x, -h * 0.06, 0);
    rock.rotation.y = Math.random() * 6.28;
    it.g.add(rock, this.foam(x, r * 1.35));
    if (Math.random() < 0.62) {
      const t = this.mesh(this.geo.temple, this.mat.marble);
      const s = r / 19;
      t.scale.setScalar(s);
      t.position.set(x, h * 0.5, 0);
      t.rotation.y = side * -0.5 + (Math.random() - 0.5) * 0.7;
      it.g.add(t);
    }
    // a drowned colonnade between islet and flight path
    if (Math.random() < 0.55) {
      const cx = side * (24 + Math.random() * 12);
      const n = 2 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const tall = Math.random() < 0.5;
        const c = this.mesh(tall ? this.geo.column : this.geo.broken[Math.floor(Math.random() * 3)], this.mat.marble);
        c.position.set(cx, tall ? -Math.random() * 5 : 0, -i * 9);
        it.g.add(c, this.foam(cx, 4.4, -i * 9));
      }
    }
    return it;
  }
}

const ab = new THREE.Vector3();
const ap = new THREE.Vector3();
/** Distance from a point to a capsule's surface. */
export function capDistance(p: THREE.Vector3, c: Cap) {
  ab.subVectors(c.b, c.a);
  ap.subVectors(p, c.a);
  const l = ab.lengthSq();
  const t = l ? THREE.MathUtils.clamp(ap.dot(ab) / l, 0, 1) : 0;
  return ap.addScaledVector(ab, -t).length() - c.r;
}
