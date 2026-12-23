import * as THREE from "three";
import { Sound } from "./audio";
import { Contrail, Motes, Post, Shed } from "./effects";
import { Sea, foamMaterial, makeSky } from "./environment";
import { Icarus } from "./icarus";
import { makeGeometry, makeMaterials } from "./marble";
import { Builder, capDistance, type Item } from "./obstacles";
import { LEGS, SkyState, U, type PatternName } from "./skies";

export type Phase = "menu" | "playing" | "paused" | "falling" | "over";

export interface Snapshot {
  phase: Phase;
  score: number;
  mult: number;
  hubris: number;
  wax: number;
  altitude: number;
  heat: number;
  wet: number;
  level: number;
  leg: string;
  nextLeg: string;
  progress: number;
  roll: number;
  coins: number;
  best: number;
  newBest: boolean;
  muted: boolean;
  cause: string;
  callout: { id: number; text: string } | null;
  banner: { id: number; level: number; name: string; hint: string } | null;
}

const LANES = [-12, -6, 0, 6, 12];
const X_MAX = 14;
const Y_MIN = 1;
const Y_MAX = 20;
export const HEAT_FROM = 14.5;
const WET_BELOW = 2.3;
const FAR = -300;
const BODY = 0.62;
const COINS = 170;

interface Coin {
  x: number;
  y: number;
  z: number;
  on: boolean;
  high: boolean;
  comb: boolean;
}

const clamp = THREE.MathUtils.clamp;
const damp = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

function readBest() {
  try {
    return Number(localStorage.getItem("hubris.best")) || 0;
  } catch {
    return 0;
  }
}

