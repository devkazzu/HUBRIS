import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { Pass, FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

/* ---------- glowing motes ---------- */

export class Motes {
  points: THREE.Points;
  private n = 900;
  private pos = new Float32Array(this.n * 3);
  private col = new Float32Array(this.n * 3);
  private siz = new Float32Array(this.n);
  private vel = new Float32Array(this.n * 3);
  private life = new Float32Array(this.n);
  private max = new Float32Array(this.n);
  private base = new Float32Array(this.n);
  private grav = new Float32Array(this.n);
  private head = 0;
  private c = new THREE.Color();
  mat: THREE.ShaderMaterial;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute("aCol", new THREE.BufferAttribute(this.col, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(this.siz, 1));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uPx: { value: 800 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aCol; attribute float aSize; uniform float uPx; varying vec3 vC;
        void main(){ vC=aCol; vec4 m=modelViewMatrix*vec4(position,1.0);
        vC*=smoothstep(3.0,8.0,-m.z); gl_PointSize=min(aSize*uPx/max(-m.z,0.5),uPx*0.07); gl_Position= aSize<=0.0 ? vec4(2.0,2.0,2.0,1.0) : projectionMatrix*m; }`,
      fragmentShader: `varying vec3 vC; void main(){ float r=length(gl_PointCoord-0.5)*2.0; float a=max(0.0,1.0-r); gl_FragColor=vec4(vC*a*a,1.0); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: string, power: number, size: number, life: number, gravity = 0) {
    const i = this.head;
    this.head = (this.head + 1) % this.n;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.c.set(color).multiplyScalar(power);
    this.col.set([this.c.r, this.c.g, this.c.b], i * 3);
    this.life[i] = this.max[i] = life;
    this.base[i] = size;
    this.grav[i] = gravity;
  }

  burst(x: number, y: number, z: number, n: number, force: number, color: string, power: number, size: number, life: number, gravity = 0, up = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const u = Math.random() * 2 - 1;
      const r = Math.sqrt(1 - u * u);
      const f = force * (0.3 + Math.random() * 0.7);
      this.emit(x, y, z, Math.cos(a) * r * f, u * f + up * Math.random(), Math.sin(a) * r * f, color, power, size * (0.5 + Math.random()), life * (0.5 + Math.random() * 0.7), gravity);
    }
  }

  update(dt: number, flow: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) {
        this.siz[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const j = i * 3;
      this.vel[j + 1] -= this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += (this.vel[j + 2] + flow) * dt;
      const t = Math.max(0, this.life[i] / this.max[i]);
      this.siz[i] = this.base[i] * Math.min(1, t * 2);
    }
    for (const k of ["position", "aCol", "aSize"]) this.points.geometry.attributes[k].needsUpdate = true;
  }
}

/** Feathers torn from the wings. */
export class Shed {
  mesh: THREE.InstancedMesh;
  private n = 70;
  private items: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: number; t: number }[] = [];
  private head = 0;
  private o = new THREE.Object3D();
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(geo, mat, this.n);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.n; i++) this.items.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: 0, t: 0 });
  }
  drop(p: THREE.Vector3, force: number) {
    const f = this.items[this.head];
    this.head = (this.head + 1) % this.n;
    f.p.copy(p).add(new THREE.Vector3((Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 0.8, Math.random()));
    f.v.set((Math.random() - 0.5) * force, Math.random() * force * 0.6, 2 + Math.random() * 6);
    f.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    f.w = 2 + Math.random() * 5;
    f.t = 2.4;
  }
  update(dt: number, flow: number) {
    this.items.forEach((f, i) => {
      if (f.t > 0) {
        f.t -= dt;
        f.v.multiplyScalar(1 - dt * 1.4);
        f.v.y -= dt * 2.2;
        f.p.addScaledVector(f.v, dt);
        f.p.z += flow * dt * 0.3;
        f.r.x += f.w * dt;
        f.r.z += f.w * 0.7 * dt;
        this.o.position.copy(f.p);
        this.o.rotation.copy(f.r);
        this.o.scale.setScalar(Math.min(1, f.t) * 0.9);
      } else this.o.scale.setScalar(0);
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Thin vapour lines off the wingtips. */
export class Contrail {
  mesh: THREE.Mesh;
  private n = 24;
  private carry = 0;
  private from = new THREE.Vector3();
  private pts: THREE.Vector3[] = [];
  mat: THREE.ShaderMaterial;
  constructor() {
    for (let i = 0; i < this.n; i++) this.pts.push(new THREE.Vector3(0, -50, 0));
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.n * 6), 3));
    const a = new Float32Array(this.n * 2);
    const idx: number[] = [];
    for (let i = 0; i < this.n; i++) {
      a[i * 2] = a[i * 2 + 1] = Math.pow(1 - i / (this.n - 1), 1.5) * Math.min(1, i / 2);
      if (i < this.n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    g.setAttribute("aA", new THREE.BufferAttribute(a, 1));
    g.setIndex(idx);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uC: { value: new THREE.Color(1, 1, 1) }, uA: { value: 0.4 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aA; varying float vA; void main(){ vA=aA; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
      fragmentShader: `uniform vec3 uC; uniform float uA; varying float vA; void main(){ gl_FragColor=vec4(uC*vA*uA,1.0);} `,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
  }
  update(dt: number, tip: THREE.Vector3, speed: number) {
    // Lay evenly spaced points along the tip's true path, so length tracks airspeed, not frame rate.
    const step = 0.26;
    if (this.pts[1].y < -20) this.pts.forEach((p, i) => p.copy(tip).setZ(tip.z + i * step));
    const move = speed * dt;
    this.from.copy(this.pts[0]);
    for (const p of this.pts) p.z += move;
    this.from.z += move;
    const add = Math.floor((this.carry += move) / step);
    this.carry -= add * step;
    for (let i = 1; i <= add; i++) {
      const p = this.pts.pop()!;
      p.lerpVectors(this.from, tip, i / (add + 1));
      this.pts.splice(1, 0, p);
    }
    this.pts[0].copy(tip);
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    this.pts.forEach((p, i) => {
      const w = 0.012 + 0.03 * (1 - i / this.n);
      pos.setXYZ(i * 2, p.x - w, p.y, p.z);
      pos.setXYZ(i * 2 + 1, p.x + w, p.y + w, p.z);
    });
    pos.needsUpdate = true;
  }
}

/* ---------- post ---------- */

const VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.0,1.0);} `;

/** Light shafts: bright sky smeared away from the sun, so columns cut shadows into the air. */
class RayPass extends Pass {
  sun = new THREE.Vector2(0.5, 0.5);
  strength = 1;
  tint = new THREE.Color(1, 1, 1);
  private rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  private march = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, uSun: { value: this.sun }, uAsp: { value: 1 } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform vec2 uSun; uniform float uAsp;
        float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
        void main(){
          vec2 d=(uSun-vUv)*0.92/32.0; vec2 p=vUv+d*ign(gl_FragCoord.xy); vec3 s=vec3(0.0); float w=1.0;
          for(int i=0;i<32;i++){
            vec3 c=texture2D(t,clamp(p,0.002,0.998)).rgb;
            float l=dot(c,vec3(0.3,0.6,0.1));
            float near=exp(-length((p-uSun)*vec2(uAsp,1.0))*3.2);
            s+=min(c,vec3(5.0))*smoothstep(1.0,3.2,l)*near*w; w*=0.968; p+=d; }
          gl_FragColor=vec4(s/32.0,1.0); }`,
    }),
  );
  private add = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { t: { value: null }, r: { value: null }, k: { value: 1 }, px: { value: new THREE.Vector2() }, uTint: { value: this.tint } },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D t,r; uniform float k; uniform vec3 uTint; uniform vec2 px;
        vec3 soft(){ vec3 s=vec3(0.0); for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) s+=texture2D(r,vUv+vec2(float(i),float(j))*px).rgb; return s/25.0; }
        void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb+soft()*uTint*k,1.0);} `,
    }),
  );
  setSize(w: number, h: number) {
    this.rt.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    (this.march.material as THREE.ShaderMaterial).uniforms.uAsp.value = w / h;
    (this.add.material as THREE.ShaderMaterial).uniforms.px.value.set(4 / w, 4 / h);
  }
  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const m = (this.march.material as THREE.ShaderMaterial).uniforms;
    const a = (this.add.material as THREE.ShaderMaterial).uniforms;
    m.t.value = read.texture;
    renderer.setRenderTarget(this.rt);
    this.march.render(renderer);
    a.t.value = read.texture;
    a.r.value = this.rt.texture;
    a.k.value = this.strength;
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.add.render(renderer);
  }
}

class ScenePass extends Pass {
  constructor(private scene: THREE.Scene, private camera: THREE.Camera) {
    super();
    this.needsSwap = false;
  }
  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    renderer.setRenderTarget(read);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(this.scene, this.camera);
  }
}

export class Post {
  rays = new RayPass();
  bloom: UnrealBloomPass;
  grade: ShaderPass;
  private composer: EffectComposer;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, samples: number) {
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples }));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.55, 1.3);
    this.grade = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null }, uExp: { value: 1 }, uHeat: { value: 0 }, uHit: { value: 0 }, uWet: { value: 0 },
        uT: { value: 0 }, uFade: { value: 0 }, uAsp: { value: 1 },
      },
      vertexShader: VERT,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uExp,uHeat,uHit,uWet,uT,uFade,uAsp;
        vec3 aces(vec3 x){
          x = mat3(0.59719,0.076,0.0284,0.35458,0.90834,0.13383,0.04823,0.01566,0.83777)*x;
          vec3 a=x*(x+0.0245786)-0.000090537; vec3 b=x*(0.983729*x+0.4329510)+0.238081; x=a/b;
          return clamp(mat3(1.60475,-0.10208,-0.00327,-0.53108,1.10813,-0.07276,-0.07367,-0.00605,1.07602)*x,0.0,1.0); }
        void main(){
          vec2 q=vUv-0.5; float r=length(q*vec2(min(uAsp,1.4),1.0));
          vec2 uv=vUv;
          uv += uHeat*0.0011*vec2(sin(uv.y*70.0+uT*9.0),sin(uv.x*50.0+uT*11.0))*smoothstep(0.1,0.7,uv.y);
          uv += uWet*0.004*vec2(sin(uv.y*24.0+uT*7.0),0.0);
          float ca=(0.0007+uHit*0.012)*r*2.0;
          vec3 c=vec3(texture2D(tDiffuse,uv+q*ca).r,texture2D(tDiffuse,uv).g,texture2D(tDiffuse,uv-q*ca).b);
          c*=uExp*1.45;
          c*=1.0-smoothstep(0.35,1.0,r)*0.55;
          c+=uHeat*smoothstep(0.25,0.95,r)*vec3(0.75,0.24,0.03)*(0.8+0.2*sin(uT*8.0));
          c=mix(c,c*vec3(1.0,0.45,0.4),uHit*0.6);
          c=aces(c); c=mix(vec3(dot(c,vec3(0.2126,0.7152,0.0722))),c,1.12); c=max(c,0.0);
          float g=fract(sin(dot(gl_FragCoord.xy+fract(uT)*91.0,vec2(12.9898,78.233)))*43758.5453);
          c=mix(12.92*c,1.055*pow(max(c,0.0),vec3(1.0/2.4))-0.055,step(0.0031308,c));
          c+=(g-0.5)*0.014;
          c=mix(c,vec3(1.0,0.97,0.9),uFade);
          gl_FragColor=vec4(c,1.0); }`,
    });
    this.composer.addPass(new ScenePass(scene, camera));
    this.composer.addPass(this.rays);
    this.composer.addPass(this.bloom);
    this.composer.addPass(this.grade);
  }
  setSize(w: number, h: number, ratio: number) {
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
    this.grade.uniforms.uAsp.value = w / h;
  }
  render() {
    this.composer.render();
  }
}
