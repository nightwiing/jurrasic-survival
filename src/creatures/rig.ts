import * as THREE from 'three';
import { clamp, damp, lerp, wrap } from '../core/math';
import { U } from '../fx/materials';
import { assemble, buildHull, type Part, type Prim } from './sdf';
import type { Gait, GaitSpec } from './gait';
type V = [number, number, number];
export interface LegDef { bones: [string, string, string, string]; root: string; hip: V; knee: V; ankle: V; toe: V; pole: 1 | -1; out: number }
export interface RigDef {
  id: string; bones: [string, string | null, V][]; prims: Prim[]; parts: () => Part[]; color: (x: number, y: number, z: number, n: V, out: THREE.Color) => void; cell: number; soft: number;
  legs: LegDef[]; gait: GaitSpec; neck: string[]; head: string; jaw: string; jawRest: number; tail: string[]; spine: string[]; bob: number; sway: number; bump: number; eye: number; gloss?: number;
  /** Optional GLSL run per pixel: may change `diffuseColor.rgb`; `vRest` is the rest-pose position. */ paint?: string;
}
/** What a creature is doing right now; every value is smoothed by the rig so states blend. */
export interface PoseIn { speed: number; turn: number; lookYaw: number; lookPitch: number; jaw: number; headDrop: number; crouch: number; pitch: number; roll: number; breath: number; excite: number; flap: number; wing: number }
export const poseIn = (): PoseIn => ({ speed: 0, turn: 0, lookYaw: 0, lookPitch: 0, jaw: 0, headDrop: 0, crouch: 0, pitch: 0, roll: 0, breath: 1, excite: 0, flap: 0, wing: 1 });
const geoCache = new Map<string, THREE.BufferGeometry>();
let skinMat: Map<string, THREE.MeshStandardMaterial> | null = null;
function material(d: RigDef): THREE.MeshStandardMaterial {
  skinMat ??= new Map(); const have = skinMat.get(d.id); if (have) return have;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: d.gloss ?? 0.62, metalness: 0, side: d.id === 'ptera' || d.id === 'raptor' ? THREE.DoubleSide : THREE.FrontSide });
  // Skin is projected from three sides in the rest pose, so it stays glued on while the body moves. vAx carries the rest axes into view space for the bumps.
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, { uNoise: U.uNoise, uHide: U.uHide, uFlash: U.uFlash, uWet: U.uWet });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float glow; varying float vGlow; varying vec3 vRest; varying vec3 vRN; varying mat3 vAx;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vGlow=glow; vRest=position; vRN=normal;`)
      .replace('#include <skinnormal_vertex>', `#include <skinnormal_vertex>\n #ifdef USE_SKINNING\n vAx=normalMatrix*mat3(skinMatrix);\n #else\n vAx=normalMatrix;\n #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise,uHide; uniform float uFlash,uWet; varying float vGlow; varying vec3 vRest; varying vec3 vRN; varying mat3 vAx; vec3 skG; float skH; bool isSkin;
      // Height, per-scale id and a rest-space gradient from one triplanar lookup.
      vec4 tri(sampler2D t,vec3 p,vec3 w,out vec3 g){ vec4 a=texture2D(t,p.zy),b=texture2D(t,p.xz),c=texture2D(t,p.xy); vec2 ga=a.rg*2.0-1.0,gb=b.rg*2.0-1.0,gc=c.rg*2.0-1.0; g=vec3(0.0,ga.y,ga.x)*w.x+vec3(gb.x,0.0,gb.y)*w.y+vec3(gc.x,gc.y,0.0)*w.z; return a*w.x+b*w.y+c*w.z; }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      isSkin=abs(vGlow)<0.01; skG=vec3(0.0); skH=1.0;
      if(isSkin){ vec3 w=pow(abs(normalize(vRN)),vec3(4.0)); w/=w.x+w.y+w.z; vec3 g1,g2,g3,g4;
        vec4 fine=tri(uHide,vRest*${(d.bump * 0.95).toFixed(3)},w,g1), big=tri(uHide,vRest*${(d.bump * 0.31).toFixed(3)}+0.37,w,g2), lump=tri(uNoise,vRest*${(d.bump * 0.23).toFixed(3)},w,g3);
        // Hanging skin: long folds that run down the flanks and round the neck.
        vec4 fold=tri(uNoise,vRest*vec3(0.10,0.07,0.52)*${d.bump.toFixed(2)},w,g4); float bk=smoothstep(0.35,0.75,lump.b);
        skG=g1*0.60+g2*0.75*bk+g3*0.55+g4*vec3(0.2,0.15,0.9)*1.15; skH=fine.b*mix(1.0,0.45+0.55*big.b,bk);
        diffuseColor.rgb*=(0.42+0.70*skH)*(0.80+0.36*fine.a)*(0.70+0.62*lump.b)*(0.72+0.5*fold.b);
        ${d.paint ?? ''} }
      else if(vGlow<-2.5){ vec4 v=texture2D(uNoise,vec2(vRest.x*0.22,vRest.z*1.7)),b=texture2D(uNoise,vRest.xz*0.6); diffuseColor.rgb*=0.45+0.6*v.b+0.45*b.b; } // wing skin
      else if(vGlow<-1.5){ diffuseColor.rgb*=0.45+1.0*texture2D(uNoise,vRest.zy*vec2(2.0,14.0)+vRest.x*3.0).b; } // feathers
      else if(vGlow<0.0){ vec3 w=pow(abs(normalize(vRN)),vec3(4.0)); w/=w.x+w.y+w.z; vec3 g; diffuseColor.rgb*=0.55+0.9*tri(uNoise,vRest*${(d.bump * 0.6).toFixed(3)},w,g).b; }`)
      // Eyes adapt to headlights: very strong light is compressed, so pale hides keep their markings.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n { vec3 ir=reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(0.004)); float k=max(ir.r,max(ir.g,ir.b)); reflectedLight.directDiffuse*=k>0.7?(0.7+(k-0.7)/(1.0+(k-0.7)*0.9))/k:1.0; }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=isSkin?mix(0.78,0.40,uWet*(0.35+0.65*skH))+0.12*(1.0-skH):vGlow>0.0?0.08:vGlow<-1.5?0.86:0.38;`)
      .replace('#include <normal_fragment_maps>', `if(isSkin){ vec3 rn=normalize(vRN); vec3 g=skG-dot(skG,rn)*rn; normal=normalize(normal-vAx*g*0.62); }`)
      .replace('#include <emissivemap_fragment>', `float rimF=pow(1.0-clamp(dot(normalize(vViewPosition),normal),0.0,1.0),3.0); totalEmissiveRadiance+=vec3(0.055,0.066,0.078)*rimF*(0.32+6.0*uFlash); totalEmissiveRadiance+=vColor.rgb*max(vGlow,0.0)*${d.eye.toFixed(1)};`); };
  m.customProgramCacheKey = () => 'skin' + d.id; skinMat.set(d.id, m); return m;
}
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), v5 = new THREE.Vector3(), v6 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), eu = new THREE.Euler(), inv = new THREE.Matrix4(), ONE = new THREE.Vector3(1, 1, 1);
export class Rig {
  readonly mesh: THREE.SkinnedMesh; readonly def: RigDef; private M: THREE.Matrix4[]; private ix = new Map<string, number>(); private bones: THREE.Bone[]; private rest: V[]; private par: number[]; private rot: THREE.Euler[]; private s: PoseIn = poseIn(); private t = Math.abs(Math.sin(rigSeed++ * 12.9)) * 20; private tailYaw: number[]; private bobY = 0; private gy = 0; private init = false; private slopeP = 0; private slopeR = 0; readonly headPos = new THREE.Vector3();
  constructor(def: RigDef) {
    this.def = def; const names = def.bones.map((b) => b[0]); names.forEach((n, i) => this.ix.set(n, i)); this.rest = def.bones.map((b) => b[2]); this.par = def.bones.map((b) => (b[1] ? this.ix.get(b[1])! : -1)); this.M = names.map(() => new THREE.Matrix4()); this.rot = names.map(() => new THREE.Euler(0, 0, 0, 'YXZ')); this.tailYaw = def.tail.map(() => 0);
    let g = geoCache.get(def.id); if (!g) { g = assemble(buildHull(def.prims, names, def.cell, def.soft), def.parts(), names, def.color); geoCache.set(def.id, g); }
    this.bones = names.map(() => new THREE.Bone()); const invs = this.rest.map((r) => new THREE.Matrix4().makeTranslation(-r[0], -r[1], -r[2])); this.mesh = new THREE.SkinnedMesh(g, material(def)); this.mesh.bind(new THREE.Skeleton(this.bones, invs), new THREE.Matrix4()); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.rotation.order = 'YXZ';
  }
  bone(n: string): number { return this.ix.get(n)!; }
  /** World position of a bone head after the last update. */
  world(n: string, out: THREE.Vector3, dz = 0, dy = 0): THREE.Vector3 { const i = this.bone(n), r = this.rest[i]!; void r; return out.set(0, dy, dz).applyMatrix4(this.M[i]!).applyMatrix4(this.mesh.matrixWorld); }
  private leg(L: LegDef, fx: number, fy: number, fz: number, lift: number): void {
    // Everything here is in creature space.
    const P = this.M[this.bone(L.root)]!, rr = this.rest[this.bone(L.root)]!, hip = v1.set(L.hip[0] - rr[0], L.hip[1] - rr[1], L.hip[2] - rr[2]).applyMatrix4(P), toe = v2.set(fx, fy + L.toe[1], fz);
    const l1 = Math.hypot(L.knee[0] - L.hip[0], L.knee[1] - L.hip[1], L.knee[2] - L.hip[2]), l2 = Math.hypot(L.ankle[0] - L.knee[0], L.ankle[1] - L.knee[1], L.ankle[2] - L.knee[2]), md = v3.set(L.ankle[0] - L.toe[0], L.ankle[1] - L.toe[1], L.ankle[2] - L.toe[2]), l3 = md.length(); md.divideScalar(l3);
    const back = clamp((toe.z - (hip.z + L.toe[2] - L.hip[2])) / (l1 + l2), -0.7, 0.9), ph = -clamp(back, -0.15, 0.9) * 0.85 * (1 - lift) + lift * (0.75 + 0.3 * back) * (L.pole < 0 ? 1 : 0.7); md.applyAxisAngle(v4.set(1, 0, 0), ph);
    const ank = v4.copy(toe).addScaledVector(md, l3), maxd = (l1 + l2) * 0.988;
    for (let i = 0; i < 5 && ank.distanceTo(hip) > maxd; i++) { v5.subVectors(hip, toe).normalize(); md.lerp(v5, 0.4).normalize(); ank.copy(toe).addScaledVector(md, l3); }
    v5.subVectors(ank, hip); let d = v5.length(); if (d > maxd) { d = maxd; } v5.normalize(); const a = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), h = l1 * Math.sqrt(1 - a * a);
    v6.set(Math.sign(L.hip[0]) * L.out, 0.12, L.pole); v6.addScaledVector(v5, -v6.dot(v5)).normalize(); const kx = hip.x + v5.x * a * l1 + v6.x * h, ky = hip.y + v5.y * a * l1 + v6.y * h, kz = hip.z + v5.z * a * l1 + v6.z * h;
    this.seg(L.bones[0], L.hip, L.knee, hip.x, hip.y, hip.z, kx, ky, kz); this.seg(L.bones[1], L.knee, L.ankle, kx, ky, kz, ank.x, ank.y, ank.z); this.seg(L.bones[2], L.ankle, L.toe, ank.x, ank.y, ank.z, toe.x, toe.y, toe.z);
    q1.setFromEuler(eu.set(-lift * 0.75 - Math.max(0, back) * 0.1, 0, 0)); this.M[this.bone(L.bones[3])]!.compose(toe, q1, ONE);
  }
  private seg(bn: string, r0: V, r1: V, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
    const a = _a.set(r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]).normalize(), b = _b.set(bx - ax, by - ay, bz - az).normalize(); q2.setFromUnitVectors(a, b); this.M[this.bone(bn)]!.compose(_p.set(ax, ay, az), q2, ONE);
  }
  /** `k` interpolates the gait between fixed steps. */
  update(dt: number, k: number, x: number, y: number, z: number, yaw: number, inp: PoseIn, gait: Gait | null, ground: ((x: number, z: number) => number) | null): void {
    const D = this.def, s = this.s; this.t += dt * (0.7 + inp.breath * 0.4); for (const key in s) { const q = key as keyof PoseIn; s[q] = this.init ? damp(s[q], inp[q], q === 'jaw' || q === 'flap' ? 14 : q === 'headDrop' ? 10 : 6.5, dt) : inp[q]; }
    const T = this.t, run = clamp(s.speed / D.gait.runSpeed, 0, 1), root = this.mesh; let by = y;
    if (gait) {
      let a = 0; for (const f of gait.feet) a += lerp(f.py, f.y, k) - f.lift * D.gait.lift * (0.45 + 0.55 * run); a /= gait.feet.length; void a; const fz = -Math.cos(yaw), fx = -Math.sin(yaw), ln = Math.abs(D.gait.legs[0]!.z - D.gait.legs[D.gait.legs.length - 1]!.z) || 1.6;
      if (ground) { const g0 = ground(x + fx * ln * 0.5, z + fz * ln * 0.5), g1 = ground(x - fx * ln * 0.5, z - fz * ln * 0.5); this.slopeP = damp(this.slopeP, Math.atan2(g0 - g1, ln), 5, dt); by = (g0 + g1) / 2; }
      this.gy = this.init ? damp(this.gy, by, 9, dt) : by; by = this.gy; void this.slopeR;
    }
    root.position.set(x, by, z); root.rotation.set(0, yaw, 0); root.updateMatrixWorld(true); const ph = gait ? gait.phase * Math.PI * 2 : T;
    for (const e of this.rot) e.set(0, 0, 0);
    // Pelvis: bob twice per stride, roll toward the planted foot, pitch with slope and effort.
    this.bobY = -Math.abs(Math.sin(ph)) * D.bob * (0.3 + run) - s.crouch * D.legs[0]!.hip[1] * 0.2 + Math.sin(T * 1.7) * 0.012 * D.legs[0]!.hip[1]; const pel = this.rot[0]!; pel.x = this.slopeP * 0.75 + s.pitch + Math.sin(ph * 2) * 0.02 * run; pel.z = s.roll + Math.sin(ph) * 0.045 * (0.4 + run) - clamp(s.turn * run * 0.16, -0.2, 0.2); pel.y = Math.sin(ph) * 0.05 * run;
    D.spine.forEach((n, i) => { const r = this.rot[this.bone(n)]!; r.y = s.turn * 0.1 - Math.sin(ph) * 0.045 * run; r.x = -this.slopeP * 0.2 - s.headDrop * 0.12 + Math.sin(T * 1.7 + i) * 0.012 * s.breath; r.z = -Math.sin(ph) * 0.03 * run; });
    const nk = D.neck.length + 1, ly = clamp(s.lookYaw + s.turn * 0.18, -1.5, 1.5); D.neck.forEach((n, i) => { const r = this.rot[this.bone(n)]!; r.y = ly / nk; r.x = s.lookPitch / nk - s.headDrop * 0.34 / D.neck.length * 1.6 - this.slopeP * 0.45 / D.neck.length + Math.sin(ph * 2 + 0.9 + i * 0.3) * 0.028 * run + Math.sin(T * 1.7 + 1 + i) * 0.014; r.z = -pel.z * 0.5; });
    const hd = this.rot[this.bone(D.head)]!; hd.y = ly / nk + Math.sin(T * 0.63) * 0.05 * (1 - run); hd.x = s.lookPitch / nk + s.headDrop * 0.22 - Math.sin(ph * 2 + 0.6) * 0.03 * run + Math.sin(T * 23) * 0.02 * s.excite; hd.z = Math.sin(T * 0.41) * 0.05 + Math.sin(T * 19) * 0.025 * s.excite; if (D.jaw) this.rot[this.bone(D.jaw)]!.x = D.jawRest - s.jaw * 0.62 - Math.max(0, Math.sin(T * 1.7)) * 0.035 * s.breath;
    // Tail: each joint follows the one before with a delay, so turns whip down its length.
    D.tail.forEach((n, i) => { const r = this.rot[this.bone(n)]!, tgt = -s.turn * 0.17 + Math.sin(ph - i * 0.62) * D.sway * (0.35 + run) + Math.sin(T * 0.7 - i * 0.7) * 0.045; this.tailYaw[i] = damp(this.tailYaw[i]!, i === 0 ? tgt : lerp(tgt, this.tailYaw[i - 1]!, 0.65), 7 - i * 0.7, dt); r.y = this.tailYaw[i]!; r.x = Math.sin(ph * 2 - i * 0.8) * 0.02 * run + Math.sin(T * 0.9 - i * 0.6) * 0.022 - this.slopeP * 0.1 + s.headDrop * 0.03; });
    this.wings(s, T);
    const leg = this.legIdx ??= new Set(D.legs.flatMap((l) => l.bones.map((b) => this.bone(b))));
    for (let i = 0; i < this.rest.length; i++) { if (leg.has(i)) continue; const p = this.par[i]!, r = this.rest[i]!, e = this.rot[i]!; q1.setFromEuler(e); if (p < 0) { this.M[i]!.compose(v1.set(r[0], r[1] + this.bobY, r[2]), q1, ONE); } else { const pr = this.rest[p]!; m1.compose(v1.set(r[0] - pr[0], r[1] - pr[1], r[2] - pr[2]), q1, ONE); this.M[i]!.multiplyMatrices(this.M[p]!, m1); } }
    if (gait) { inv.copy(root.matrixWorld).invert(); D.legs.forEach((L, i) => { const f = gait.feet[i]!; v1.set(lerp(f.px, f.x, k), lerp(f.py, f.y, k), lerp(f.pz, f.z, k)).applyMatrix4(inv); this.leg(L, v1.x, v1.y, v1.z, f.lift); }); }
    else for (const L of D.legs) { const r = this.rest[this.bone(L.root)]!; v1.set(L.toe[0] * 0.8 - r[0], L.toe[1] + (L.hip[1] - L.toe[1]) * 0.35 - r[1], L.toe[2] + 1.0 - r[2]).applyMatrix4(this.M[this.bone(L.root)]!); this.leg(L, v1.x, v1.y, v1.z, 0.9); }
    for (let i = 0; i < this.bones.length; i++) this.bones[i]!.matrixWorld.multiplyMatrices(root.matrixWorld, this.M[i]!); this.world(D.head, this.headPos); this.init = true; void m2; void wrap;
  }
  private legIdx: Set<number> | null = null;
  private wings(s: PoseIn, T: number): void {
    if (!this.ix.has('wingL1')) return; const f = Math.sin(T * 7) * 0.55 * s.flap; void T;
    for (const [side, sg] of [['L', -1], ['R', 1]] as const) { const a = this.rot[this.bone('wing' + side + '1')]!, b = this.rot[this.bone('wing' + side + '2')]!; a.z = sg * (f + 0.12 + (1 - s.wing) * 0.35); a.y = sg * (1 - s.wing) * -0.9; b.z = sg * (Math.sin(T * 7 - 0.9) * 0.4 * s.flap - 0.08); b.y = sg * (1 - s.wing) * -0.9; }
  }
  snap(): void { this.init = false; }
}
let rigSeed = 1; const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3();
