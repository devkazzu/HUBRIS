import * as THREE from "three";

/** One leg of the flight. Island names follow Ovid's route for Icarus. */
export interface Leg {
  name: string;
  hint: string;
  speed: number;
  spacing: number;
  length: number;
  columns: number;
  patterns: Partial<Record<PatternName, number>>;
  sky: SkyDef;
}

export type PatternName =
  | "slalom"
  | "broken"
  | "gate"
  | "topple"
  | "bolt"
  | "ring"
  | "meteor";

interface SkyDef {
  zenith: string;
  mid: string;
  horizon: string;
  sun: string;
  cloudLit: string;
  cloudShade: string;
  deep: string;
  shallow: string;
  key: string;
  elevation: number;
  azimuth: number;
  sunSize: number;
  glow: number;
  cover: number;
  stars: number;
  eclipse: number;
  keyPower: number;
  fill: number;
  rays: number;
  fog: number;
  exposure: number;
}

export const LEGS: Leg[] = [
  {
    name: "Crete",
    hint: "Weave between the columns.",
    speed: 38, spacing: 60, length: 1250, columns: 2,
    patterns: { slalom: 3, broken: 1 },
    sky: {
      zenith: "#2a6ba6", mid: "#86b6d0", horizon: "#ffcfae", sun: "#ffdca8",
      cloudLit: "#fff0e0", cloudShade: "#8f9fbd", deep: "#07384c", shallow: "#1f8f8c",
      key: "#ffe2bf", elevation: 13, azimuth: 10, sunSize: 0.05, glow: 1, cover: 0.5,
      stars: 0, eclipse: 0, keyPower: 3.4, fill: 0.75, rays: 0.8, fog: 0.0042, exposure: 0.92,
    },
  },
  {
    name: "Paros",
    hint: "Stone lintels. Go under or over.",
    speed: 43, spacing: 56, length: 1450, columns: 3,
    patterns: { slalom: 3, broken: 1, gate: 3 },
    sky: {
      zenith: "#0b4fae", mid: "#3c93dc", horizon: "#c4e6f4", sun: "#fff3da",
      cloudLit: "#ffffff", cloudShade: "#8fb2d6", deep: "#033f70", shallow: "#0fa6b0",
      key: "#fff7e6", elevation: 24, azimuth: -14, sunSize: 0.042, glow: 0.9, cover: 0.44,
      stars: 0, eclipse: 0, keyPower: 4, fill: 0.85, rays: 0.6, fog: 0.0036, exposure: 0.86,
    },
  },
  {
    name: "Delos",
    hint: "The columns are falling. Fly to the open side.",
    speed: 48, spacing: 55, length: 1600, columns: 3,
    patterns: { slalom: 2, broken: 1, gate: 2, topple: 4 },
    sky: {
      zenith: "#3d5788", mid: "#d99a62", horizon: "#ffb765", sun: "#ffab48",
      cloudLit: "#ffd59a", cloudShade: "#7d5f78", deep: "#16303f", shallow: "#6f7d52",
      key: "#ffc27a", elevation: 9, azimuth: 8, sunSize: 0.07, glow: 1.15, cover: 0.52,
      stars: 0, eclipse: 0, keyPower: 3.8, fill: 0.7, rays: 1, fog: 0.0044, exposure: 0.85,
    },
  },
  {
    name: "Samos",
    hint: "Lightning strikes where the sea glows.",
    speed: 53, spacing: 54, length: 1800, columns: 3,
    patterns: { slalom: 2, gate: 2, topple: 2, bolt: 4 },
    sky: {
      zenith: "#16232c", mid: "#37505b", horizon: "#9db5a9", sun: "#dbe6c4",
      cloudLit: "#a7bab4", cloudShade: "#1e2f38", deep: "#061b20", shallow: "#25665d",
      key: "#d6e6d8", elevation: 15, azimuth: -8, sunSize: 0.03, glow: 0.6, cover: 0.7,
      stars: 0, eclipse: 0, keyPower: 2.6, fill: 0.8, rays: 0.8, fog: 0.0056, exposure: 1,
    },
  },
  {
    name: "Lebinthos",
    hint: "Turning rings. Thread the middle for a bonus.",
    speed: 58, spacing: 54, length: 1950, columns: 3,
    patterns: { slalom: 2, gate: 2, topple: 2, bolt: 1, ring: 4 },
    sky: {
      zenith: "#0c1444", mid: "#51408f", horizon: "#ff7350", sun: "#ff6236",
      cloudLit: "#ff9a86", cloudShade: "#2c2660", deep: "#0a1238", shallow: "#6a3f7d",
      key: "#ffa283", elevation: 6, azimuth: 5, sunSize: 0.11, glow: 1, cover: 0.46,
      stars: 0.6, eclipse: 0, keyPower: 3, fill: 0.8, rays: 0.8, fog: 0.004, exposure: 0.95,
    },
  },
  {
    name: "Helios",
    hint: "The sun has noticed you. Dodge the fire.",
    speed: 63, spacing: 54, length: 2200, columns: 3,
    patterns: { slalom: 2, gate: 2, topple: 2, bolt: 1, ring: 2, meteor: 4 },
    sky: {
      zenith: "#04050c", mid: "#1c1128", horizon: "#8a3214", sun: "#ffd29a",
      cloudLit: "#c0582c", cloudShade: "#0d0a16", deep: "#04060d", shallow: "#5c1f0c",
      key: "#ffc48f", elevation: 14, azimuth: 0, sunSize: 0.115, glow: 0.75, cover: 0.46,
      stars: 1, eclipse: 1, keyPower: 2.8, fill: 0.9, rays: 0.32, fog: 0.004, exposure: 1.05,
    },
  },
];

