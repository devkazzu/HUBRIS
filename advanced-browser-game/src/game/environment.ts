import * as THREE from "three";
import { U } from "./skies";

export const SKY_UNIFORMS = /* glsl */ `
uniform float uTime, uScroll, uFlash, uSunSize, uGlow, uCover, uStars, uEclipse, uFog;
uniform vec3 uZenith, uMid, uHorizon, uSunCol, uCloudLit, uCloudShade, uDeep, uShallow, uSunDir;
`;

/** Clear-sky colour in a direction. Fog and sea reflections use this too, so everything meets at the horizon. */
export const SKY_BASE = /* glsl */ `
vec3 skyBase(vec3 d){
  float h = max(d.y, 0.0);
  vec3 c = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
  c = mix(c, uZenith, smoothstep(0.12, 0.7, h));
  float s = max(dot(d, uSunDir), 0.0);
  c += uSunCol * uGlow * (pow(s, 6.0) * 0.08 + pow(s, 40.0) * 0.2 + pow(s, 320.0) * 0.6);
  return c + uFlash * vec3(0.5, 0.6, 0.7);
}
`;

const NOISE = /* glsl */ `
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<5;i++){ s += a*noise(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= 0.5; }
  return s;
}
`;

/** Shared swell so foam rings ride the same waves as the sea. */
const WAVE = /* glsl */ `
float wave(vec2 p){
  return sin(p.x*0.11 + uTime*0.9 + p.y*0.07)*0.24
       + sin(p.y*0.19 - uTime*1.3 + p.x*0.05)*0.18
       + sin((p.x-p.y)*0.33 + uTime*1.7)*0.08;
}
`;

