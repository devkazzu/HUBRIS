import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FontLoader } from "three/examples/jsm/loaders/FontLoader.js";
import { TextGeometry } from "three/examples/jsm/geometries/TextGeometry.js";
import titleFont from "./titleFont.json";
import { airy } from "./environment";

/* ---------- procedural marble with gold-filled cracks ---------- */

function tileNoise(period: number, seed: number) {
  const g = new Float32Array(period * period);
  let s = seed;
  for (let i = 0; i < g.length; i++) g[i] = (s = (s * 16807) % 2147483647) / 2147483647;
  const m = (n: number) => ((n % period) + period) % period;
  return (x: number, y: number) => {
    x *= period;
    y *= period;
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    let fx = x - xi;
    let fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const x0 = m(xi);
    const x1 = m(xi + 1);
    const y0 = m(yi) * period;
    const y1 = m(yi + 1) * period;
    const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * fx;
    const b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * fx;
    return a + (b - a) * fy;
  };
}

function marbleMaps() {
  const N = 512;
  const oct = [4, 8, 16, 32, 64].map((p, i) => tileNoise(p, 911 + i * 37));
  const fbm = (x: number, y: number) => {
    let a = 0.5;
    let s = 0;
    for (const o of oct) {
      s += a * o(x, y);
      a *= 0.5;
    }
    return s / 0.97;
  };
  const col = new Uint8Array(N * N * 4);
  const mr = new Uint8Array(N * N * 4);
  const seams = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const w = y / N;
      const wx = fbm(u + 0.3, w) - 0.5;
      const wy = fbm(u, w + 0.6) - 0.5;
      seams[y * N + x] = fbm(u + 0.5 + wy * 0.35, w + 0.2 + wx * 0.35) - 0.5;
    }
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const w = y / N;
      const wx = fbm(u + 0.3, w) - 0.5;
      const wy = fbm(u, w + 0.6) - 0.5;
      const a = fbm(u + wx * 0.5, w + wy * 0.5);
      // divide by slope so gold seams keep an even width
      const b = seams[y * N + x];
      const slope = Math.hypot(seams[y * N + ((x + 1) % N)] - b, seams[((y + 1) % N) * N + x] - b);
      const grey = Math.pow(1 - Math.min(1, Math.abs(a - 0.5) * 9), 2) * 0.5 + (0.5 - fbm(u, w)) * 0.25;
      const seam = Math.max(0, 1 - Math.abs(b) / (Math.max(slope, 0.0012) * 2.6));
      const mask = THREE.MathUtils.smoothstep(oct[0](u + 0.13, w + 0.41) * 0.7 + oct[1](u, w) * 0.3, 0.5, 0.6);
      const gold = Math.min(1, seam * 1.6) * mask;
      const i = (y * N + x) * 4;
      const mix = (p: number, q: number, k: number) => p + (q - p) * k;
      const gv = THREE.MathUtils.clamp(grey, 0, 1);
      col[i] = mix(mix(240, 128, gv), 255, gold);
      col[i + 1] = mix(mix(235, 136, gv), 178, gold);
      col[i + 2] = mix(mix(226, 150, gv), 72, gold);
      col[i + 3] = 255;
      mr[i + 1] = mix(118 + gv * 60, 70, gold);
      mr[i + 2] = gold * 255;
      mr[i + 3] = 255;
    }
  const tex = (d: Uint8Array<ArrayBuffer>, srgb: boolean) => {
    const t = new THREE.DataTexture(d, N, N);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: tex(col, true), mr: tex(mr, false) };
}

export function makeMaterials() {
  const { map, mr } = marbleMaps();
  return {
    marble: airy(
      new THREE.MeshStandardMaterial({ map, metalnessMap: mr, roughnessMap: mr, metalness: 1, roughness: 1 }),
      { rim: 1.1, vein: 0.55, wet: true },
    ),
    rock: airy(new THREE.MeshStandardMaterial({ map, color: "#b9a68c", roughness: 0.95, vertexColors: true, flatShading: true }), {
      rim: 0.35,
      wet: true,
    }),
    gold: airy(
      new THREE.MeshStandardMaterial({ color: "#f0b445", metalness: 1, roughness: 0.24, emissive: "#c8741a", emissiveIntensity: 0.28 }),
      { rim: 1.4 },
    ),
    amber: airy(
      new THREE.MeshStandardMaterial({ color: "#ffa51f", metalness: 0, roughness: 0.18, emissive: "#ff8a0a", emissiveIntensity: 1.1 }),
      { rim: 1.4 },
    ),
  };
}
export type Materials = ReturnType<typeof makeMaterials>;

