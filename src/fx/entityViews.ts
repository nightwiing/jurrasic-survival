import * as THREE from 'three';
import { clamp, lerp, wrap } from '../core/math';
import type { Sim } from '../core/sim';
import type { Actor } from '../creatures/actor';
import { Rig, type RigDef } from '../creatures/rig';
import { REX } from '../creatures/species/rex'; import { RAPTOR } from '../creatures/species/raptor'; import { TRIKE } from '../creatures/species/triceratops'; import { SAUROPOD } from '../creatures/species/sauropod'; import { PTERA } from '../creatures/species/pteranodon'; import { ORNITHOPOD } from '../creatures/species/ornithopod';
import { PICKUP_INFO } from '../pickups/pickups';
import { merge, paint, propGeometry, tube } from '../world/propGeometry';
import type { PickupType } from '../world/level';
import type { PropType } from '../world/props';
import { foliageMaterial, U } from './materials';
import type { Particles } from './particles';

const DEFS: Record<string, RigDef> = { rex: REX, raptor: RAPTOR, trike: TRIKE, sauropod: SAUROPOD, ptera: PTERA, ornithopod: ORNITHOPOD };
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Binds simulation actors to rigs. Rigs are pooled per species and reused between runs. */
export class CreatureViews {
  readonly group = new THREE.Group(); private rigs = new Map<Actor, Rig>(); private spare = new Map<string, Rig[]>(); readonly head = new THREE.Vector3(); rexRig: Rig | null = null;
  /** Builds every species up front so nothing hitches mid-run. */
  *warm(): Generator<string> { for (const id of Object.keys(DEFS)) { const n = id === 'raptor' ? 5 : id === 'ornithopod' ? 8 : id === 'sauropod' ? 5 : id === 'ptera' ? 3 : 1, l: Rig[] = []; for (let i = 0; i < n; i++) { const r = new Rig(DEFS[id]!); r.mesh.visible = false; this.group.add(r.mesh); l.push(r); } this.spare.set(id, l); yield id; } }
  reset(): void { for (const [a, r] of this.rigs) { r.mesh.visible = false; this.spare.get(a.species)!.push(r); } this.rigs.clear(); this.rexRig = null; }
  update(sim: Sim, k: number, dt: number, view: number): void {
    const c = sim.car.cur, one = (a: Actor) => {
      let r = this.rigs.get(a); if (!a.active) { if (r) { r.mesh.visible = false; this.spare.get(a.species)!.push(r); this.rigs.delete(a); } return; }
      if (!r) { r = this.spare.get(a.species)!.pop() ?? new Rig(DEFS[a.species]!); if (!r.mesh.parent) this.group.add(r.mesh); r.snap(); this.rigs.set(a, r); }
      const d = Math.hypot(a.x - c.x, a.z - c.z); r.mesh.visible = d < view; if (!r.mesh.visible) return; r.mesh.castShadow = a.species === 'ornithopod' ? false : a.species === 'raptor' ? d < 18 : d < 48;
      const jump = Math.hypot(a.x - a.px, a.z - a.pz) > 3, q = jump ? 1 : k, y = lerp(a.py, a.y, q); r.update(dt, q, lerp(a.px, a.x, q), y, lerp(a.pz, a.z, q), a.pyaw + wrap(a.yaw - a.pyaw) * q, a.pose, a.gait, a.air > 0.02 || !a.gait ? null : a.ground); if (a.air > 0.02) { r.mesh.position.y = y + a.air; } if (a.species === 'rex') { this.rexRig = r; r.world('head', this.head, -1.4, -0.1); }
    };
    one(sim.rex); for (const a of sim.pack.all) one(a); one(sim.trike); for (const a of sim.herd) one(a); for (const a of sim.pteras) one(a); for (const a of sim.flock) one(a);
  }
}
function pickupGeo(t: PickupType): THREE.BufferGeometry {
  const c = PICKUP_INFO[t].color, b = (w: number, h: number, d: number, col: number, x = 0, y = 0, z = 0) => paint(new THREE.BoxGeometry(w, h, d), col, undefined, 0).translate(x, y, z), cy = (r: number, h: number, col: number, y = 0, n = 12) => paint(new THREE.CylinderGeometry(r, r, h, n), col, undefined, 0).translate(0, y, 0);
  switch (t) {
    case 'marker': return merge([paint(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 20).rotateX(Math.PI / 2), c, undefined, 0), paint(new THREE.TorusGeometry(0.42, 0.055, 6, 22), 0xffe08a, undefined, 0), b(0.1, 0.5, 0.12, 0x6b4a10), b(0.5, 0.1, 0.12, 0x6b4a10)]);
    case 'scrap': return merge([[0, 0], [0.3, 0.17], [-0.3, 0.17], [0, 0.35], [0, -0.35], [0.3, -0.17], [-0.3, -0.17]].map(([x, y]) => paint(new THREE.CylinderGeometry(0.16, 0.16, 0.8, 6).rotateX(Math.PI / 2), 0x8fa6ac, 0xc6d4d6, 0.1).translate(x!, y!, 0)).concat([paint(new THREE.TorusGeometry(0.55, 0.05, 5, 6), 0xd8782c, undefined, 0)]));
    case 'glass': return merge([b(0.95, 1.05, 0.06, c), b(1.05, 0.09, 0.14, 0xeafff8, 0, 0.55), b(1.05, 0.09, 0.14, 0xeafff8, 0, -0.55), b(0.09, 1.15, 0.14, 0xeafff8, 0.52), b(0.09, 1.15, 0.14, 0xeafff8, -0.52), b(0.12, 0.5, 0.1, 0xffffff), b(0.5, 0.12, 0.1, 0xffffff)]);
    case 'wheel': return merge([paint(new THREE.TorusGeometry(0.5, 0.12, 7, 20), 0x2a2018, undefined, 0), paint(new THREE.TorusGeometry(0.38, 0.06, 6, 18), c, undefined, 0), ...[0, 1, 2, 3].map((i) => b(0.09, 0.8, 0.09, c).rotateZ(i * Math.PI / 4)), cy(0.13, 0.26, 0xffd08a).rotateX(Math.PI / 2)]);
    case 'med': return merge([b(0.85, 0.65, 0.32, 0xeef5ea), b(0.9, 0.16, 0.36, 0xdfe8da, 0, 0.3), b(0.14, 0.42, 0.38, 0x1fae4a), b(0.42, 0.14, 0.38, 0x1fae4a), paint(new THREE.TorusGeometry(0.2, 0.04, 5, 10, Math.PI), 0x1fae4a, undefined, 0).translate(0, 0.38, 0)]);
    case 'power': return merge([cy(0.28, 0.9, c), cy(0.31, 0.12, 0xd9ecff, 0.45), cy(0.31, 0.12, 0xd9ecff, -0.45), cy(0.12, 0.14, 0xffffff, 0.56), cy(0.295, 0.1, 0xffffff, 0)]);
    case 'flare': return merge([cy(0.13, 0.95, c), cy(0.15, 0.14, 0x3a1410, -0.42), cy(0.09, 0.14, 0xffd08a, 0.52), cy(0.135, 0.08, 0xffffff, 0.12)].map((g) => g.rotateZ(0.5)));
    case 'drone': return merge([b(0.7, 0.26, 0.5, c), b(0.3, 0.16, 0.2, 0x222a2a, 0, -0.18), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => paint(new THREE.TorusGeometry(0.2, 0.035, 5, 12).rotateX(Math.PI / 2), 0x222a2a, undefined, 0).translate(x * 0.52, 0.12, z * 0.34))), b(0.12, 0.12, 0.05, 0x7ff5ff, 0, 0, -0.27)]);
    case 'shield': return merge([paint(new THREE.TorusGeometry(0.55, 0.1, 8, 26), c, undefined, 0), paint(new THREE.TorusGeometry(0.36, 0.04, 6, 6), 0xe6ccff, undefined, 0), paint(new THREE.OctahedronGeometry(0.17), 0xffffff, undefined, 0)]);
    case 'mask': return merge([cy(0.3, 0.75, 0x3f9a2c, -0.05), cy(0.31, 0.16, c, 0.1), cy(0.31, 0.08, c, -0.25), paint(new THREE.SphereGeometry(0.3, 12, 6, 0, 6.3, 0, 1.57), 0x3f9a2c, undefined, 0).translate(0, 0.32, 0), cy(0.08, 0.2, 0xdddddd, 0.66), b(0.3, 0.06, 0.08, 0xdddddd, 0.12, 0.72)]);
    case 'box': return merge([b(1, 0.62, 0.55, 0xc0221a), b(1.06, 0.1, 0.6, 0x2a0d0a, 0, 0.12), b(0.4, 0.08, 0.1, 0x2a0d0a, 0, 0.42), b(0.18, 0.12, 0.06, 0xffffff, 0.28, -0.12, 0.29), b(0.5, 0.05, 0.57, 0xffb09a, 0, -0.2)]);
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color(), CAP = 90;
/** Pickups: a distinct shape per type, a coloured ground ring and a halo, all instanced. */
export class PickupViews {
  readonly group = new THREE.Group(); private im = new Map<PickupType, THREE.InstancedMesh>(); private ring: THREE.InstancedMesh; private halo: THREE.Points; private hp = new Float32Array(CAP * 3); private hc = new Float32Array(CAP * 4); private n = new Map<PickupType, number>();
  constructor() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); mat.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * 0.42;'); };
    for (const t of Object.keys(PICKUP_INFO) as PickupType[]) { const i = new THREE.InstancedMesh(pickupGeo(t), mat, t === 'marker' ? 60 : 20); i.frustumCulled = false; i.count = 0; this.im.set(t, i); this.group.add(i); }
    this.ring = new THREE.InstancedMesh(new THREE.RingGeometry(0.75, 0.92, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), CAP); this.ring.frustumCulled = false; this.ring.setColorAt(0, _c); this.ring.renderOrder = 4; this.group.add(this.ring);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.hp, 3)); g.setAttribute('pc', new THREE.BufferAttribute(this.hc, 4)); this.halo = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: `attribute vec4 pc; varying vec4 vC; void main(){ vC=pc; vec4 m=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*m; gl_PointSize=clamp(1500.0*pc.a/max(-m.z,1.0),2.0,170.0); vC.a=exp(m.z*0.012); }`, fragmentShader: `varying vec4 vC; void main(){ float d=length(gl_PointCoord-0.5)*2.0; gl_FragColor=vec4(vC.rgb*vC.a*exp(-d*d*4.5)*0.34*smoothstep(1.0,0.7,d),1.0); }` })); this.halo.frustumCulled = false; this.halo.renderOrder = 5; this.group.add(this.halo);
  }
  update(sim: Sim, t: number): void {
    for (const k of this.im.keys()) this.n.set(k, 0); let h = 0; const cz = sim.car.cur.z;
    for (const p of sim.pickups) { if (p.taken || p.z > cz + 25 || p.z < cz - 125 || h >= CAP) continue; const ty = p.spot.type, im = this.im.get(ty)!, i = this.n.get(ty)!; if (i >= im.instanceMatrix.count) continue; const y = p.y || sim.level.ground(p.x, p.z) + 1.15, big = ty === 'marker' || ty === 'scrap' ? 1 : 1.35, bob = Math.sin(t * 2.3 + p.spot.id) * 0.12; _q.setFromEuler(_e.set(0, t * (ty === 'marker' ? 3 : 1.5) + p.spot.id, 0)); _m.compose(_p.set(p.x, y + bob, p.z), _q, _s.setScalar(big)); im.setMatrixAt(i, _m); this.n.set(ty, i + 1); _c.set(PICKUP_INFO[ty].color); const bl = ty === 'box' && Math.sin(t * 7) < 0 ? 0.25 : 1; this.hp[h * 3] = p.x; this.hp[h * 3 + 1] = y; this.hp[h * 3 + 2] = p.z; this.hc[h * 4] = _c.r * bl; this.hc[h * 4 + 1] = _c.g * bl; this.hc[h * 4 + 2] = _c.b * bl; this.hc[h * 4 + 3] = big; _m.compose(_p.set(p.x, y - 1.02, p.z), _q.identity(), _s.setScalar(big * (1 + 0.08 * Math.sin(t * 4 + p.spot.id)))); this.ring.setMatrixAt(h, _m); this.ring.setColorAt(h, _c.multiplyScalar(bl)); h++; }
    for (const [k, im] of this.im) { im.count = this.n.get(k)!; im.visible = im.count > 0; if (im.count) im.instanceMatrix.needsUpdate = true; } this.ring.count = h; this.ring.instanceMatrix.needsUpdate = true; if (this.ring.instanceColor) this.ring.instanceColor.needsUpdate = true; this.halo.geometry.setDrawRange(0, h); this.halo.geometry.attributes.position!.needsUpdate = true; this.halo.geometry.attributes.pc!.needsUpdate = true;
  }
}
/** Rolling rocks and pipes, falling trees, live flares and dive lines. */
export class HazardViews {
  readonly group = new THREE.Group(); private rocks: THREE.InstancedMesh; private pipes: THREE.InstancedMesh; private trees: THREE.Mesh[] = []; private flares: THREE.Mesh[] = []; readonly light = new THREE.PointLight(0xff3a20, 0, 46, 1.3); private lines: THREE.Mesh[] = []; private solid = foliageMaterial({ wind: 0, side: THREE.DoubleSide }); private snag: THREE.BufferGeometry; private snagB: THREE.BufferGeometry;
  constructor(n = 12) {
    const G = propGeometry(), rk = G.boulder.near.clone().scale(1 / 1.95, 1 / 1.95, 1 / 1.95).translate(0, -0.42, 0); this.rocks = new THREE.InstancedMesh(rk, this.solid, 14); this.pipes = new THREE.InstancedMesh(G.pipe.near.clone().translate(0, -0.75, 0), this.solid, 14); for (const i of [this.rocks, this.pipes]) { i.frustumCulled = false; i.castShadow = true; i.count = 0; this.group.add(i); }
    const snag = (a: number, b: number) => { const l = [paint(tube([v3(0, -0.6, 0), v3(0.03, 0.35, 0), v3(-0.02, 0.7, 0.02), v3(0.02, 1, 0)].map((p) => p.setY(p.y < 0 ? -0.05 : p.y)), [1.15, 0.95, 0.8, 0.45], 9), a, b)]; for (let i = 0; i < 6; i++) { const q = i * 2.4, y = 0.35 + i * 0.1; l.push(paint(tube([v3(0, y, 0), v3(Math.cos(q) * 1.7, y + 0.06, Math.sin(q) * 1.7), v3(Math.cos(q) * 2.7, y + 0.16, Math.sin(q) * 2.7)], [0.28, 0.17, 0.05], 5), a, b)); } return merge(l); }; this.snag = snag(0x3e342a, 0x6e6250); this.snagB = snag(0x17120f, 0x4a2a16);
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(this.snag, this.solid); m.castShadow = true; m.receiveShadow = true; m.visible = false; m.rotation.order = 'YXZ'; this.trees.push(m); this.group.add(m); }
    const fg = merge([paint(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 7), 0xd8321e, undefined, 0), paint(new THREE.SphereGeometry(0.09, 7, 5), 0xffe0a0, undefined, 0).translate(0, 0.22, 0)]); const fm = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3, 2, 2) }); for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(fg, fm); m.visible = false; this.flares.push(m); this.group.add(m); } this.group.add(this.light);
    const lm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: U.uTime }, vertexShader: `varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`, fragmentShader: `uniform float uTime; varying vec2 v; void main(){ float d=step(0.42,fract(v.y*14.0-uTime*3.5)); float e=smoothstep(0.0,0.3,v.x)*smoothstep(1.0,0.7,v.x); gl_FragColor=vec4(1.6,0.42,0.28,d*e*0.75); }` }), rm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.45, 0.3), transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < 3; i++) { const g = new THREE.PlaneGeometry(0.42, 1).translate(0, 0.5, 0), m = new THREE.Mesh(g, lm), r = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.85, 24).rotateX(-Math.PI / 2), rm); m.add(r); m.visible = false; m.renderOrder = 6; this.lines.push(m); this.group.add(m, r); (m.userData as { ring: THREE.Mesh }).ring = r; }
  }
  update(sim: Sim, k: number, P: Particles, dt: number): void {
    let r = 0, p = 0; for (const q of sim.hazards.rollers) { if (!q.on) continue; const im = q.kind === 'pipe' ? this.pipes : this.rocks; _q.setFromEuler(_e.set(q.spin, q.yaw, 0, 'YXZ')); _m.compose(_p.set(lerp(q.px, q.x, k), lerp(q.py, q.y, k), lerp(q.pz, q.z, k)), _q, _s.setScalar(q.r * (q.kind === 'pipe' ? 1.35 : 1.05) * clamp(q.life * 2, 0, 1))); im.setMatrixAt(q.kind === 'pipe' ? p++ : r++, _m); if (Math.random() < dt * 14) P.dust(q.x, q.y - q.r, q.z, q.vx, q.vz, 1, 0.5); } this.rocks.count = r; this.pipes.count = p; this.rocks.instanceMatrix.needsUpdate = true; this.pipes.instanceMatrix.needsUpdate = true;
    const G = propGeometry(); sim.hazards.trees.forEach((t, i) => { const m = this.trees[i]!; m.visible = t.on; if (!t.on) return; if (t.prop === 'snag') { m.geometry = t.burning ? this.snagB : this.snag; m.scale.set(t.r, t.len, t.r); } else { m.geometry = G[t.prop as PropType].near; m.scale.setScalar(t.s); } m.position.set(t.x, t.y, t.z); m.rotation.set(t.angle, t.dir, 0); if (t.burning && !t.hold && Math.random() < dt * 40) { const e = Math.random() * t.len * 0.8; P.flame(t.x + Math.sin(t.dir) * Math.sin(t.angle) * e, t.y + Math.cos(t.angle) * e + 0.6, t.z + Math.cos(t.dir) * Math.sin(t.angle) * e); } });
    let li = 0; sim.flareObjs.forEach((f, i) => { const m = this.flares[i]!; m.visible = f.on; if (!f.on) return; m.position.set(f.x, f.y, f.z); m.rotation.set(f.t * 9 * Math.max(0, 1 - f.t), 0, 1.2); const I = clamp((7.5 - f.t) * 1.2, 0, 1); if (I > li) { li = I; this.light.position.set(f.x, f.y + 0.9, f.z); } if (Math.random() < dt * 60) P.spark(f.x, f.y + 0.2, f.z, 1, 0.6); if (Math.random() < dt * 16) P.smoke(f.x, f.y + 0.3, f.z, 0.22, 0.3, 1.8); }); const fd = Math.hypot(this.light.position.x - sim.car.cur.x, this.light.position.z - sim.car.cur.z); this.light.intensity = li * clamp((fd - 1) / 26, 0.03, 1) * (230 + Math.sin(U.uTime.value * 47) * 50);
    sim.pteras.forEach((q, i) => { const m = this.lines[i]!, ring = (m.userData as { ring: THREE.Mesh }).ring, on = q.active && (q.state === 'warn' || q.state === 'dive'); m.visible = ring.visible = on; if (!on) return; const dx = q.ax - q.bx, dy = q.ay - q.by, dz = q.az - q.bz, L = Math.hypot(dx, dy, dz); m.position.set(q.bx, q.by, q.bz); _q.setFromUnitVectors(_p.set(0, 1, 0), _s.set(dx / L, dy / L, dz / L)); m.quaternion.copy(_q); m.scale.set(1.4, L, 1); ring.position.set(q.bx, q.by - 1.05, q.bz); ring.scale.setScalar(1 + 0.12 * Math.sin(U.uTime.value * 9)); });
  }
}
/** Ranger beacons: a pair of masts with a turning lamp at every zone start. Amber until reached, then green. */
export class BeaconViews {
  readonly group = new THREE.Group(); private masts: THREE.InstancedMesh; private lamps: THREE.InstancedMesh; private beams: THREE.InstancedMesh;
  constructor() {
    const g = merge([paint(new THREE.CylinderGeometry(0.09, 0.15, 5.4, 7), 0x3c4a45).translate(0, 2.7, 0), paint(new THREE.BoxGeometry(0.95, 0.5, 0.12), 0xd99a16, undefined, 0).translate(0, 3.3, 0.1), paint(new THREE.BoxGeometry(0.75, 0.12, 0.14), 0x1c2624, undefined, 0).translate(0, 3.3, 0.12), paint(new THREE.CylinderGeometry(0.36, 0.3, 0.18, 8), 0x232b29).translate(0, 5.45, 0), paint(new THREE.ConeGeometry(0.38, 0.3, 8), 0x232b29).translate(0, 6.15, 0), paint(new THREE.CylinderGeometry(0.55, 0.7, 0.4, 7), 0x55605a).translate(0, 0.1, 0)]);
    this.masts = new THREE.InstancedMesh(g, foliageMaterial({ wind: 0 }), 4); this.lamps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.24, 0.24, 0.46, 10).translate(0, 5.77, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.2, 3.2) }), 4); const cone = new THREE.CylinderGeometry(0.16, 1.5, 9, 12, 1, true).rotateX(Math.PI / 2).translate(0, 5.77, 4.6);
    this.beams = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 8); this.beams.renderOrder = 5; for (const m of [this.masts, this.lamps, this.beams]) { m.frustumCulled = false; m.setColorAt(0, _c.set(0xffffff)); this.group.add(m); } this.masts.castShadow = true;
  }
  update(sim: Sim, t: number): void {
    const L = sim.level, u = -sim.car.cur.z; let n = 0, b = 0; const near = L.zones.filter((z) => z.index > 0 && Math.abs(z.u0 + 4 - u) < 150).slice(0, 2);
    for (const z of near) { const uu = z.u0 + 4, on = z.index <= sim.zone.index, l = L.lanesAt(uu)[0]; if (!l) continue; const cx = L.laneX(l, uu), w = (l.halfW + 1.1) / Math.cos(L.heading(uu)); _c.set(on ? 0x46ff8a : 0xff9a2a); for (const s of [-1, 1]) { const x = cx + s * w, y = L.height(x, -uu); _m.compose(_p.set(x, y, -uu), _q.identity(), _s.setScalar(1)); this.masts.setMatrixAt(n, _m); this.lamps.setMatrixAt(n, _m); this.lamps.setColorAt(n, _c); this.masts.setColorAt(n, _w); for (const o of [0, Math.PI]) { _m.compose(_p, _q.setFromEuler(_e.set(0, t * 1.6 * s + o, 0)), _s); this.beams.setMatrixAt(b, _m); this.beams.setColorAt(b++, _c); } n++; } }
    for (const [m, c] of [[this.masts, n], [this.lamps, n], [this.beams, b]] as const) { m.count = c; m.visible = c > 0; if (c) { m.instanceMatrix.needsUpdate = true; m.instanceColor!.needsUpdate = true; } }
  }
}
const _w = new THREE.Color(1, 1, 1);
