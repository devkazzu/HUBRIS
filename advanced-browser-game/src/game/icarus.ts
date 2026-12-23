import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { airy } from "./environment";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Smooth tapered tube through points, for limbs and torso. */
function limb(points: THREE.Vector3[], radii: [number, number][], seg = 14, steps = 18) {
  const curve = new THREE.CatmullRomCurve3(points);
  const pos: number[] = [];
  const idx: number[] = [];
  const side = V(1, 0, 0);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const ref = Math.abs(tan.x) > 0.85 ? V(0, 0, 1) : side;
    const b = V(0, 0, 0).crossVectors(tan, ref).normalize();
    const a = V(0, 0, 0).crossVectors(b, tan).normalize();
    const f = t * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(f));
    const u = THREE.MathUtils.smoothstep(f - k, 0, 1);
    const cap = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 14)));
    const rx = (radii[k][0] + (radii[k + 1][0] - radii[k][0]) * u) * cap;
    const ry = (radii[k][1] + (radii[k + 1][1] - radii[k][1]) * u) * cap;
    for (let j = 0; j <= seg; j++) {
      const an = (j / seg) * Math.PI * 2;
      const c = Math.cos(an) * rx;
      const s = Math.sin(an) * ry;
      pos.push(p.x + a.x * c + b.x * s, p.y + a.y * c + b.y * s, p.z + a.z * c + b.z * s);
    }
  }
  const w = seg + 1;
  for (let i = 0; i < steps; i++)
    for (let j = 0; j < seg; j++) {
      const q = i * w + j;
      idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
  const g = new THREE.SphereGeometry(r, 16, 12).scale(sx, sy, sz).translate(x, y, z);
  g.deleteAttribute("uv");
  return g;
};

function bodyGeometry() {
  const parts: THREE.BufferGeometry[] = [
    limb(
      [V(0, -0.5, 0.62), V(0, -0.28, 0.36), V(0, 0.0, 0.05), V(0, 0.2, -0.3), V(0, 0.3, -0.52)],
      [[0.13, 0.12], [0.24, 0.2], [0.2, 0.15], [0.33, 0.22], [0.3, 0.17], [0.09, 0.09]],
      18, 26,
    ),
    limb([V(0, 0.24, -0.45), V(0, 0.36, -0.66), V(0, 0.42, -0.76)], [[0.1, 0.1], [0.085, 0.085], [0.08, 0.08]]),
    ball(0.17, 0, 0.47, -0.82, 0.9, 1.08, 1.05),
  ];
  // curls
  for (let i = 0; i < 26; i++) {
    const a = i * 2.399;
    const h = 1 - (i / 26) * 1.15;
    const r = Math.sqrt(Math.max(0, 1 - h * h));
    parts.push(ball(0.062, Math.cos(a) * r * 0.16, 0.5 + h * 0.15, -0.79 + Math.sin(a) * r * 0.16));
  }
  for (const s of [-1, 1]) {
    parts.push(ball(0.15, s * 0.11, -0.4, 0.55, 1, 0.95, 1.2));
    parts.push(
      limb(
        [V(s * 0.12, -0.42, 0.52), V(s * 0.15, -0.66, 1.0), V(s * 0.13, -0.78, 1.45), V(s * 0.1, -0.98, 1.95), V(s * 0.09, -1.1, 2.24)],
        [[0.13, 0.14], [0.16, 0.16], [0.115, 0.12], [0.085, 0.09], [0.11, 0.115], [0.06, 0.065], [0.045, 0.05], [0.05, 0.035], [0.03, 0.02]],
        12, 26,
      ),
    );
    parts.push(
      limb(
        [V(s * 0.24, 0.2, -0.32), V(s * 0.6, 0.24, -0.46), V(s * 1.0, 0.36, -0.52), V(s * 1.36, 0.46, -0.6)],
        [[0.09, 0.1], [0.105, 0.105], [0.075, 0.08], [0.07, 0.075], [0.045, 0.05], [0.05, 0.03]],
        10, 18,
      ),
    );
  }
  return mergeGeometries(parts);
}