/* ---------- geometry ---------- */

const TILE = 9;

/** Texture coordinates from the dominant axis, at world scale. */
function boxUV(geo: THREE.BufferGeometry, ox = 0, oy = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const [a, b] = az >= ax && az >= ay ? [x, y] : ax >= ay ? [z, y] : [x, z];
    uv[i * 2] = a / TILE + ox;
    uv[i * 2 + 1] = b / TILE + oy;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
  boxUV(new THREE.BoxGeometry(w, h, d).translate(x, y, z), x * 0.13, y * 0.07);

/** Fluted shaft with drum joints, slight swelling, and an optional snapped top. */
function shaft(h: number, r0: number, r1: number, broken = false, perFlute = 3) {
  const flutes = 20;
  const cols = flutes * perFlute;
  const rows: { y: number; k: number }[] = [{ y: -2, k: 1 }];
  const drum = 4.6;
  for (let y = drum; y < h - 1.6; y += drum) rows.push({ y: y - 0.07, k: 1 }, { y, k: 0.955 }, { y: y + 0.07, k: 1 });
  rows.push({ y: h, k: 1 });
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  rows.forEach(({ y, k }, ri) => {
    const t = THREE.MathUtils.clamp(y / h, 0, 1);
    const rad = (r0 + (r1 - r0) * Math.pow(t, 1.5)) * k;
    for (let i = 0; i <= cols; i++) {
      const a = (i / cols) * Math.PI * 2;
      const flute = Math.abs(Math.sin((a * flutes) / 2));
      const r = rad * (1 - 0.085 * flute);
      let yy = y;
      if (broken && ri === rows.length - 1)
        yy += Math.sin(a + 0.7) * 1.1 + Math.sin(a * 3 + 2) * 0.35 + Math.sin(a * 7) * 0.22;
      pos.push(Math.sin(a) * r, yy, -Math.cos(a) * r);
      uv.push((i / cols) * ((Math.PI * 2 * r0) / TILE), yy / TILE);
    }
  });
  const w = cols + 1;
  for (let r = 0; r < rows.length - 1; r++)
    for (let i = 0; i < cols; i++) {
      const a = r * w + i;
      idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const parts = [g.toNonIndexed()];
  if (broken) {
    const base = (rows.length - 1) * w;
    const cp: number[] = [];
    for (let i = 0; i < cols; i++) {
      const at = (j: number) => pos.slice((base + j) * 3, (base + j) * 3 + 3);
      cp.push(...at(i), 0.2, h - 0.35, 0.1, ...at(i + 1));
    }
    const c = new THREE.BufferGeometry();
    c.setAttribute("position", new THREE.Float32BufferAttribute(cp, 3));
    c.setAttribute("normal", new THREE.Float32BufferAttribute(cp.map((_, i) => (i % 3 === 1 ? 0.94 : 0.24)), 3));
    parts.push(boxUV(c));
  }
  return mergeGeometries(parts);
}

function column(h: number, r = 1.5, perFlute = 3) {
  const lathe = new THREE.LatheGeometry(
    [
      [r * 0.86, h - 2.2], [r * 0.9, h - 2.1], [r * 0.86, h - 2],
      [r * 0.95, h - 1.8], [r * 1.22, h - 1.35], [r * 1.36, h - 1], [r * 1.36, h - 0.9], [0, h - 0.9],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    28,
  );
  return mergeGeometries([
    shaft(h - 2, r, r * 0.84, false, perFlute),
    boxUV(lathe),
    box(r * 2.95, 0.9, r * 2.95, 0, h - 0.45, 0),
    box(r * 3, 1.6, r * 3, 0, -0.45, 0),
    box(r * 2.5, 0.5, r * 2.5, 0, 0.55, 0),
  ]);
}

function entablature(w: number, y: number, d = 2.6) {
  const parts = [
    box(w, 0.95, d * 0.84, 0, y + 0.47, 0),
    box(w, 0.16, d * 0.94, 0, y + 1.0, 0),
    box(w, 0.9, d * 0.8, 0, y + 1.5, 0),
    box(w + 0.7, 0.32, d * 1.2, 0, y + 2.1, 0),
    box(w + 1.0, 0.18, d * 1.32, 0, y + 2.35, 0),
  ];
  const n = Math.round(w / 1.7);
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + 0.35 + ((w - 0.7) * i) / n;
    for (const o of [-0.24, 0, 0.24]) parts.push(box(0.16, 0.86, d * 0.96, x + o, y + 1.5, 0));
  }
  return parts;
}

function pediment(w: number, y: number, rise: number, d: number) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(0, rise);
  s.closePath();
  const inner = new THREE.ExtrudeGeometry(s, { depth: d * 0.7, bevelEnabled: false }).translate(0, y, -d * 0.35);
  const parts = [boxUV(inner)];
  const len = Math.hypot(w / 2, rise);
  const ang = Math.atan2(rise, w / 2);
  for (const sgn of [-1, 1]) {
    const b = new THREE.BoxGeometry(len + 0.6, 0.55, d * 1.25);
    b.rotateZ(-sgn * ang).translate((sgn * w) / 4, y + rise / 2 + 0.2, 0);
    parts.push(boxUV(b));
  }
  return parts;
}

function islet(seed: number) {
  const g = new THREE.IcosahedronGeometry(1, 17);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const uv = new Float32Array(p.count * 2);
  const v = new THREE.Vector3();
  const na = tileNoise(16, 77 + Math.floor(seed * 100));
  const nb = tileNoise(32, 143 + Math.floor(seed * 100));
  const rock = new THREE.Color("#d8c7ab");
  const cleft = new THREE.Color("#7d6a58");
  const moss = new THREE.Color("#7c8a45");
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const a = Math.atan2(v.z, v.x) / (Math.PI * 2) + 0.5;
    // vertical buttresses cut into the cliff, softened toward the poles
    const eq = Math.sqrt(Math.max(0, 1 - v.y * v.y));
    const big = na(a, v.y * 0.06 + 0.3) - 0.5;
    const ridge = Math.abs(nb(a * 1, v.y * 0.05 + 0.1) - 0.5) * 2;
    const small = nb(a * 2, v.y * 0.4) - 0.5;
    const k = 1 + (big * 0.55 + (ridge - 0.5) * 0.24 + small * 0.09) * eq;
    v.x *= k;
    v.z *= k;
    v.y += (Math.round(v.y * 6) / 6 - v.y) * 0.45 + big * 0.12 * eq;
    if (v.y > 0.55) v.y = 0.55 + (v.y - 0.55) * 0.1 + small * 0.03;
    c.copy(cleft).lerp(rock, THREE.MathUtils.smoothstep(ridge + small * 0.4, 0.05, 0.55));
    c.lerp(moss, THREE.MathUtils.smoothstep(v.y + small * 0.2, 0.44, 0.56) * 0.85);
    p.setXYZ(i, v.x, v.y, v.z);
    c.toArray(col, i * 3);
    uv[i * 2] = v.x * 2;
    uv[i * 2 + 1] = v.y * 2 + v.z * 2;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function temple() {
  const parts: THREE.BufferGeometry[] = [box(20, 0.6, 13, 0, 0.3, 0), box(19, 0.6, 12, 0, 0.9, 0), box(18, 0.6, 11, 0, 1.5, 0)];
  const col = column(8, 0.62, 1);
  for (let i = 0; i < 6; i++)
    for (const z of [-4.4, 4.4]) parts.push(col.clone().translate(-7.8 + i * 3.12, 2, z));
  for (const x of [-7.8, 7.8]) for (const z of [-1.5, 1.5]) parts.push(col.clone().translate(x, 2, z));
  parts.push(box(17.6, 1.6, 10.6, 0, 10.8, 0), box(18.6, 0.4, 11.6, 0, 11.8, 0));
  parts.push(...pediment(18, 12, 3.4, 10.5));
  return mergeGeometries(parts);
}

/** The propylon that closes each leg. */
function greatGate() {
  const parts: THREE.BufferGeometry[] = [];
  const col = column(25, 1.9);
  for (const x of [-24.5, -17.5, 17.5, 24.5]) parts.push(col.clone().translate(x, 0, 0));
  const ent = mergeGeometries(entablature(36, 0, 3.2));
  ent.scale(1.5, 1.5, 1.5).translate(0, 25, 0);
  parts.push(ent, ...pediment(54, 28.8, 9.5, 4.4));
  return mergeGeometries(parts);
}

function sunDisc() {
  const parts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(1, 1, 0.2, 40).rotateX(Math.PI / 2),
    new THREE.TorusGeometry(1, 0.1, 8, 40),
    new THREE.SphereGeometry(0.42, 20, 12).scale(1, 1, 0.5).translate(0, 0, 0.1),
    new THREE.SphereGeometry(0.42, 20, 12).scale(1, 1, 0.5).translate(0, 0, -0.1),
  ];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    parts.push(
      new THREE.ConeGeometry(0.1, 0.38, 4).scale(1, 1, 1.2).translate(0, 0.66, 0).rotateZ(a),
    );
  }
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)));
}