const v = (x = 0) => ({ value: x });
const c = () => ({ value: new THREE.Color() });

/** Uniforms shared by every material in the world. */
export const U = {
  uTime: v(),
  uScroll: v(),
  uFlash: v(),
  uZenith: c(),
  uMid: c(),
  uHorizon: c(),
  uSunCol: c(),
  uCloudLit: c(),
  uCloudShade: c(),
  uDeep: c(),
  uShallow: c(),
  uSunDir: { value: new THREE.Vector3(0, 0.2, -1) },
  uSunSize: v(0.05),
  uGlow: v(1),
  uCover: v(0.5),
  uStars: v(),
  uEclipse: v(),
  uFog: v(0.004),
};

export class SkyState {
  key = new THREE.Color();
  keyPower = 3;
  fill = 1;
  rays = 1;
  exposure = 1;

  private tmp = new THREE.Color();
  private dir = new THREE.Vector3();

  /** Move the live sky toward a leg's sky. k = 1 snaps. */
  approach(index: number, k: number) {
    const s = LEGS[index % LEGS.length].sky;
    const col = (t: THREE.Color, hex: string) => t.lerp(this.tmp.set(hex), k);
    col(U.uZenith.value, s.zenith);
    col(U.uMid.value, s.mid);
    col(U.uHorizon.value, s.horizon);
    col(U.uSunCol.value, s.sun);
    col(U.uCloudLit.value, s.cloudLit);
    col(U.uCloudShade.value, s.cloudShade);
    col(U.uDeep.value, s.deep);
    col(U.uShallow.value, s.shallow);
    col(this.key, s.key);
    const e = THREE.MathUtils.degToRad(s.elevation);
    const a = THREE.MathUtils.degToRad(s.azimuth);
    this.dir.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    U.uSunDir.value.lerp(this.dir, k).normalize();
    const num = (from: number, to: number) => from + (to - from) * k;
    U.uSunSize.value = num(U.uSunSize.value, s.sunSize);
    U.uGlow.value = num(U.uGlow.value, s.glow);
    U.uCover.value = num(U.uCover.value, s.cover);
    U.uStars.value = num(U.uStars.value, s.stars);
    U.uEclipse.value = num(U.uEclipse.value, s.eclipse);
    U.uFog.value = num(U.uFog.value, s.fog);
    this.keyPower = num(this.keyPower, s.keyPower);
    this.fill = num(this.fill, s.fill);
    this.rays = num(this.rays, s.rays);
    this.exposure = num(this.exposure, s.exposure);
  }
}