function featherGeometry() {
  const rows = 9;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const white = new THREE.Color("#fffaf0");
  const shade = new THREE.Color("#d9cdbb");
  const gold = new THREE.Color("#f0a93a");
  const c = new THREE.Color();
  for (let i = 0; i < rows; i++) {
    const t = i / (rows - 1);
    const w = 0.125 * Math.pow(Math.sin(Math.min(1, t * 1.05 + 0.1) * Math.PI * 0.94), 0.55) * (t > 0.99 ? 0.15 : 1);
    [-1, -0.42, 0, 0.55, 1].forEach((u) => {
      const lead = u > 0 ? 0.75 : 1.1;
      pos.push(u * w * lead, t, -0.07 * t * t - Math.abs(u) * 0.022);
      c.copy(white).lerp(shade, Math.abs(u) < 0.1 ? 0.8 : Math.abs(u) > 0.9 ? 0.35 : 0);
      c.lerp(gold, THREE.MathUtils.smoothstep(t, 0.62, 0.98) * 0.85);
      c.toArray(col, col.length);
    });
  }
  for (let i = 0; i < rows - 1; i++)
    for (let j = 0; j < 4; j++) {
      const a = i * 5 + j;
      idx.push(a, a + 1, a + 5, a + 1, a + 6, a + 5);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

interface Quill {
  s: number;
  len: number;
  wid: number;
  angle: number;
  lift: number;
  /** Order in which this feather is lost, 0..1. Outer flight feathers go first. */
  loss: number;
}

function quills(): Quill[] {
  const q: Quill[] = [];
  const row = (n: number, s0: number, s1: number, len: (t: number) => number, wid: number, lift: number, keep: number) => {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const s = s0 + (s1 - s0) * t;
      const angle = 0.04 + Math.pow(THREE.MathUtils.clamp((s - 0.12) / 0.88, 0, 1), 1.7) * 1.32;
      q.push({ s, len: len(s), wid, angle, lift, loss: keep + (((i * 7) % n) / n) * (1 - keep) });
    }
  };
  row(24, 0.03, 1, (s) => 1.05 + 0.95 * Math.pow(Math.sin(Math.min(1, s * 0.98) * Math.PI * 0.62), 2) + s * 0.25, 1.35, 0, 0);
  row(19, 0.02, 0.97, (s) => 0.72 + 0.4 * s, 1.15, 0.05, 0.35);
  row(17, 0.0, 0.95, (s) => 0.44 + 0.2 * s, 0.95, 0.09, 0.65);
  row(15, 0.0, 0.92, () => 0.25, 0.8, 0.12, 0.8);
  return q;
}

const L1 = 1.25;
const L2 = 1.6;

export class Icarus {
  root = new THREE.Group();
  /** Rolls and pitches inside root. */
  pose = new THREE.Group();
  tips = [V(0, 0, 0), V(0, 0, 0)];
  featherGeo = featherGeometry();
  featherMat: THREE.MeshStandardMaterial;
  heat = 0;
  wax = 1;
  flapDrive = 0;
  fold = 0;
  tumble = 0;

  private quills = quills();
  private wings: THREE.InstancedMesh;
  private phase = 0;
  private flap = 0;
  private sashes: Sash[] = [];
  private m = new THREE.Matrix4();
  private d = V(0, 0, 0);
  private n = V(0, 0, 0);
  private w = V(0, 0, 0);
  private p = V(0, 0, 0);
  private a = V(0, 0, 0);
  private trail = V(0, -0.7, 0.71);

  constructor(scene: THREE.Scene) {
    const gold = airy(new THREE.MeshStandardMaterial({ color: "#e2a552", metalness: 1, roughness: 0.42, emissive: "#5a2a08", emissiveIntensity: 0.35 }), { rim: 1.6 });
    this.featherMat = airy(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, emissive: "#ffffff", emissiveIntensity: 0.1 }),
      { rim: 0.9 },
    );
    const cloth = airy(new THREE.MeshStandardMaterial({ color: "#9c0d1a", roughness: 0.75, side: THREE.DoubleSide, emissive: "#7a0a14", emissiveIntensity: 0.3 }), { rim: 0.12 });

    this.pose.add(new THREE.Mesh(bodyGeometry(), gold));
    const kilt = mergeGeometries([
      limb([V(0, -0.16, 0.24), V(0, -0.38, 0.5), V(0, -0.5, 0.7)], [[0.23, 0.18], [0.26, 0.22], [0.27, 0.23]], 18, 10),
      limb([V(-0.27, 0.2, -0.3), V(-0.05, 0.16, 0.0), V(0.2, -0.14, 0.26)], [[0.07, 0.12], [0.09, 0.15], [0.08, 0.13]], 8, 12),
    ]);
    this.pose.add(new THREE.Mesh(kilt, cloth));

    this.wings = new THREE.InstancedMesh(this.featherGeo, this.featherMat, this.quills.length * 2);
    this.wings.frustumCulled = false;
    this.pose.add(this.wings);
    this.root.add(this.pose);
    this.root.scale.setScalar(0.72);
    scene.add(this.root);
    for (const [x, len] of [[-0.24, 0.95], [0.24, 1.35]]) {
      const s = new Sash(V(x, -0.22, 0.5), len, cloth);
      this.sashes.push(s);
      scene.add(s.mesh);
    }
    this.root.traverse((o) => o.layers.enable(1));
  }

  update(dt: number, vx: number, vy: number, speed: number, time: number) {
    const drive = THREE.MathUtils.clamp(vy / 14, -1, 1);
    this.flapDrive += (Math.max(0, drive) - this.flapDrive) * Math.min(1, dt * 6);
    const folding = THREE.MathUtils.clamp(-drive * 0.75 + this.tumble, 0, 1);
    this.fold += (folding - this.fold) * Math.min(1, dt * 7);
    this.phase += dt * (4.2 + this.flapDrive * 9);
    const amp = 0.16 + this.flapDrive * 0.42;
    this.flap = Math.sin(this.phase) * amp;
    const lag = Math.sin(this.phase - 0.95) * amp;
    const a1 = 0.3 + this.flap - this.fold * 0.1;
    const a2 = a1 - 0.3 + lag * 0.9 - this.fold * 0.35;
    const sweep = this.fold * 0.75;

    const count = this.quills.length;
    let i = 0;
    for (const side of [-1, 1]) {
      const bank = THREE.MathUtils.clamp(vx * side * -0.008, -0.16, 0.16);
      const c1 = Math.cos(a1 + bank);
      const s1 = Math.sin(a1 + bank);
      const c2 = Math.cos(a2 + bank);
      const s2 = Math.sin(a2 + bank);
      for (let k = 0; k < count; k++, i++) {
        const q = this.quills[k];
        const along = q.s * (L1 + L2);
        const inner = Math.min(along, L1);
        const outer = Math.max(0, along - L1);
        const cs = Math.cos(sweep);
        const sn = Math.sin(sweep);
        this.p.set(
          side * (0.16 + c1 * inner + c2 * cs * outer),
          0.2 + s1 * inner + s2 * outer - sn * outer * 0.4,
          -0.24 - inner * 0.16 + outer * (0.06 + sn * 0.7),
        );
        const mix = THREE.MathUtils.smoothstep(along, L1 - 0.35, L1 + 0.35);
        const ca = c1 + (c2 - c1) * mix;
        const sa = s1 + (s2 - s1) * mix;
        this.a.set(side * ca, sa, sn * mix * 0.8).normalize();
        const ang = q.angle * (1 - this.fold * 0.45) + Math.sin(time * 9 + q.s * 13 + k) * 0.012;
        this.d.copy(this.trail).multiplyScalar(Math.cos(ang)).addScaledVector(this.a, Math.sin(ang)).normalize();
        this.n.crossVectors(this.d, this.a).multiplyScalar(side).normalize();
        this.w.crossVectors(this.d, this.n);
        this.p.addScaledVector(this.n, q.lift + (k % 2) * 0.008);
        // feather k is gone once wax drops past its loss threshold
        const alive = THREE.MathUtils.clamp((this.wax * 1.12 - (1 - q.loss)) * 12 + 0.6, 0, 1);
        const len = q.len * alive;
        const wid = q.wid * alive;
        this.m.makeBasis(this.w.multiplyScalar(wid || 1e-4), this.d.multiplyScalar(len || 1e-4), this.n);
        this.m.setPosition(this.p);
        this.wings.setMatrixAt(i, this.m);
        if (k === 23) this.tips[side < 0 ? 0 : 1].copy(this.p).addScaledVector(this.d, 0.9);
      }
    }
    this.wings.instanceMatrix.needsUpdate = true;
    this.featherMat.emissive.setRGB(1, 0.92 - this.heat * 0.55, 0.82 - this.heat * 0.72);
    this.featherMat.emissiveIntensity = 0.1 + this.heat * (0.55 + 0.15 * Math.sin(time * 22));

    this.root.updateMatrixWorld();
    for (const t of this.tips) t.applyMatrix4(this.pose.matrixWorld);
    for (const s of this.sashes) s.update(dt, this.pose.matrixWorld, speed, time);
  }

  setVisible(on: boolean) {
    this.root.visible = on;
    for (const s of this.sashes) s.mesh.visible = on;
  }
}

