import * as THREE from 'three';
import type { Level } from '../world/level';
/** Pooled particles (two draw calls), pooled debris chunks, birds, and wheel ruts. Nothing here allocates per frame. */
class Pool {
  readonly pts: THREE.Points; private n: number; private head = 0;
  private p: Float32Array; private v: Float32Array; private c: Float32Array; private s: Float32Array; private life: Float32Array; private max: Float32Array; private grow: Float32Array; private grav: Float32Array; private base: Float32Array;
  constructor(n: number, add: boolean) {
    this.n = n; const f = (k: number) => new Float32Array(n * k); this.p = f(3).fill(-999); this.v = f(3); this.c = f(4); this.s = f(1); this.life = f(1); this.max = f(1); this.grow = f(1); this.grav = f(1); this.base = f(1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('pc', new THREE.BufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('ps', new THREE.BufferAttribute(this.s, 1).setUsage(THREE.DynamicDrawUsage));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uH: { value: 900 } },
      vertexShader: `attribute vec4 pc; attribute float ps; varying vec4 vC; varying float vS; uniform float uH; void main(){ vC=pc; vec4 m=modelViewMatrix*vec4(position,1.0); vS=fract(position.x*3.7+position.z*1.3); gl_Position=projectionMatrix*m; gl_PointSize=min(uH*ps/max(-m.z,0.3),260.0); vC.a*=smoothstep(0.4,1.6,-m.z); }`,
      fragmentShader: add ? `varying vec4 vC; void main(){ float d=length(gl_PointCoord-0.5)*2.0; gl_FragColor=vec4(vC.rgb*vC.a*(exp(-d*d*5.0)+exp(-d*d*40.0)*2.0)*smoothstep(1.0,0.8,d),1.0); }`
        : `varying vec4 vC; varying float vS; void main(){ vec2 q=gl_PointCoord-0.5; float d=length(q)*2.0; float n=0.75+0.25*sin(q.x*17.0+vS*20.0)*sin(q.y*15.0+vS*31.0); gl_FragColor=vec4(vC.rgb,vC.a*smoothstep(1.0,0.25,d)*n); }` })); this.pts.frustumCulled = false; this.pts.renderOrder = add ? 6 : 5;
  }
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, grav: number, r: number, g: number, b: number, a: number): void {
    const i = this.head; this.head = (i + 1) % this.n; this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz; this.life[i] = this.max[i] = life; this.s[i] = size; this.grow[i] = grow; this.grav[i] = grav; this.c[i * 4] = r; this.c[i * 4 + 1] = g; this.c[i * 4 + 2] = b; this.c[i * 4 + 3] = a; this.base[i] = a;
  }
  update(dt: number): void {
    for (let i = 0; i < this.n; i++) { if (this.life[i]! <= 0) continue; const l = this.life[i]! -= dt; if (l <= 0) { this.p[i * 3 + 1] = -999; this.c[i * 4 + 3] = 0; continue; } const k = l / this.max[i]!; this.v[i * 3 + 1]! -= this.grav[i]! * dt; const dr = 1 - 1.3 * dt; this.v[i * 3]! *= dr; this.v[i * 3 + 2]! *= dr; for (let e = 0; e < 3; e++) this.p[i * 3 + e]! += this.v[i * 3 + e]! * dt; this.s[i]! += this.grow[i]! * dt; this.c[i * 4 + 3] = this.base[i]! * Math.min(1, k * 1.6); }
    for (const a of ['position', 'pc', 'ps']) this.pts.geometry.attributes[a]!.needsUpdate = true;
  }
  clear(): void { this.life.fill(0); this.p.fill(-999); this.c.fill(0); }
}
const R = Math.random, r1 = () => R() * 2 - 1, NDEB = 90, NBIRD = 30, NRUT = 300;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();
export class Particles {
  readonly group = new THREE.Group(); private soft: Pool; private hot: Pool; private deb: THREE.InstancedMesh; private d = new Float32Array(NDEB * 11); private dh = 0; private birds: THREE.InstancedMesh; private b = new Float32Array(NBIRD * 8); private bh = 0; private t = 0;
  private rut: THREE.Mesh; private rp: Float32Array; private ra: Float32Array; private rh = 0; private lx = 1e9; private lz = 0; scale = 1;
  constructor(n: number) {
    this.soft = new Pool(n, false); this.hot = new Pool(Math.floor(n * 0.6), true); this.group.add(this.soft.pts, this.hot.pts);
    this.deb = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), NDEB); this.deb.frustumCulled = false; this.deb.castShadow = true; for (let i = 0; i < NDEB; i++) this.deb.setColorAt(i, _c.set(0xffffff)); this.group.add(this.deb);
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.22, 0, 0, 0.2, 0.62, 0, 0.05, 0, 0, 0.2, 0, 0, -0.22, -0.62, 0, 0.05, 0, 0.03, -0.3, 0.06, 0, 0.3, -0.06, 0, 0.3], 3)); bg.computeVertexNormals();
    const bm = new THREE.MeshLambertMaterial({ color: 0x9fb2ae, side: THREE.DoubleSide }); bm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position; transformed.y+=abs(position.x)*instanceMatrix[3].w;`).replace('#include <project_vertex>', `mat4 bim=instanceMatrix; bim[3].w=1.0; vec4 mvPosition=modelViewMatrix*bim*vec4(transformed,1.0); gl_Position=projectionMatrix*mvPosition;`); };
    this.birds = new THREE.InstancedMesh(bg, bm, NBIRD); this.birds.frustumCulled = false; this.group.add(this.birds);
    // Ruts: a ring buffer of quads, two tracks per segment.
    this.rp = new Float32Array(NRUT * 8 * 3); this.ra = new Float32Array(NRUT * 8); const id: number[] = []; for (let i = 0; i < NRUT * 2; i++) id.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(this.rp, 3)); rg.setAttribute('ra', new THREE.BufferAttribute(this.ra, 1)); rg.setIndex(id);
    this.rut = new THREE.Mesh(rg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, vertexShader: `attribute float ra; varying float vA; void main(){ vA=ra; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`, fragmentShader: `varying float vA; void main(){ gl_FragColor=vec4(0.012,0.014,0.012,vA); }` })); this.rut.frustumCulled = false; this.rut.renderOrder = 1; this.group.add(this.rut);
  }
  setHeight(h: number): void { for (const p of [this.soft, this.hot]) (p.pts.material as THREE.ShaderMaterial).uniforms.uH!.value = h; }
  clear(): void { this.soft.clear(); this.hot.clear(); this.d.fill(0); this.b.fill(0); this.ra.fill(0); this.lx = 1e9; }
  private n(k: number): number { return Math.max(1, Math.round(k * this.scale)); }
  dust(x: number, y: number, z: number, vx: number, vz: number, n = 1, size = 0.5): void { for (let i = this.n(n); i > 0; i--) this.soft.emit(x + r1() * 0.3, y + R() * 0.2, z + r1() * 0.3, vx * 0.2 + r1(), 0.6 + R() * 1.4, vz * 0.2 + r1(), 0.7 + R() * 0.6, size * (0.6 + R() * 0.6), 1.5, 0.3, 0.10, 0.10, 0.075, 0.26); }
  mud(x: number, y: number, z: number, vx: number, vz: number, n = 2): void { for (let i = this.n(n); i > 0; i--) this.soft.emit(x, y, z, vx * 0.35 + r1() * 2, 2 + R() * 4, vz * 0.35 + r1() * 2, 0.5 + R() * 0.4, 0.13 + R() * 0.12, 0, 13, 0.05, 0.034, 0.02, 0.95); }
  splash(x: number, y: number, z: number, vx: number, vz: number, n = 3, k = 1): void { for (let i = this.n(n); i > 0; i--) { this.soft.emit(x + r1() * 0.4, y + 0.05, z + r1() * 0.4, vx * 0.4 + r1() * 2.6 * k, (1.5 + R() * 4.4) * k, vz * 0.4 + r1() * 2.6 * k, 0.45 + R() * 0.45, 0.22 * k + R() * 0.3, 1.1, 10, 0.34, 0.45, 0.47, 0.34); } }
  spark(x: number, y: number, z: number, n = 8, k = 1): void { for (let i = this.n(n); i > 0; i--) this.hot.emit(x, y, z, r1() * 5 * k, R() * 5 * k, r1() * 5 * k, 0.25 + R() * 0.45, 0.09 + R() * 0.07, -0.08, 11, 1.8, 1.25, 0.55, 1); }
  electric(x: number, y: number, z: number, n = 5): void { for (let i = this.n(n); i > 0; i--) this.hot.emit(x + r1() * 1.3, y + R() * 1.2, z + r1() * 1.3, r1() * 3, r1() * 3, r1() * 3, 0.12 + R() * 0.2, 0.22, -0.4, 3, 0.7, 1.35, 2.2, 1); }
  smoke(x: number, y: number, z: number, dark = 0.06, size = 0.4, up = 1.4): void { this.soft.emit(x + r1() * 0.2, y, z + r1() * 0.2, r1() * 0.4, up, r1() * 0.4, 1.3 + R(), size, 1.1, -0.3, dark, dark * 1.05, dark * 1.05, 0.34); }
  breath(x: number, y: number, z: number, vx: number, vz: number): void { this.soft.emit(x, y, z, vx + r1() * 0.6, 0.3 + r1() * 0.4, vz + r1() * 0.6, 0.9 + R() * 0.5, 0.35, 1.6, -0.2, 0.32, 0.38, 0.39, 0.26); }
  leaf(x: number, y: number, z: number, n = 1): void { for (let i = this.n(n); i > 0; i--) { const g = R(); this.soft.emit(x + r1() * 1.4, y + r1(), z + r1() * 1.4, 1.2 + r1() * 1.6, -0.3 + R(), r1() * 1.6, 2 + R() * 2, 0.09 + R() * 0.06, 0, 0.7, 0.13 + g * 0.13, 0.17 + g * 0.05, 0.04, 0.95); } }
  burst(x: number, y: number, z: number, c: number, n = 14): void { _c.set(c); for (let i = this.n(n); i > 0; i--) { const a = R() * 6.28, v = 2 + R() * 4; this.hot.emit(x, y, z, Math.cos(a) * v, 1 + R() * 4, Math.sin(a) * v, 0.35 + R() * 0.4, 0.2, -0.2, 5, _c.r * 1.6, _c.g * 1.6, _c.b * 1.6, 1); } }
  flame(x: number, y: number, z: number): void { this.hot.emit(x, y, z, r1() * 0.6, 1.5 + R() * 2, r1() * 0.6, 0.3 + R() * 0.3, 0.5, -0.8, -2, 2.6, 0.55, 0.3, 1); if (R() < 0.4) this.smoke(x, y + 0.4, z, 0.16, 0.5, 2.4); }
  debris(x: number, y: number, z: number, n: number, color: number, size: number, vx = 0, vz = 0, pw = 4): void {
    for (let i = this.n(n); i > 0; i--) { const k = this.dh, o = k * 11; this.dh = (k + 1) % NDEB; const D = this.d; D[o] = x + r1() * size; D[o + 1] = y + R() * size; D[o + 2] = z + r1() * size; D[o + 3] = vx * 0.5 + r1() * pw; D[o + 4] = 2 + R() * pw; D[o + 5] = vz * 0.5 + r1() * pw; D[o + 6] = R() * 6; D[o + 7] = r1() * 9; D[o + 8] = 3 + R() * 2; D[o + 9] = size * (0.18 + R() * 0.4); D[o + 10] = 1 + R() * 2; this.deb.setColorAt(k, _c.set(color).multiplyScalar(0.7 + R() * 0.6)); } if (this.deb.instanceColor) this.deb.instanceColor.needsUpdate = true;
  }
  flock(x: number, y: number, z: number, n = 9): void { for (let i = 0; i < n; i++) { const o = this.bh * 8; this.bh = (this.bh + 1) % NBIRD; const a = R() * 6.28; this.b.set([x + r1() * 4, y + r1() * 2, z + r1() * 4, Math.cos(a) * (5 + R() * 4), 3.5 + R() * 3, Math.sin(a) * (5 + R() * 4), 6 + R() * 2, R() * 6], o); } }
  track(x: number, y: number, z: number, yaw: number, h: number, L: Level, strong: number): void {
    const d = Math.hypot(x - this.lx, z - this.lz); if (d < 0.7) return; const brk = d > 4 || strong <= 0, rx = Math.cos(yaw), rz = -Math.sin(yaw);
    if (!brk) { const o = this.rh; this.rh = (o + 1) % NRUT; for (let s = 0; s < 2; s++) { const q = (o * 2 + s) * 4, sx = (s ? 1 : -1) * h; for (let e = 0; e < 4; e++) { const bx = e < 2 ? this.lx : x, bz = e < 2 ? this.lz : z, w = sx + (e % 2 ? 0.15 : -0.15), px = bx + rx * w, pz = bz + rz * w; this.rp[(q + e) * 3] = px; this.rp[(q + e) * 3 + 1] = L.height(px, pz) + 0.03; this.rp[(q + e) * 3 + 2] = pz; this.ra[q + e] = strong; } } const g = this.rut.geometry; g.attributes.position!.needsUpdate = true; g.attributes.ra!.needsUpdate = true; }
    this.lx = x; this.lz = z; void y;
  }
  update(dt: number, L: Level): void {
    this.t += dt; this.soft.update(dt); this.hot.update(dt); const D = this.d;
    for (let k = 0; k < NDEB; k++) { const o = k * 11; if (D[o + 8]! <= 0) { this.deb.setMatrixAt(k, _m.makeScale(0, 0, 0)); continue; } D[o + 8]! -= dt; D[o + 4]! -= 16 * dt; for (let e = 0; e < 3; e++) D[o + e]! += D[o + 3 + e]! * dt; const g = L.ground(D[o]!, D[o + 2]!, D[o + 1]! + 1) + D[o + 9]! * 0.4; if (D[o + 1]! < g) { D[o + 1] = g; D[o + 4]! *= -0.35; D[o + 3]! *= 0.6; D[o + 5]! *= 0.6; D[o + 7]! *= 0.5; } D[o + 6]! += D[o + 7]! * dt; const f = Math.min(1, D[o + 8]!), s = D[o + 9]! * f; _m.compose(_p.set(D[o]!, D[o + 1]!, D[o + 2]!), _q.setFromEuler(_e.set(D[o + 6]!, D[o + 6]! * 0.7, 0)), _s.set(s * D[o + 10]!, s * 0.6, s)); this.deb.setMatrixAt(k, _m); }
    this.deb.instanceMatrix.needsUpdate = true; const B = this.b;
    for (let k = 0; k < NBIRD; k++) { const o = k * 8; if (B[o + 6]! <= 0) { this.birds.setMatrixAt(k, _m.makeScale(0, 0, 0)); continue; } B[o + 6]! -= dt; for (let e = 0; e < 3; e++) B[o + e]! += B[o + 3 + e]! * dt; const yaw = Math.atan2(-B[o + 3]!, -B[o + 5]!); _m.compose(_p.set(B[o]!, B[o + 1]!, B[o + 2]!), _q.setFromEuler(_e.set(0.2, yaw, 0)), _s.setScalar(1)); _m.elements[15] = Math.sin(this.t * 22 + B[o + 7]!) * 0.9; this.birds.setMatrixAt(k, _m); }
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