export function makeSky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: U,
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      ${SKY_UNIFORMS}
      ${SKY_BASE}
      ${NOISE}
      void main(){
        vec3 d = normalize(vDir);
        if(d.y < -0.06){
          vec3 b = mix(uHorizon*0.7, mix(uDeep, uShallow, 0.4), smoothstep(-0.06, -0.25, d.y));
          gl_FragColor = vec4(b, 1.0); return;
        }
        vec3 c = skyBase(d);
        float sd = max(dot(d, uSunDir), 0.0);
        float ang = acos(clamp(dot(d, uSunDir), -1.0, 1.0));

        // stars
        if(uStars > 0.01){
          vec2 sp = vec2(atan(d.x, -d.z)*60.0, d.y*70.0);
          vec2 id = floor(sp); vec2 f = fract(sp) - 0.5;
          float r = hash(id);
          vec2 off = (vec2(hash(id+3.1), hash(id+7.7)) - 0.5)*0.7;
          float tw = 0.6 + 0.4*sin(uTime*2.0 + r*60.0);
          float st = smoothstep(0.09, 0.0, length(f-off)) * step(0.82, r) * tw;
          c += st * uStars * smoothstep(0.12, 0.5, d.y) * (0.6 + 2.0*fract(r*91.0));
        }

        // sun, or a black sun with its corona
        float disc = smoothstep(uSunSize, uSunSize*0.93, ang);
        vec3 up = vec3(0,1,0);
        vec3 sx = normalize(cross(up, uSunDir)); vec3 sy = cross(uSunDir, sx);
        float pa = atan(dot(d,sy), dot(d,sx));
        float edge = max(ang - uSunSize, 0.0);
        float streak = 0.35 + 1.5*pow(noise(vec2(pa*3.5+9.0, uTime*0.12)), 2.0)
                     + 0.7*pow(noise(vec2(pa*11.0+30.0, uTime*0.2)), 3.0);
        streak = mix(streak, 0.8, smoothstep(2.6, 3.14, abs(pa)));
        float corona = exp(-edge*48.0)*6.0 + exp(-edge*11.0)*streak*1.7;
        vec3 plain = c + uSunCol * disc * 7.0;
        vec3 ecl = mix(c + uSunCol*corona, vec3(0.002,0.001,0.004), disc);

        // high cloud, lit from the sun side
        vec2 sun2 = normalize(uSunDir.xz + 1e-4);
        vec2 q = d.xz/(d.y+0.16)*1.15 + vec2(uTime*0.012, -uScroll*0.0012);
        float n = fbm(q + fbm(q*0.7)*0.9);
        float cov = 1.0 - uCover;
        float den = smoothstep(cov, cov+0.3, n);
        float lit = clamp((n - fbm(q + sun2*0.22 + fbm(q*0.7)*0.9))*3.2 + 0.55, 0.0, 1.0);
        vec3 cc = mix(uCloudShade, uCloudLit, lit);
        cc += uSunCol * pow(sd, 14.0) * (1.0-den) * 1.1 * uGlow;
        float hi = den * smoothstep(0.05, 0.3, d.y) * 0.9;

        // cumulus banks standing on the horizon
        float az = atan(d.x, -d.z);
        vec2 b = vec2(az*3.1 + uTime*0.002, d.y*7.5);
        float warp = fbm(b*1.7 + 4.0);
        float bn = fbm(b*vec2(1.0,1.15) + warp*0.75);
        float tower = 0.16 + 0.75*pow(noise(vec2(az*2.3+11.0, 1.0)), 1.3) + 0.2*noise(vec2(az*7.0, 5.0));
        float bank = smoothstep(0.0, 0.07, bn*0.8 + tower*0.62 - d.y*2.3 - 0.46);
        float bl = clamp((bn - fbm(b*vec2(1.0,1.15) + vec2(sign(uSunDir.x-d.x)*0.1, 0.24) + warp*0.75))*4.6 + 0.45, 0.0, 1.0);
        vec3 bc = mix(uCloudShade, uCloudLit, bl);
        bc = mix(uHorizon, bc, smoothstep(-0.01, 0.12, d.y)*0.82 + 0.06);
        bc += uSunCol * pow(sd, 10.0) * 0.35 * uGlow;

        vec3 sunSky = mix(plain, ecl, uEclipse);
        c = mix(sunSky, cc, hi * (1.0 - disc*mix(0.6, 1.0, uEclipse)));
        c = mix(c, bc, bank * 0.92 * (1.0 - uEclipse*max(0.35, disc)));
        c += uFlash * (hi + bank) * vec3(0.7, 0.8, 1.0);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/** Tileable water normals from a stack of whole-number waves. */
function waterNormals() {
  const N = 256;
  const waves: number[][] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) {
    const f = 1 + Math.floor(rnd() * rnd() * 22);
    const a = rnd() * Math.PI * 2;
    const kx = Math.round(Math.cos(a) * f);
    const ky = Math.round(Math.sin(a) * f);
    const m = Math.hypot(kx, ky) || 1;
    waves.push([kx, ky, rnd() * 6.283, 0.55 / Math.pow(m, 1.05)]);
  }
  const data = new Uint8Array(N * N * 4);
  const T = (Math.PI * 2) / N;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let dx = 0;
      let dy = 0;
      for (const [kx, ky, p, a] of waves) {
        const co = Math.cos((kx * x + ky * y) * T + p) * a;
        dx += co * kx;
        dy += co * ky;
      }
      const i = (y * N + x) * 4;
      data[i] = 127.5 + THREE.MathUtils.clamp(dx * 0.22, -1, 1) * 127;
      data[i + 1] = 127.5 + THREE.MathUtils.clamp(dy * 0.22, -1, 1) * 127;
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export class Sea {
  mesh: THREE.Mesh;
  target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 });
  reflect = true;
  private cam = new THREE.PerspectiveCamera();
  private uni = {
    ...U,
    tNormal: { value: waterNormals() },
    tMirror: { value: this.target.texture },
    uMirrorMat: { value: new THREE.Matrix4() },
    uMirror: { value: 1 },
    uPlayer: { value: new THREE.Vector3() },
  };

  constructor() {
    const g = new THREE.PlaneGeometry(1, 1, 150, 150);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * 2;
      const t = p.getY(i) + 0.5;
      p.setXYZ(i, Math.sign(x) * Math.pow(Math.abs(x), 2) * 480, 0, 30 - Math.pow(t, 2.1) * 520);
    }
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uni,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        ${SKY_UNIFORMS}
        ${WAVE}
        uniform mat4 uMirrorMat;
        varying vec3 vW; varying vec4 vM; varying float vH;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.0);
          vM = uMirrorMat * w;
          float fade = 1.0 - smoothstep(60.0, 190.0, -w.z);
          vH = wave(vec2(w.x, w.z - uScroll)) * fade;
          w.y += vH;
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        ${SKY_UNIFORMS}
        ${SKY_BASE}
        uniform sampler2D tNormal, tMirror;
        uniform float uMirror; uniform vec3 uPlayer;
        varying vec3 vW; varying vec4 vM; varying float vH;
        void main(){
          vec2 p = vec2(vW.x, vW.z - uScroll);
          float dist = length(vW - cameraPosition);
          vec3 v = (cameraPosition - vW)/dist;
          vec2 n1 = texture2D(tNormal, p*0.011 + uTime*vec2(0.006,0.011)).xy*2.0-1.0;
          vec2 n2 = texture2D(tNormal, p.yx*0.037 - uTime*vec2(0.012,0.017)).xy*2.0-1.0;
          vec2 n3 = texture2D(tNormal, p*0.13 + uTime*vec2(0.05,-0.03)).xy*2.0-1.0;
          float near = 1.0/(1.0 + dist*0.012);
          vec2 s = (n1*0.42 + n2*0.34 + n3*0.26*near) * mix(0.32, 0.6, near);
          vec3 n = normalize(vec3(s.x, 1.0, s.y));
          float f = 0.025 + 0.975*pow(1.0 - max(dot(n, v), 0.0), 5.0);
          vec3 r = reflect(-v, n); r.y = abs(r.y);
          vec3 sky = skyBase(r);
          float sp = max(dot(r, uSunDir), 0.0);
          sky += uSunCol * (pow(sp, 900.0)*26.0 + pow(sp, 120.0)*1.1) * (1.0 - uEclipse*0.25);
          if(uMirror > 0.5){
            vec2 muv = vM.xy/vM.w + s*vec2(0.05, 0.09);
            vec4 m = texture2D(tMirror, clamp(muv, 0.001, 0.999));
            sky = mix(sky, m.rgb, m.a*0.92);
          }
          float crest = smoothstep(0.05, 0.75, vH*1.2 + n1.x*0.35 + 0.1);
          float back = pow(max(dot(-v, uSunDir), 0.0), 3.0);
          vec3 body = mix(uDeep, uShallow, 0.16 + crest*0.5 + back*0.25);
          vec3 c = mix(body, sky, clamp(f*1.1, 0.0, 1.0));
          // whitecaps
          float cap = smoothstep(0.62, 0.95, n1.y*0.7 + n2.x*0.5 + vH*0.7) * smoothstep(0.1, 0.6, n3.x + n2.y + 0.35);
          c = mix(c, uHorizon*0.55 + 0.4, cap*0.5*near);
          float fog = 1.0 - exp(-pow(dist*uFog, 2.0)*1.35);
          vec3 fd = normalize(vec3(-v.x, 0.012, -v.z));
          c = mix(c, skyBase(fd), fog);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.cam.layers.set(1);
  }

  setSize(w: number, h: number) {
    this.target.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
  }

  /** Render layer 1 mirrored in the plane y = 0, clipped at the waterline. */
  renderMirror(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.uni.uMirror.value = this.reflect ? 1 : 0;
    if (!this.reflect) return;
    const e = camera.matrixWorld.elements;
    const m = this.cam;
    m.position.set(e[12], -e[13], e[14]);
    m.up.set(e[4], -e[5], e[6]);
    const look = new THREE.Vector3(e[12] - e[8], -(e[13] - e[9]), e[14] - e[10]);
    m.lookAt(look);
    m.updateMatrixWorld();
    m.projectionMatrix.copy(camera.projectionMatrix);
    this.uni.uMirrorMat.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(m.projectionMatrix)
      .multiply(m.matrixWorldInverse);

    // Oblique near plane, so nothing below the surface leaks into the reflection.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.05).applyMatrix4(m.matrixWorldInverse);
    const cp = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pe = m.projectionMatrix.elements;
    const q = new THREE.Vector4(
      (Math.sign(cp.x) + pe[8]) / pe[0],
      (Math.sign(cp.y) + pe[9]) / pe[5],
      -1,
      (1 + pe[10]) / pe[14],
    );
    cp.multiplyScalar(2 / cp.dot(q));
    pe[2] = cp.x;
    pe[6] = cp.y;
    pe[10] = cp.z + 1;
    pe[14] = cp.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();

    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, m);
    renderer.setRenderTarget(prev);
  }
}