function honeycomb() {
  const parts: THREE.BufferGeometry[] = [];
  const cell = (x: number, y: number) => {
    const outer = new THREE.Shape();
    const hole = new THREE.Path();
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const f = i ? "lineTo" : "moveTo";
      outer[f](Math.cos(a) * 0.46, Math.sin(a) * 0.46);
      hole[f](Math.cos(a) * 0.3, Math.sin(a) * 0.3);
    }
    outer.holes.push(hole);
    parts.push(new THREE.ExtrudeGeometry(outer, { depth: 0.5, bevelEnabled: false }).translate(x, y, -0.25));
    parts.push(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 6).rotateY(Math.PI / 6).rotateX(Math.PI / 2).translate(x, y, 0).toNonIndexed());
  };
  cell(0, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    cell(Math.cos(a) * 0.8, Math.sin(a) * 0.8);
  }
  return mergeGeometries(parts);
}

function stoneRing() {
  const parts: THREE.BufferGeometry[] = [];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 + 0.035;
    const g = new THREE.TorusGeometry(5.6, 0.95, 8, 5, (Math.PI * 2) / n - 0.07);
    parts.push(boxUV(g.rotateZ(a0)));
  }
  return mergeGeometries(parts);
}

function titleGeo() {
  const font = new FontLoader().parse(titleFont as never);
  const g = new TextGeometry("HUBRIS", {
    font,
    size: 9.6,
    depth: 2.4,
    curveSegments: 10,
    bevelEnabled: true,
    bevelSize: 0.16,
    bevelThickness: 0.22,
    bevelSegments: 3,
  });
  g.computeBoundingBox();
  const b = g.boundingBox!;
  g.translate(-(b.min.x + b.max.x) / 2, 0.3, -1.2);
  return { geo: boxUV(g), width: b.max.x - b.min.x };
}

export function makeGeometry() {
  const title = titleGeo();
  return {
    column: column(26),
    fallen: column(20, 1.4),
    broken: [6.5, 8.5, 10.5].map((h) => mergeGeometries([shaft(h, 1.5, 1.4, true), box(4.5, 1.6, 4.5, 0, -0.45, 0)])),
    post: column(1 + 10, 1.25),
    lintel: mergeGeometries(entablature(14, 0, 3)),
    gate: greatGate(),
    islets: [islet(1.3), islet(4.1), islet(8.6)],
    temple: temple(),
    ring: stoneRing(),
    coin: sunDisc(),
    comb: honeycomb(),
    foam: new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2),
    title: title.geo,
    titleWidth: title.width,
  };
}
export type Geometry = ReturnType<typeof makeGeometry>;