export class Engine {
  snap: Snapshot;
  private subs = new Set<() => void>();
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1200);
  private post: Post;
  private sky = new SkyState();
  private skyMesh = makeSky();
  private sea = new Sea();
  private envScene = new THREE.Scene();
  private pmrem: THREE.PMREMGenerator;
  private envRT?: THREE.WebGLRenderTarget;
  private envDue: number[] = [];
  private sun = new THREE.DirectionalLight("#fff", 3);
  private back = new THREE.DirectionalLight("#fff", 1);
  private icarus: Icarus;
  private motes = new Motes();
  private shed: Shed;
  private trails = [new Contrail(), new Contrail()];
  private build: Builder;
  private title: THREE.Group;
  private titleZ = -50;
  private coinMesh: THREE.InstancedMesh;
  private combMesh: THREE.InstancedMesh;
  private coins: Coin[] = [];
  private items: Item[] = [];
  private o = new THREE.Object3D();
  private sound = new Sound();

  private raf = 0;
  private last = 0;
  private time = 0;
  private phase: Phase = "menu";
  private pos = new THREE.Vector3(0, 10, 0);
  private vel = new THREE.Vector2();
  private aim = new THREE.Vector2(0, 9);
  private keys = new Set<string>();
  private touchDrive = false;
  private pointer: { id: number; x: number; y: number } | null = null;
  private speed = 9;
  private wax = 100;
  private hubris = 0;
  private score = 0;
  private coinCount = 0;
  private level = 0;
  private legDist = 0;
  private spawnLevel = 0;
  private nextZ = 0;
  private sceneryZ = 0;
  private safeLane = 2;
  private safeY = 8;
  private patternCount = 0;
  private safeTime = 0;
  private blink = 0;
  private rollT = 0;
  private rollCd = 0;
  private rollDir = 1;
  private rollKick = 0;
  private heat = 0;
  private wet = 0;
  private hit = 0;
  private shake = 0;
  private fade = 0;
  private fallT = 0;
  private camBlend = 0;
  private roll = 0;
  private pitch = 0;
  private quality = 0;
  private maxRatio: number;
  private slow = 0;
  private frames = 0;
  private emitT = 0;
  private uid = 0;
  private best = readBest();
  private calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private ro: ResizeObserver;
  private off: (() => void)[] = [];

  constructor(private host: HTMLElement) {
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    this.maxRatio = Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 1.75);
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" }));
    r.toneMapping = THREE.NoToneMapping;
    r.autoClear = false;
    r.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:none;display:block";
    host.appendChild(r.domElement);
    this.pmrem = new THREE.PMREMGenerator(r);

    const mat = makeMaterials();
    const geo = makeGeometry();
    const foam = foamMaterial();
    this.build = new Builder(geo, mat, foam, this.motes, {
      rumble: () => this.sound.rumble(),
      thunder: () => this.sound.thunder(),
    });

    const s = this.scene;
    s.add(this.skyMesh, this.sea.mesh, this.sun, this.back, this.back.target, this.sun.target);
    this.sun.layers.enable(1);
    this.back.layers.enable(1);
    const envSky = new THREE.Mesh(this.skyMesh.geometry, this.skyMesh.material);
    this.envScene.add(envSky);

    this.icarus = new Icarus(s);
    this.shed = new Shed(this.icarus.featherGeo, this.icarus.featherMat);
    this.motes.points.renderOrder = 8;
    s.add(this.motes.points, this.shed.mesh, this.trails[0].mesh, this.trails[1].mesh);
    this.trails.forEach((t) => (t.mesh.renderOrder = 8));

    this.title = new THREE.Group();
    const tm = new THREE.Mesh(geo.title, mat.marble);
    tm.layers.enable(1);
    this.title.add(tm);
    s.add(this.title);

    this.coinMesh = new THREE.InstancedMesh(geo.coin, mat.gold, COINS);
    this.combMesh = new THREE.InstancedMesh(geo.comb, mat.amber, 12);
    for (const m of [this.coinMesh, this.combMesh]) {
      m.frustumCulled = false;
      m.layers.enable(1);
      s.add(m);
    }
    for (let i = 0; i < COINS; i++) this.coins.push({ x: 0, y: 0, z: 0, on: false, high: false, comb: false });

    this.post = new Post(r, s, this.camera, coarse ? 2 : 4);
    this.sky.approach(0, 1);
    this.snap = this.snapshot(null, null);

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    this.bind();
    this.resetWorld();
    this.camBlend = 0;
    this.resize();
    this.makeEnv();
    this.warm();

    if (import.meta.env.DEV) (window as unknown as { hubris: Engine }).hubris = this;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  /* ---------- store ---------- */

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  };
  getSnapshot = () => this.snap;

  private snapshot(callout: Snapshot["callout"], banner: Snapshot["banner"]): Snapshot {
    const leg = LEGS[this.level % LEGS.length];
    return {
      phase: this.phase,
      score: Math.floor(this.score),
      mult: this.mult(),
      hubris: this.hubris >= 4 ? 1 : this.hubris % 1,
      wax: this.wax,
      altitude: clamp((this.pos.y - Y_MIN) / (Y_MAX - Y_MIN), 0, 1),
      heat: this.heat,
      wet: this.wet,
      level: this.level + 1,
      leg: leg.name,
      nextLeg: LEGS[(this.level + 1) % LEGS.length].name,
      progress: clamp(this.legDist / leg.length, 0, 1),
      roll: 1 - clamp(this.rollCd / 2.2, 0, 1),
      coins: this.coinCount,
      best: this.best,
      newBest: this.phase === "over" && this.score > 0 && Math.floor(this.score) >= this.best,
      muted: this.sound.muted,
      cause: this.cause,
      callout,
      banner,
    };
  }

  private emit(patch: Partial<Snapshot> = {}) {
    this.snap = { ...this.snapshot(this.snap.callout, this.snap.banner), ...patch };
    this.subs.forEach((f) => f());
  }

  private cause = "";
  private say(text: string) {
    this.emit({ callout: { id: ++this.uid, text } });
  }

  private mult() {
    return 1 + Math.floor(Math.min(4, this.hubris) + 1e-6);
  }

  private award(points: number, label?: string) {
    const p = points * this.mult();
    this.score += p;
    if (label) this.say(`${label} +${p}`);
  }

  /* ---------- commands ---------- */

  play = () => {
    this.sound.start();
    this.sound.playing = true;
    const from = this.phase === "menu" ? this.pos.clone() : null;
    this.resetWorld();
    if (from) this.pos.copy(from);
    this.phase = "playing";
    this.sound.setLevel(0);
    this.emit({ callout: null, banner: { id: ++this.uid, level: 1, name: LEGS[0].name, hint: LEGS[0].hint } });
  };

  pause = () => {
    if (this.phase !== "playing") return;
    this.phase = "paused";
    this.keys.clear();
    this.pointer = null;
    this.sound.suspend(true);
    this.emit();
  };

  resume = () => {
    if (this.phase !== "paused") return;
    this.phase = "playing";
    this.last = performance.now();
    this.sound.suspend(false);
    this.emit();
  };

  menu = () => {
    this.sound.suspend(false);
    this.sound.playing = false;
    this.phase = "menu";
    this.resetWorld();
    this.speed = 9;
    this.emit({ callout: null, banner: null });
  };

  toggleMute = () => {
    this.sound.setMuted(!this.sound.muted);
    this.emit();
  };

  barrel = () => {
    if (this.phase !== "playing" || this.rollCd > 0) return;
    this.rollT = 0.62;
    this.rollCd = 2.2;
    const ax = this.axis().x || Math.sign(this.vel.x) || 1;
    this.rollDir = ax > 0 ? 1 : -1;
    if (Math.abs(this.vel.x) > 2 || this.axis().x) this.rollKick = this.rollDir * 16;
    if (this.touchDrive) this.aim.x = clamp(this.aim.x + (Math.abs(this.vel.x) > 2 ? this.rollDir * 5 : 0), -X_MAX, X_MAX);
    this.sound.roll();
    this.emit();
  };

  /* ---------- input ---------- */

  private axis() {
    const k = (...c: string[]) => (c.some((q) => this.keys.has(q)) ? 1 : 0);
    return {
      x: k("ArrowRight", "KeyD") - k("ArrowLeft", "KeyA"),
      y: k("ArrowUp", "KeyW") - k("ArrowDown", "KeyS"),
    };
  }

  private bind() {
    const on = <K extends keyof WindowEventMap>(t: Window | HTMLElement, e: K, f: (ev: WindowEventMap[K]) => void) => {
      t.addEventListener(e, f as EventListener, { passive: false });
      this.off.push(() => t.removeEventListener(e, f as EventListener));
    };
    on(window, "keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "KeyM" && !e.repeat) return this.toggleMute();
      if (this.phase === "paused" && (e.code === "Escape" || e.code === "KeyP") && !e.repeat) return this.resume();
      if (this.phase !== "playing") return;
      if (e.code === "Escape" || e.code === "KeyP") return this.pause();
      if (e.code === "Space" || e.code.startsWith("Shift")) {
        e.preventDefault();
        if (!e.repeat) this.barrel();
        return;
      }
      if (/^(Arrow|Key[WASD]$)/.test(e.code)) {
        e.preventDefault();
        this.keys.add(e.code);
        this.touchDrive = false;
      }
    });
    on(window, "keyup", (e) => void this.keys.delete(e.code));
    on(window, "blur", () => this.pause());
    const vis = () => document.hidden && this.pause();
    document.addEventListener("visibilitychange", vis);
    this.off.push(() => document.removeEventListener("visibilitychange", vis));

    const el = this.renderer.domElement;
    on(el, "pointerdown", (e) => {
      if (this.phase !== "playing") return;
      if (this.pointer) return this.barrel();
      this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY };
      this.aim.set(this.pos.x, this.pos.y);
      this.touchDrive = true;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already gone */
      }
    });
    on(window, "pointermove", (e) => {
      if (!this.pointer || e.pointerId !== this.pointer.id) return;
      const k = 34 / Math.min(this.host.clientWidth, this.host.clientHeight * 0.85);
      this.aim.x = clamp(this.aim.x + (e.clientX - this.pointer.x) * k * 1.15, -X_MAX, X_MAX);
      this.aim.y = clamp(this.aim.y - (e.clientY - this.pointer.y) * k, Y_MIN, Y_MAX);
      this.pointer.x = e.clientX;
      this.pointer.y = e.clientY;
    });
    const up = (e: PointerEvent) => {
      if (this.pointer?.id === e.pointerId) this.pointer = null;
    };
    on(window, "pointerup", up);
    on(window, "pointercancel", up);
  }

  /* ---------- world ---------- */

  private resetWorld() {
    for (const it of this.items) {
      this.scene.remove(it.g);
      it.dispose?.();
    }
    this.items = [];
    this.coins.forEach((c) => (c.on = false));
    this.level = this.spawnLevel = 0;
    this.legDist = 0;
    this.score = this.coinCount = this.hubris = this.heat = this.wet = 0;
    this.wax = 100;
    this.icarus.wax = 1;
    this.safeLane = 2;
    this.safeY = 8;
    this.patternCount = 0;
    this.nextZ = -215;
    this.safeTime = 2.5;
    this.blink = 0;
    this.rollT = this.rollCd = this.rollKick = 0;
    this.fallT = this.roll = this.pitch = this.hit = 0;
    this.vel.set(0, 0);
    this.aim.set(0, 11.5);
    this.touchDrive = false;
    this.title.visible = true;
    this.placeTitle();
    this.pos.set(0, 11.5, 0);
    this.icarus.tumble = 0;
    this.envDue = [0.05, 0.6, 1.5, 3];
    this.sceneryZ = -40;
    while (this.sceneryZ > FAR) this.addScenery();
  }

  private placeTitle() {
    const wide = this.camera.aspect;
    this.titleZ = wide < 1 ? -52 : -40;
    this.title.scale.setScalar(wide < 1 ? 0.62 : 1);
  }

  private add(it: Item) {
    this.scene.add(it.g);
    this.items.push(it);
  }

  private addScenery() {
    this.add(this.build.scenery(this.sceneryZ));
    this.sceneryZ -= 34 + Math.random() * 38;
  }

  private coin(x: number, y: number, z: number, high = false, comb = false) {
    const c = this.coins.find((q) => !q.on);
    if (c) Object.assign(c, { x, y, z, high, comb, on: true });
  }

  /** Lay out one obstacle set, always leaving a reachable gap, and a line of coins into it. */
  private spawn(z: number) {
    const L = this.spawnLevel;
    const leg = LEGS[L % LEGS.length];
    const lap = Math.floor(L / LEGS.length);
    const speed = this.legSpeed(L);
    const prev = { x: LANES[this.safeLane], y: this.safeY };
    const reach = leg.spacing / speed > 1 ? 2 : 1;
    const shift = () => clamp(this.safeLane + Math.round((Math.random() * 2 - 1) * reach), 0, 4);
    let lane = shift();
    if (lane === this.safeLane && Math.random() < 0.6) lane = clamp(lane + (Math.random() < 0.5 ? -1 : 1), 0, 4);

    const entries = Object.entries(leg.patterns) as [PatternName, number][];
    let pick = Math.random() * entries.reduce((s, e) => s + e[1], 0);
    let kind: PatternName = "slalom";
    for (const [n, w] of entries) {
      pick -= w;
      if (pick <= 0) {
        kind = n;
        break;
      }
    }
    if (this.patternCount === 0) kind = "slalom";

    let x = LANES[lane];
    let y = 6 + Math.random() * 6;
    const others = LANES.map((_, i) => i).filter((i) => i !== lane).sort(() => Math.random() - 0.5);
    const b = this.build;

    if (kind === "slalom") {
      const n = Math.min(4, leg.columns + (lap ? 1 : 0) - (this.patternCount < 3 && L === 0 ? 1 : 0));
      others.slice(0, n).forEach((i) => this.add(b.column(LANES[i], z - Math.random() * 6)));
    } else if (kind === "broken") {
      others.forEach((i) => this.add(b.broken(LANES[i] + (Math.random() - 0.5), z - Math.random() * 5, Math.floor(Math.random() * 3))));
      if (Math.random() < 0.5) y = 13;
    } else if (kind === "gate") {
      lane = clamp(lane, 1, 3);
      x = LANES[lane];
      this.add(b.gate(x, z));
      const over = Math.random() < 0.3;
      y = over ? 16.2 : 5.5;
      if (L > 1 && lane !== 2) this.add(b.column(lane === 1 ? 12 : -12, z));
      else if (lane === 1) this.add(b.broken(12, z, 1));
      else if (lane === 3) this.add(b.broken(-12, z, 1));
    } else if (kind === "topple") {
      const side = this.safeLane >= 2 ? -1 : 1;
      lane = side < 0 ? 4 : 0;
      x = LANES[lane];
      this.add(b.topple(side, z, speed));
    } else if (kind === "bolt") {
      others.slice(0, 2 + (lap || L > 3 ? 1 : 0)).forEach((i, k) => this.add(b.bolt(LANES[i], z - k * 5, speed, () => (U.uFlash.value = this.calm ? 0.15 : 0.7))));
    } else if (kind === "ring") {
      lane = clamp(lane, 1, 3);
      x = LANES[lane];
      y = 8 + Math.random() * 4;
      this.add(b.ring(x, y, z));
      if (lane !== 2) this.add(b.column(lane === 1 ? 12 : -12, z));
      else this.add(b.column(Math.random() < 0.5 ? 12 : -12, z - 4));
    } else if (kind === "meteor") {
      others.slice(0, 3).forEach((i, k) => this.add(b.meteor(LANES[i], 3 + Math.random() * 12, z - k * 7)));
      this.add(b.column(LANES[others[3]], z));
    }

    // coins: ease from the last gap into this one
    const tempt = kind !== "gate" && this.patternCount % 4 === 2;
    if (tempt) y = 17;
    const n = 6;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const e = THREE.MathUtils.smoothstep(t, 0, 0.85);
      const cz = z + leg.spacing * 0.62 * (1 - t);
      this.coin(prev.x + (x - prev.x) * e, prev.y + (y - prev.y) * e, cz, y > HEAT_FROM && t > 0.5);
    }
    if (this.patternCount % 5 === 4) this.coin(x, Math.min(y, 12), z - 12, false, true);
    this.safeLane = lane;
    this.safeY = y;
    this.patternCount++;
  }

  private legSpeed(l: number) {
    return LEGS[l % LEGS.length].speed + Math.floor(l / LEGS.length) * 12;
  }

  private advance(move: number) {
    this.nextZ += move;
    this.sceneryZ += move;
    while (this.sceneryZ > FAR) this.addScenery();
    if (this.phase !== "playing") return;
    while (this.nextZ > FAR) {
      const leg = LEGS[this.spawnLevel % LEGS.length];
      const at = this.legDist - this.nextZ;
      if (this.spawnLevel === this.level && at >= leg.length) {
        this.nextZ = this.legDist - leg.length;
        this.add(this.build.greatGate(this.nextZ));
        this.spawnLevel++;
        this.nextZ -= 85;
        this.safeLane = 2;
        this.safeY = 8;
      } else {
        this.spawn(this.nextZ);
        this.nextZ -= LEGS[this.spawnLevel % LEGS.length].spacing;
      }
    }
  }

  private nextLevel() {
    const cleared = this.level + 1;
    this.award(500 * cleared);
    this.level++;
    this.legDist = 0;
    this.wax = Math.min(100, this.wax + 20);
    const leg = LEGS[this.level % LEGS.length];
    this.envDue = [0.4, 1.1, 2.2, 3.6];
    this.fade = this.calm ? 0 : 0.55;
    this.sound.setLevel(this.level);
    this.sound.level_up();
    this.motes.burst(this.pos.x, this.pos.y, -6, 70, 14, "#ffd277", 2, 0.8, 1.2);
    this.emit({
      banner: {
        id: ++this.uid,
        level: this.level + 1,
        name: leg.name,
        hint: this.level >= LEGS.length ? "Again, and faster." : leg.hint,
      },
    });
  }

  /* ---------- simulation ---------- */

  private hurt(amount: number, cause: string) {
    this.wax -= amount;
    this.cause = cause;
    if (this.wax <= 0) {
      this.wax = 0;
      this.phase = "falling";
      this.fallT = 0;
      this.vel.y = Math.max(this.vel.y, 5);
      for (let i = 0; i < 46; i++) this.shed.drop(this.pos, 12);
      this.sound.crash();
      this.sound.playing = false;
      this.emit({ callout: null, banner: null });
    }
  }

  private crash() {
    if (this.safeTime > 0 || this.rollT > 0) return;
    this.safeTime = this.blink = 1.5;
    this.hit = 1;
    this.shake = this.calm ? 0.15 : 1;
    this.hubris = 0;
    this.sound.crash();
    for (let i = 0; i < 12; i++) this.shed.drop(this.pos, 9);
    this.motes.burst(this.pos.x, this.pos.y, 0, 40, 12, "#ffe2b0", 1.4, 0.7, 0.8, 8);
    this.vel.x *= -0.6;
    this.hurt(30, "The marble broke your wings.");
    if (this.phase === "playing") this.say("Hubris lost");
  }

  private step(dt: number) {
    const target = this.phase === "playing" ? this.legSpeed(this.level) : this.phase === "menu" ? 7 : 0;
    this.speed = damp(this.speed, target, this.phase === "falling" ? 0.7 : 1.1, dt);
    const move = this.speed * dt;
    U.uScroll.value += move;
    if (this.phase !== "menu") this.titleZ += move;
    if (this.titleZ > 25) this.title.visible = false;

    if (this.phase === "playing") {
      this.legDist += move;
      this.score += move * 0.5 * this.mult();
      this.fly(dt);
    } else if (this.phase === "falling") this.fall(dt);
    else if (this.phase === "menu") {
      const t = this.time * 0.5;
      const wide = this.camera.aspect >= 1;
      const k = wide ? 1 : 0.5;
      this.pos.set(Math.sin(t) * 9.5 * k, (wide ? 8.6 : 10) + Math.sin(t * 2) * 1.1, (wide ? -20 : -26) + Math.cos(t) * 3);
      this.vel.set(Math.cos(t) * 9 * k, Math.cos(t * 2) * 5);
    }
    this.advance(move);

    const p = this.pos;
    const local = new THREE.Vector3();
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.z += move;
      it.g.position.z = it.z;
      it.update?.(dt, this.time);
      if (it.z > 34) {
        this.scene.remove(it.g);
        it.dispose?.();
        this.items.splice(i, 1);
        continue;
      }
      if (this.phase !== "playing" || it.done) continue;
      if (it.gate) {
        if (it.z > 0) {
          it.done = true;
          this.nextLevel();
        }
        continue;
      }
      if (Math.abs(it.z) < 5 && (it.caps.length || it.ring)) {
        local.set(p.x, p.y, -it.z);
        let d = 99;
        for (const c of it.caps) if (c.live) d = Math.min(d, capDistance(local, c));
        if (it.ring) {
          const q = it.ring;
          d = Math.min(d, Math.hypot(Math.hypot(p.x - q.x, p.y - q.y) - q.R, it.z) - q.r);
        }
        d -= BODY;
        it.near = Math.min(it.near, d);
        if (d < 0) {
          if (this.rollT > 0) it.near = 0.2;
          else {
            it.done = true;
            this.crash();
            continue;
          }
        }
      }
      if (it.z > 2.4 && (it.caps.length || it.ring)) {
        it.done = true;
        const t = it.thread;
        if (t && Math.abs(p.x - t.x) < t.w && Math.abs(p.y - t.y) < t.h) {
          this.award(t.points, t.label);
          this.hubris = Math.min(4, this.hubris + 0.2);
          this.sound.close();
        } else if (it.near < 1.15) {
          this.award(25, "Close");
          this.hubris = Math.min(4, this.hubris + 0.25);
          this.sound.close();
        }
      }
    }

    for (const c of this.coins) {
      if (!c.on) continue;
      c.z += move;
      if (c.z > 14) c.on = false;
      if (this.phase !== "playing" || Math.abs(c.z) > 6) continue;
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const d = Math.hypot(dx, dy, c.z);
      if (d < 4.5) {
        c.x += dx * dt * 7;
        c.y += dy * dt * 7;
      }
      if (d < 1.9) {
        c.on = false;
        if (c.comb) {
          this.wax = Math.min(100, this.wax + 25);
          this.sound.comb();
          this.motes.burst(c.x, c.y, 0, 26, 7, "#ffa32a", 1.8, 0.7, 0.7);
          this.say("Wax restored");
        } else {
          this.coinCount++;
          this.award(c.high ? 20 : 10);
          this.sound.coin();
          this.motes.burst(c.x, c.y, 0, 9, 6, "#ffcf66", 1.7, 0.5, 0.45);
        }
      }
    }
  }

  private fly(dt: number) {
    const a = this.axis();
    const p = this.pos;
    this.rollT = Math.max(0, this.rollT - dt);
    this.rollCd = Math.max(0, this.rollCd - dt);
    this.safeTime = Math.max(0, this.safeTime - dt);
    this.rollKick = damp(this.rollKick, 0, 5, dt);
    const agile = 1 + this.level * 0.035;
    if (this.touchDrive) {
      const vx = clamp((this.aim.x - p.x) * 9, -30, 30);
      const vy = clamp((this.aim.y - p.y) * 9, -24, 24);
      this.vel.x = damp(this.vel.x, vx, 16, dt);
      this.vel.y = damp(this.vel.y, vy, 16, dt);
    } else {
      const n = a.x && a.y ? 0.8 : 1;
      this.vel.x = damp(this.vel.x, a.x * 23 * n * agile, a.x ? 8 : 7, dt);
      this.vel.y = damp(this.vel.y, a.y * 17 * n * agile, a.y ? 8 : 7, dt);
    }
    p.x += (this.vel.x + this.rollKick) * dt;
    p.y += this.vel.y * dt;
    if (Math.abs(p.x) > X_MAX) {
      p.x = clamp(p.x, -X_MAX, X_MAX);
      this.vel.x = 0;
    }
    if (p.y < Y_MIN || p.y > Y_MAX) {
      p.y = clamp(p.y, Y_MIN, Y_MAX);
      this.vel.y = 0;
    }
    p.z = damp(p.z, 0, 2.4, dt);
    // Clear the title letters on launch unless the player is already steering.
    if (this.titleZ < 6 && !this.touchDrive && !a.y) p.y = damp(p.y, 11.8, 3.2, dt);

    this.heat = clamp((p.y - HEAT_FROM) / (Y_MAX - HEAT_FROM), 0, 1);
    this.wet = clamp((WET_BELOW - p.y) / (WET_BELOW - Y_MIN), 0, 1);
    const arming = this.titleZ < 20;
    if (this.heat > 0) {
      this.hubris = Math.min(4, this.hubris + dt * (0.35 + this.heat * 0.55));
      if (!arming) this.hurt(dt * (4 + this.heat * 10), "The sun melted your wings.");
    } else this.hubris = Math.max(0, this.hubris - dt * 0.09);
    if (this.wet > 0 && !arming && this.phase === "playing") this.hurt(dt * (5 + this.wet * 12), "The sea soaked your feathers.");

    this.emitT += dt;
    while (this.emitT > 0.02) {
      this.emitT -= 0.02;
      if (this.wet > 0 || p.y < 3.2)
        for (let i = 0; i < 3; i++)
          this.motes.emit(p.x + (Math.random() - 0.5) * 4, 0.3, 0.5 + Math.random(), (Math.random() - 0.5) * 6, 3 + Math.random() * 6, 4, "#e6f6ff", 0.55, 0.8, 0.6, 14);
      if (this.heat > 0.05 && Math.random() < 0.3 + this.heat) {
        const t = this.icarus.tips[Math.random() < 0.5 ? 0 : 1];
        const k = Math.random();
        this.motes.emit(p.x + (t.x - p.x) * k, p.y + (t.y - p.y) * k, 0.3, 0, -1, 2, "#ff9a24", 2, 0.5, 0.8, 9);
      }
    }
  }

  private fall(dt: number) {
    this.fallT += dt;
    const p = this.pos;
    this.vel.y -= 26 * dt;
    this.vel.x *= 1 - dt;
    const before = p.y;
    p.y += this.vel.y * dt;
    p.x += this.vel.x * dt;
    p.z = damp(p.z, -6, 1, dt);
    this.heat = damp(this.heat, 0, 3, dt);
    this.wet = 0;
    if (p.y > 0 && Math.random() < 0.5) this.shed.drop(p, 5);
    if (before > 0 && p.y <= 0) {
      this.sound.splash();
      this.shake = 0.6;
      this.motes.burst(p.x, 0.3, p.z, 130, 9, "#e9f8ff", 0.8, 1.1, 1.5, 15, 17);
      this.fallT = Math.max(this.fallT, 0.01);
    }
    if (p.y < -26) {
      this.phase = "over";
      this.vel.set(0, 0);
      const s = Math.floor(this.score);
      if (s > this.best) {
        this.best = s;
        try {
          localStorage.setItem("hubris.best", String(s));
        } catch {
          /* private mode */
        }
      }
      this.emit({ callout: null, banner: null });
    }
  }

  /* ---------- frame ---------- */

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const raw = (now - this.last) / 1000;
    this.last = now;
    if (this.phase !== "paused") this.watch(raw);
    this.tick(Math.min(raw, 0.1));
    this.draw();
  };

  /** Advance game time and visuals. */
  tick(dt: number) {
    if (this.phase === "paused") return;
    let left = dt;
    while (left > 1e-6) {
      const h = Math.min(left, 1 / 60);
      this.time += h;
      this.step(h);
      left -= h;
    }
    U.uTime.value = this.time;
    U.uFlash.value = damp(U.uFlash.value, 0, 7, dt);
    this.hit = damp(this.hit, 0, 3.4, dt);
    this.shake = damp(this.shake, 0, 4.5, dt);
    this.fade = damp(this.fade, 0, 3, dt);
    this.blink = this.phase === "playing" ? Math.max(0, this.blink - dt) : 0;
    this.sky.approach(this.level, 1 - Math.exp(-dt * 1.5));
    if (this.phase === "menu") U.uFog.value = Math.min(U.uFog.value, 0.0024);
    this.envDue = this.envDue.map((t) => t - dt);
    if (this.envDue.length && this.envDue[0] <= 0) {
      this.envDue.shift();
      this.makeEnv();
    }

    // Icarus
    const ic = this.icarus;
    const bank = clamp(-this.vel.x * 0.035, -0.85, 0.85);
    this.roll = damp(this.roll, bank, 9, dt);
    this.pitch = damp(this.pitch, clamp(this.vel.y * 0.028, -0.6, 0.45), 8, dt);
    const spin = this.rollT > 0 ? THREE.MathUtils.smootherstep(1 - this.rollT / 0.62, 0, 1) * Math.PI * 2 * -this.rollDir : 0;
    const falling = this.phase === "falling" || this.phase === "over";
    ic.root.position.copy(this.pos);
    ic.pose.rotation.set(this.pitch + 0.12 + (falling ? this.fallT * 3.4 : 0), -this.vel.x * 0.012, this.roll + spin + (falling ? Math.sin(this.fallT * 5) * 0.8 : 0));
    ic.pose.position.y = Math.sin(this.time * 2.1) * 0.08;
    ic.tumble = falling ? 0.7 : this.rollT > 0 ? 0.55 : 0;
    ic.wax = damp(ic.wax, this.wax / 100, 5, dt);
    ic.heat = this.heat;
    ic.setVisible(this.pos.y > -3 && !(this.blink > 0 && Math.sin(this.time * 38) < -0.45));
    ic.update(dt, this.vel.x, this.vel.y, this.speed, this.time);
    this.trails.forEach((t, i) => {
      t.update(dt, ic.tips[i], Math.max(this.speed, 10));
      t.mat.uniforms.uA.value = damp(t.mat.uniforms.uA.value, falling || this.phase === "menu" ? 0 : 0.16 + Math.min(0.5, Math.abs(this.vel.x) * 0.018 + (this.rollT > 0 ? 0.25 : 0)), 6, dt);
      t.mat.uniforms.uC.value.copy(U.uCloudLit.value).lerp(new THREE.Color(3, 1.1, 0.2), this.heat);
    });
    this.motes.update(dt, this.speed);
    this.shed.update(dt, this.speed);
    this.title.position.z = this.titleZ;

    // pickups
    let ci = 0;
    let hi = 0;
    for (const c of this.coins) {
      if (!c.on) continue;
      this.o.position.set(c.x, c.y + Math.sin(this.time * 2.4 + c.z * 0.1) * 0.12, c.z);
      if (c.comb) {
        if (hi >= 12) continue;
        this.o.rotation.set(0.2, Math.sin(this.time * 1.8) * 0.7, this.time * 0.5);
        this.o.scale.setScalar(0.95);
        this.o.updateMatrix();
        this.combMesh.setMatrixAt(hi++, this.o.matrix);
      } else {
        this.o.rotation.set(0, this.time * 3 + c.z * 0.09, 0);
        this.o.scale.setScalar(c.high ? 0.78 : 0.62);
        this.o.updateMatrix();
        this.coinMesh.setMatrixAt(ci++, this.o.matrix);
      }
    }
    this.coinMesh.count = ci;
    this.combMesh.count = hi;
    this.coinMesh.instanceMatrix.needsUpdate = true;
    this.combMesh.instanceMatrix.needsUpdate = true;

    this.moveCamera(dt);
    this.lights();

    const g = this.post.grade.uniforms;
    g.uExp.value = this.sky.exposure * (1 + this.heat * 0.16);
    g.uHeat.value = damp(g.uHeat.value, this.heat, 6, dt);
    g.uWet.value = damp(g.uWet.value, this.wet, 6, dt);
    g.uHit.value = this.hit;
    g.uFade.value = this.fade;
    g.uT.value = this.time % 100;

    this.sound.tick(this.speed, this.wet, this.heat);
    this.frames++;
    if (this.phase === "playing" && this.frames % 4 === 0) this.emit();
  }

  private camTarget = new THREE.Vector3();
  private camLook = new THREE.Vector3(0, 6, -30);
  private moveCamera(dt: number) {
    const c = this.camera;
    const p = this.pos;
    const tall = c.aspect < 1;
    const menu = this.phase === "menu";
    this.camBlend = damp(this.camBlend, menu ? 0 : 1, menu ? 2.5 : 1.7, dt);
    const look = new THREE.Vector3();
    if (menu) {
      const s = Math.sin(this.time * 0.13);
      this.camTarget.set(s * (tall ? 2.5 : 7), 4.2 + Math.sin(this.time * 0.21) * 1.1, 0);
      look.set(s * -1.5, tall ? 3.5 : 3.6, this.titleZ);
    } else {
      const back = tall ? 13.5 : 9.6;
      const py = Math.max(p.y, 2.2);
      this.camTarget.set(p.x * 0.92, py * 0.84 + 3.1, back);
      look.set(p.x * 0.94, py * 0.86 + 0.7, -15);
    }
    const k = 1 - Math.exp(-dt * (menu ? 2.2 : 2.2 + this.camBlend * 9));
    c.position.lerp(this.camTarget, k);
    this.camLook.lerp(look, k);
    const sh = this.shake;
    c.up.set(Math.sin(this.roll * 0.13), 1, 0).normalize();
    c.lookAt(this.camLook);
    if (sh > 0.002) {
      c.position.x += Math.sin(this.time * 61) * sh * 0.32;
      c.position.y += Math.sin(this.time * 73) * sh * 0.32;
    }
    c.position.y = Math.max(c.position.y, 1.4);
    // Never let the lens pass through stone.
    const lens = new THREE.Vector3();
    for (const it of this.items) {
      if (it.gate || !it.caps.length || Math.abs(it.z - c.position.z) > 5) continue;
      lens.set(c.position.x, c.position.y, c.position.z - it.z);
      if (it.caps.some((q) => q.live && capDistance(lens, q) < 1.1)) it.g.visible = false;
    }
    const base = tall ? 72 : 58;
    const fov = base + (this.speed - 38) * 0.16 * this.camBlend + (this.rollT > 0 && !this.calm ? 5 : 0);
    c.fov = damp(c.fov, fov, 5, dt);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.skyMesh.position.copy(c.position);
  }

  private lights() {
    const s = U.uSunDir.value;
    // Key light swings to the side of the true sun so the marble models well while backlit.
    this.sun.position.set(s.x + 0.85, s.y + 0.6, 0.55).multiplyScalar(50);
    this.sun.color.copy(this.sky.key);
    this.sun.intensity = this.sky.keyPower;
    this.back.position.copy(s).multiplyScalar(50);
    this.back.color.copy(U.uSunCol.value);
    this.back.intensity = this.sky.keyPower * 0.7;
    this.scene.environmentIntensity = this.sky.fill;

    const v = s.clone().multiplyScalar(400).add(this.camera.position).project(this.camera);
    const r = this.post.rays;
    r.sun.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    r.tint.copy(U.uSunCol.value);
    const inView = v.z < 1 ? clamp(1.7 - Math.max(Math.abs(v.x), Math.abs(v.y)) * 0.8, 0, 1) : 0;
    r.strength = this.sky.rays * inView * (this.phase === "menu" ? 0.25 : 1);
  }

  private makeEnv() {
    const rt = this.pmrem.fromScene(this.envScene, 0, 1, 1000);
    this.scene.environment = rt.texture;
    this.envRT?.dispose();
    this.envRT = rt;
  }

  draw() {
    this.sea.renderMirror(this.renderer, this.scene, this.camera);
    this.post.render();
  }

  /** Draw one of each hazard before play so their shaders don't compile mid-flight. */
  private warm() {
    const b = this.build;
    const rare = [b.bolt(0, -20, 40, () => {}), b.meteor(3, 5, -20), b.ring(0, 8, -20)];
    rare[0].g.traverse((o) => (o.visible = true));
    rare.forEach((r) => this.scene.add(r.g));
    this.camera.updateMatrixWorld();
    this.draw();
    rare.forEach((r) => {
      this.scene.remove(r.g);
      r.dispose?.();
    });
  }

  /** Step quality down when frames run long. */
  private watch(raw: number) {
    if (raw > 0.25) return;
    this.slow = this.slow * 0.97 + raw * 0.03;
    if (this.slow > 0.0225 && this.frames > 70 && this.quality < 4) {
      this.quality++;
      this.frames = 0;
      this.slow = 0.016;
      if (this.quality === 1) this.maxRatio = Math.min(this.maxRatio, 1.2);
      if (this.quality === 2) this.maxRatio = Math.min(this.maxRatio, 1);
      if (this.quality === 3) this.sea.reflect = false;
      if (this.quality === 4) this.maxRatio = 0.75;
      this.resize();
    }
  }

  private resize() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(this.maxRatio);
    this.renderer.setSize(w, h, false);
    const wasTall = this.camera.aspect < 1;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, this.maxRatio);
    this.sea.setSize(Math.round(w * this.maxRatio), Math.round(h * this.maxRatio));
    this.motes.mat.uniforms.uPx.value = h * this.maxRatio * 0.9;
    if (this.phase === "menu" && wasTall !== w / h < 1) this.placeTitle();
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.off.forEach((f) => f());
    this.sound.suspend(true);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