/** Foam collar where stone meets water. */
export function foamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: U,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      ${SKY_UNIFORMS}
      ${WAVE}
      varying vec2 vP; varying vec2 vQ; varying float vD;
      void main(){
        vP = position.xz;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vQ = vec2(w.x, w.z - uScroll);
        w.y = wave(vQ) + 0.07;
        vD = length(w.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${SKY_UNIFORMS}
      ${NOISE}
      varying vec2 vP; varying vec2 vQ; varying float vD;
      void main(){
        float r = length(vP);
        float n = fbm(vQ*1.3 + vec2(0.0, uTime*0.7));
        float ring = smoothstep(1.0, 0.45, r) * smoothstep(0.36, 0.62, n + (1.0-r)*0.4);
        float a = ring * 0.85 * exp(-pow(vD*uFog, 2.0)*2.0);
        gl_FragColor = vec4(uHorizon*0.45 + uCloudLit*0.5, a);
      }`,
  });
}

/** Blend a standard material into the sky with distance, and catch sun on its edges. */
export function airy<T extends THREE.MeshStandardMaterial>(mat: T, opts: { rim?: number; vein?: number; wet?: boolean } = {}) {
  const { rim = 0.5, vein = 0, wet = false } = opts;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAiry;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 aw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          aw = instanceMatrix * aw;
        #endif
        vAiry = (modelMatrix * aw).xyz;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vAiry;\n${SKY_UNIFORMS}\n${SKY_BASE}`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        ${wet ? "float wetK = 1.0 - smoothstep(0.25, 1.7, vAiry.y); diffuseColor.rgb *= 1.0 - 0.55*wetK; roughnessFactor *= 1.0 - 0.6*wetK;" : ""}
        ${vein ? `totalEmissiveRadiance += diffuseColor.rgb * metalnessFactor * ${vein.toFixed(2)} * (0.4 + uSunCol);` : ""}`,
      )
      .replace(
        "#include <opaque_fragment>",
        `
        vec3 aRay = vAiry - cameraPosition; float aDist = length(aRay); aRay /= aDist;
        float aRim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
        outgoingLight += uSunCol * aRim * pow(max(dot(aRay, uSunDir), 0.0), 2.0) * ${rim.toFixed(2)};
        outgoingLight += uFlash * diffuseColor.rgb * 0.5;
        float aFog = 1.0 - exp(-pow(aDist*uFog, 2.0)*1.35);
        outgoingLight = mix(outgoingLight, skyBase(normalize(vec3(aRay.x, max(aRay.y, 0.012), aRay.z))), aFog);
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `airy-${rim}-${vein}-${wet}`;
  return mat;
}