/** A strip of cloth pinned at the hip and dragged by the wind. */
class Sash {
  mesh: THREE.Mesh;
  private pts: THREE.Vector3[] = [];
  private old: THREE.Vector3[] = [];
  private n = 15;
  private seg: number;
  private anchor = V(0, 0, 0);
  private tmp = V(0, 0, 0);

  constructor(private local: THREE.Vector3, len: number, mat: THREE.Material) {
    this.seg = (len * 2.5) / this.n;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.n * 6), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.n * 6), 3));
    const idx: number[] = [];
    for (let i = 0; i < this.n; i++) {
      this.pts.push(V(0, 0, i * this.seg));
      this.old.push(V(0, 0, i * this.seg));
      if (i < this.n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(1);
  }

  reset(m: THREE.Matrix4) {
    this.anchor.copy(this.local).applyMatrix4(m);
    this.pts.forEach((p, i) => {
      p.copy(this.anchor);
      p.z += i * this.seg;
      this.old[i].copy(p);
    });
  }

  update(dt: number, m: THREE.Matrix4, speed: number, time: number) {
    this.anchor.copy(this.local).applyMatrix4(m);
    if (this.anchor.distanceToSquared(this.pts[0]) > 9) this.reset(m);
    const wind = 6 + speed * 0.9;
    const h = Math.min(dt, 1 / 40);
    for (let i = 1; i < this.n; i++) {
      const p = this.pts[i];
      const o = this.old[i];
      this.tmp.copy(p);
      const k = i / this.n;
      const vx = (p.x - o.x) * 0.95 + Math.sin(time * 8 - i * 0.75 + this.local.x * 20) * 42 * k * h * h;
      const vy = (p.y - o.y) * 0.95 + (Math.sin(time * 9.5 - i * 0.9 + this.local.x * 31) * 55 * k - 5) * h * h;
      const vz = (p.z - o.z) * 0.95 + wind * h * h * 3;
      p.x += vx;
      p.y += vy;
      p.z += vz;
      o.copy(this.tmp);
    }
    this.pts[0].copy(this.anchor);
    for (let it = 0; it < 5; it++)
      for (let i = 1; i < this.n; i++) {
        const a = this.pts[i - 1];
        const b = this.pts[i];
        this.tmp.subVectors(b, a);
        const l = this.tmp.length() || 1e-5;
        this.tmp.multiplyScalar((l - this.seg) / l);
        if (i === 1) b.sub(this.tmp);
        else {
          a.addScaledVector(this.tmp, 0.4);
          b.addScaledVector(this.tmp, -0.6);
        }
      }
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < this.n; i++) {
      const p = this.pts[i];
      const t = i / (this.n - 1);
      const w = 0.055 + 0.075 * Math.sin(t * 2.6);
      const tw = Math.sin(time * 3 - i * 0.35 + this.local.x * 9) * 0.55;
      const cx = Math.cos(tw) * w;
      const cy = Math.sin(tw) * w;
      pos.setXYZ(i * 2, p.x - cx, p.y - cy, p.z);
      pos.setXYZ(i * 2 + 1, p.x + cx, p.y + cy, p.z);
    }
    pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}
