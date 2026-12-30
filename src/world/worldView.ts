import * as THREE from 'three';
import { CONFIG } from '../config';
import { damp, lerp } from '../core/math';
import { foliageDepth, foliageMaterial, terrainMaterial, waterMaterial } from '../fx/materials';
import { ckey, type Chunk, type Deck, type Level } from './level';
import { surf, merge, paint, propGeometry, tube } from './propGeometry';
import { PROP_DEFS, PROP_TYPES, type Prop, type PropType } from './props';

const S = CONFIG.world.chunk, N = CONFIG.world.chunkSegs;
const TI = new Map(PROP_TYPES.map((t, i) => [t, i]));
interface CV { chunk: Chunk; meshes: (THREE.Mesh | null)[]; lod: number; blocks: (Float32Array | null)[]; dirty: boolean; sphere: THREE.Sphere; born: number }
interface Batch { near: THREE.InstancedMesh; far: THREE.InstancedMesh | null; nN: number; nF: number; range: number; capN: number; capF: number }
export interface ViewQuality { view: number; density: number; shadow: number; lamps: number }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _f = new THREE.Frustum();

/** Draws the streamed level: terrain chunks with LOD, batched props, water, bridges, lamps, garage and ferry. */
export class WorldView {
  readonly group = new THREE.Group();
  private views = new Map<number, CV>();
  private batches: Batch[] = [];
  private tMat = terrainMaterial(); private wMat = waterMaterial(); private water: THREE.Mesh;
  private idx: THREE.BufferAttribute[] = [];
  private free: THREE.BufferGeometry[][] = [[], [], []];
  private deckMeshes = new Map<number, THREE.Group>(); private deckMat: THREE.Material; private depthMat = foliageDepth(); private statics = new THREE.Group();
  private pool: { light: THREE.PointLight; id: number; w: number }[] = [];
  private glow: THREE.Points | null = null; private glowA!: THREE.BufferAttribute; private glowIds: number[] = [];
  /** Lamps that have been knocked out by set pieces. */ readonly dead = new Set<number>();
  /** Detail distance. `govern` shortens it when a frame gets close to the triangle budget. */
  nearDist = 54;
  govern(tris: number, budget: number, dt: number): void { this.nearDist = Math.min(54, Math.max(26, this.nearDist + (tris > budget * 0.92 ? -60 : tris < budget * 0.8 ? 5 : 0) * dt)); }
  readonly swing: THREE.Object3D[] = []; readonly doors: THREE.Object3D[] = []; readonly garageRoof: THREE.Object3D[] = [];
  ferry: THREE.Group | null = null;
  level: Level; q: ViewQuality; private clock = 0;
  constructor(level: Level, q: ViewQuality) {
    this.level = level; this.q = q;
    const dbl = THREE.DoubleSide, solid = foliageMaterial({ wind: 0 }), leaf = foliageMaterial({ plant: true, wind: 0.9, bend: true, side: dbl }), wood = foliageMaterial({ plant: true, wind: 0.34, side: dbl }), bam = foliageMaterial({ plant: true, wind: 0.8, side: dbl }), glow = foliageMaterial({ wind: 0, glow: 1.6 });
    const matOf = (t: PropType) => (['fern', 'grass', 'cycad', 'reed', 'shoots'].includes(t) ? leaf : t === 'bamboo' ? bam : ['giantA', 'giantB', 'tree', 'sapling', 'dead', 'palm'].includes(t) ? wood : t === 'shroom' ? glow : t === 'pipe' ? foliageMaterial({ wind: 0, side: dbl }) : solid);
    const geo = propGeometry();
    for (const t of PROP_TYPES) {
      const g = geo[t], m = matOf(t), d = PROP_DEFS[t], small = d.small, capN = small ? 5200 : t === 'bamboo' ? 1300 : 700, capF = t === 'bamboo' ? 4200 : 2400;
      const mk = (gg: THREE.BufferGeometry, c: number, sh: boolean) => { const im = new THREE.InstancedMesh(gg, m, c); im.frustumCulled = false; im.castShadow = sh; im.receiveShadow = true; if (gg.attributes.lay) im.customDepthMaterial = this.depthMat; im.count = 0; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.name = t; this.group.add(im); return im; };
      this.batches.push({ near: mk(g.near, capN, !small || t === 'cycad'), far: g.far ? mk(g.far, capF, false) : null, nN: 0, nF: 0, range: d.near || 1e9, capN, capF });
    }
    for (const st of [1, 2, 4]) this.idx.push(this.gridIndex(st));
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), this.wMat); this.water.position.y = CONFIG.world.waterLevel; this.water.renderOrder = 2; this.group.add(this.water);
    this.deckMat = foliageMaterial({ wind: 0 });
    this.group.add(this.statics);
    this.setQuality(q); this.setLevel(level);
  }
  setQuality(q: ViewQuality): void {
    this.q = q;
    while (this.pool.length > q.lamps) { const l = this.pool.pop()!; this.group.remove(l.light); l.light.dispose(); }
    while (this.pool.length < q.lamps) { const l = new THREE.PointLight(0xffa04a, 0, 34, 1.5); this.group.add(l); this.pool.push({ light: l, id: -1, w: 0 }); }
  }
  setLevel(l: Level): void {
    this.dropAll(); this.level = l; this.dead.clear();
    for (const g of this.deckMeshes.values()) this.disposeGroup(g); this.deckMeshes.clear();
    this.disposeGroup(this.statics); this.group.add(this.statics); this.swing.length = 0; this.doors.length = 0; this.garageRoof.length = 0; this.ferry = null;
    if (this.glow) { this.group.remove(this.glow); this.glow.geometry.dispose(); (this.glow.material as THREE.Material).dispose(); }
    this.buildGlow(); if (l.zones[0]!.kind === 'garage') { this.buildGarage(); this.buildFerry(); }
  }
  private disposeGroup(g: THREE.Object3D): void { g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); g.removeFromParent(); g.clear(); }
  private gridIndex(step: number): THREE.BufferAttribute {
    const id: number[] = [], w = N + 1;
    for (let j = 0; j < N; j += step) for (let i = 0; i < N; i += step) { const a = j * w + i, b = a + step, c = a + step * w, d = c + step; id.push(a, c, b, b, c, d); }
    // Skirt hides cracks between LODs.
    const base = w * w; const edge = (f: (k: number) => number, o: number, flip: boolean) => { for (let k = 0; k < N; k += step) { const a = f(k), b = f(k + step), c = base + o + k, d = base + o + k + step; if (flip) id.push(a, b, c, b, d, c); else id.push(a, c, b, b, c, d); } };
    edge((k) => k, 0, true); edge((k) => N * w + k, w, false); edge((k) => k * w, w * 2, false); edge((k) => k * w + N, w * 3, true);
    return new THREE.BufferAttribute(new Uint16Array(id), 1);
  }
  private chunkGeo(c: Chunk, lod: number): THREE.BufferGeometry {
    const w = N + 1, total = w * w + w * 4, st = S / N;
    let g = this.free[lod]!.pop();
    if (!g) { g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(total * 3), 3)); g.setAttribute('mat', new THREE.BufferAttribute(new Float32Array(total * 4), 4)); g.setIndex(this.idx[lod]!); }
    const p = g.attributes.position!.array as Float32Array, n = g.attributes.normal!.array as Float32Array, m = g.attributes.mat!.array as Float32Array;
    let lo = 1e9, hi = -1e9;
    for (let j = 0, q = 0; j < w; j++) for (let i = 0; i < w; i++, q++) {
      const y = c.h[q]!; lo = Math.min(lo, y); hi = Math.max(hi, y); p[q * 3] = i * st; p[q * 3 + 1] = y; p[q * 3 + 2] = j * st;
      const l = i > 0 ? c.h[q - 1]! : 2 * y - c.h[q + 1]!, r = i < N ? c.h[q + 1]! : 2 * y - c.h[q - 1]!, u = j > 0 ? c.h[q - w]! : 2 * y - c.h[q + w]!, d = j < N ? c.h[q + w]! : 2 * y - c.h[q - w]!;
      const nx = (l - r) / (2 * st), nz = (u - d) / (2 * st), k = 1 / Math.hypot(nx, 1, nz); n[q * 3] = nx * k; n[q * 3 + 1] = k; n[q * 3 + 2] = nz * k;
      m[q * 4] = c.mat[q * 4]!; m[q * 4 + 1] = c.mat[q * 4 + 1]!; m[q * 4 + 2] = c.mat[q * 4 + 2]!; m[q * 4 + 3] = c.mat[q * 4 + 3]!;
    }
    const sk = (o: number, f: (k: number) => number) => { for (let k = 0; k < w; k++) { const a = f(k), b = w * w + o + k; for (let e = 0; e < 3; e++) { p[b * 3 + e] = p[a * 3 + e]!; n[b * 3 + e] = n[a * 3 + e]!; } p[b * 3 + 1]! -= 1.6; for (let e = 0; e < 4; e++) m[b * 4 + e] = m[a * 4 + e]!; } };
    sk(0, (k) => k); sk(w, (k) => N * w + k); sk(w * 2, (k) => k * w); sk(w * 3, (k) => k * w + N);
    for (const a of ['position', 'normal', 'mat']) g.attributes[a]!.needsUpdate = true;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(S / 2, (lo + hi) / 2, S / 2), Math.hypot(S * 0.71, (hi - lo) / 2 + 2));
    return g;
  }
  private matrixOf(p: Prop, o: Float32Array, at: number): void {
    if (p.hidden) { _m.makeScale(0, 0, 0); _m.setPosition(p.x, -500, p.z); }
    else { _q.setFromEuler(_e.set(p.tilt, p.rot, p.tilt * 0.6, 'YXZ')); _m.compose(_p.set(p.x, p.y, p.z), _q, _s.set(p.s, p.sy, p.s)); }
    _m.toArray(o, at * 16);
  }
  private blocksOf(c: Chunk): (Float32Array | null)[] {
    const cnt = new Int32Array(PROP_TYPES.length), keep = (p: Prop) => !PROP_DEFS[p.t].small || p.tint < this.q.density;
    for (const p of c.props) if (keep(p)) cnt[TI.get(p.t)!]!++;
    const b = Array.from(cnt, (n) => (n ? new Float32Array(n * 16) : null)); cnt.fill(0);
    for (const p of c.props) if (keep(p)) { const t = TI.get(p.t)!; this.matrixOf(p, b[t]!, cnt[t]!++); }
    return b;
  }
  /** A prop changed (toppled, smashed): rebuild its chunk's instance data. */
  refresh(p: Prop): void { const v = this.views.get(ckey(Math.floor(p.x / S), Math.floor(p.z / S))); if (v) v.dirty = true; }
  drop = (c: Chunk): void => {
    const k = ckey(c.cx, c.cz), v = this.views.get(k); if (!v) return;
    v.meshes.forEach((m, l) => { if (m) { this.group.remove(m); this.free[l]!.push(m.geometry); } }); this.views.delete(k);
  };
  dropAll(): void { for (const v of [...this.views.values()]) this.drop(v.chunk); }
  /** Streams chunks around the player; `budget` limits work per frame. */
  stream(x: number, z: number, budget: number): boolean {
    const L = this.level, R = this.q.view; let left = budget, done = true;
    const cx0 = Math.floor(x / S), cz0 = Math.floor(z / S), n = Math.ceil(R / S);
    for (let ring = 0; ring <= n; ring++) for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
      const cx = cx0 + i, cz = cz0 + j, mx = (cx + 0.5) * S, mz = (cz + 0.5) * S; if (Math.hypot(mx - x, mz - z) > R + S * 0.5) continue;
      if (Math.abs(mx - L.centerX(-mz)) > 130) continue;
      const k = ckey(cx, cz); if (this.views.has(k)) continue;
      if (left-- <= 0) { done = false; continue; }
      const c = L.chunk(cx, cz);
      this.views.set(k, { chunk: c, meshes: [null, null, null], lod: -1, blocks: this.blocksOf(c), dirty: false, sphere: new THREE.Sphere(new THREE.Vector3(mx, c.h[544]! + 10, mz), 46), born: this.clock });
    }
    L.unloadFar(x, z, R + S * 1.6, this.drop);
    return done;
  }
  update(cam: THREE.Camera, px: number, pz: number, dt: number): void {
    this.clock += dt;
    _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _f.setFromProjectionMatrix(_m);
    for (const b of this.batches) { b.nN = 0; b.nF = 0; }
    const cx = cam.position.x, cz = cam.position.z; let builds = 5;
    for (const v of this.views.values()) {
      const mx = (v.chunk.cx + 0.5) * S, mz = (v.chunk.cz + 0.5) * S, d = Math.hypot(mx - cx, mz - cz), dp = Math.hypot(mx - px, mz - pz), lod = d < 72 ? 0 : d < 125 ? 1 : 2;
      if (v.lod !== lod && (builds > 0 || v.lod < 0)) {
        if (!v.meshes[lod]) { builds--; const me = new THREE.Mesh(this.chunkGeo(v.chunk, lod), this.tMat); me.position.set(v.chunk.cx * S, 0, v.chunk.cz * S); me.receiveShadow = true; me.renderOrder = 1; me.updateMatrix(); me.matrixAutoUpdate = false; v.meshes[lod] = me; this.group.add(me); }
        v.lod = lod; v.meshes.forEach((m, i) => { if (m) m.visible = i === lod; });
      }
      if (v.dirty) { v.dirty = false; v.blocks = this.blocksOf(v.chunk); }
      const vis = _f.intersectsSphere(v.sphere); if (!vis && dp > 58) continue;
      const near = d < this.nearDist;
      for (let t = 0; t < v.blocks.length; t++) {
        const b = v.blocks[t]; if (!b) continue; const B = this.batches[t]!; if (d - S * 0.55 > (B.range > 1e8 ? B.range : B.range * (0.4 + 0.6 * this.nearDist / 54))) continue;
        const n = b.length / 16;
        if (near || !B.far) { if (B.nN + n > B.capN) continue; (B.near.instanceMatrix.array as Float32Array).set(b, B.nN * 16); B.nN += n; }
        else { if (B.nF + n > B.capF) continue; (B.far.instanceMatrix.array as Float32Array).set(b, B.nF * 16); B.nF += n; }
      }
    }
    for (const B of this.batches) for (const [im, n] of [[B.near, B.nN], [B.far, B.nF]] as const) {
      if (!im) continue; im.count = n; im.visible = n > 0;
      if (n) { im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, n * 16); im.instanceMatrix.needsUpdate = true; }
    }
    this.water.position.x = Math.round(px / 10) * 10; this.water.position.z = Math.round(pz / 10) * 10;
    this.updateDecks(px, pz); this.updateLamps(px, pz, dt);
  }

  // ---------- bridges, boardwalks, ramp ----------
  private updateDecks(px: number, pz: number): void {
    const R = this.q.view;
    for (const d of this.level.decks) {
      const near = Math.abs(d.az - pz) < R && Math.abs(d.ax - px) < R, have = this.deckMeshes.get(d.id);
      if (near && !have) { const g = this.buildDeck(d); this.deckMeshes.set(d.id, g); this.group.add(g); } else if (!near && have) { this.disposeGroup(have); this.deckMeshes.delete(d.id); }
      if (have && d.collapse) this.animateDeck(d, have);
      if (have && d.style === 'ramp') { have.rotation.x = Math.atan2(d.yb - d.ya, d.len); have.position.y = d.ya; }
    }
  }
  private animateDeck(d: Deck, g: THREE.Group): void {
    const n = g.children.length;
    for (let i = 0; i < n; i++) { const c = g.children[i]!, r = (Math.sin(i * 12.9) * 43758.5) % 1; if (d.t < 0) { c.position.y = 0; c.rotation.set(0, 0, 0); continue; }
      const warn = Math.min(1, d.t / 1.2), fall = Math.max(0, d.t - 1.2 - Math.abs(r) * 0.5); c.position.y = Math.sin(d.t * 40 + i) * 0.03 * warn - 11 * fall * fall; c.rotation.x = r * fall * 2.4; c.rotation.z = r * fall * 1.7; c.visible = c.position.y > -9; }
  }
  private buildDeck(d: Deck): THREE.Group {
    const g = new THREE.Group(), l: THREE.BufferGeometry[] = [], W = d.hw * 2; g.position.set(d.ax, 0, d.az); g.rotation.y = Math.atan2(-d.dx, -d.dz);
    const push = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => { geo.translate(x, y, z); l.push(geo); };
    const flat = Math.abs(d.yb - d.ya) < 0.01 || d.style === 'ramp', yAt = (s: number) => (d.style === 'ramp' ? 0 : lerp(d.ya, d.yb, s / d.len)); void flat;
    if (d.style === 'ferry') return g;
    if (d.kind === 'wood') {
      const n = Math.round(d.len / 0.52);
      for (let i = 0; i < n; i++) { const s = (i + 0.5) * d.len / n, j = Math.sin(i * 7.3 + d.id) * 0.5; push(surf(paint(new THREE.BoxGeometry(W + j * 0.4, 0.12, d.len / n - 0.06), j > 0.2 ? 0x8a7558 : 0x74634c, undefined, 0.2), 'planks'), j * 0.12, yAt(s) - 0.06, -s); if (d.collapse && i % 3 === 2) { const gg = merge(l.splice(0)); const m = new THREE.Mesh(gg, this.deckMat); m.castShadow = m.receiveShadow = true; g.add(m); } }
    } else {
      push(surf(paint(new THREE.BoxGeometry(W, 0.3, d.len), 0x565e5b, 0x6a736f, 0.06), d.style === 'ramp' ? 'plate' : 'concrete'), 0, yAt(d.len / 2) - 0.15, -d.len / 2);
      if (d.style === 'ramp') for (let s = 2; s < d.len; s += 3) push(paint(new THREE.BoxGeometry(W * 0.94, 0.05, 0.45), 0xe0a030), 0, 0.02, -s);
    }
    for (const x of [-1, 1]) {
      if (d.style !== 'ramp') for (let s = 0.6; s < d.len; s += 4.6) push(paint(new THREE.CylinderGeometry(0.13, 0.15, 6, 6), 0x3a2f22, 0x5a4934), x * (d.hw - 0.05), yAt(s) - 2.6, -s);
      push(paint(new THREE.BoxGeometry(0.16, 0.2, d.len), d.collapse ? 0xc4542c : 0xd8c48a), x * (d.hw - 0.08), yAt(d.len / 2) + 0.08, -d.len / 2);
    }
    const m = new THREE.Mesh(merge(l), this.deckMat); m.castShadow = m.receiveShadow = true; g.add(m);
    return g;
  }

  // ---------- lamps ----------
  private buildGlow(): void {
    const Ls = this.level.lamps, pos = new Float32Array(Ls.length * 3), col = new Float32Array(Ls.length * 4), c = new THREE.Color();
    Ls.forEach((l, i) => { pos[i * 3] = l.x; pos[i * 3 + 1] = l.indoor ? l.y : (this.lampY(l)); pos[i * 3 + 2] = l.z; c.set(l.color); col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b; col[i * 4 + 3] = 1; });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); this.glowA = new THREE.BufferAttribute(col, 4); g.setAttribute('lc', this.glowA);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uH: { value: 900 } },
      vertexShader: `attribute vec4 lc; varying vec4 vC; varying float vD; uniform float uH; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vD = -mv.z; vC = lc; gl_Position = projectionMatrix * mv; gl_PointSize = clamp( uH * 2.1 / max(vD,1.0), 2.0, 240.0 ); }`,
      fragmentShader: `varying vec4 vC; varying float vD; void main(){ float d = length(gl_PointCoord-0.5)*2.0; float a = exp(-d*d*11.0)*0.62 + exp(-d*d*190.0)*6.0; a *= smoothstep(1.0,0.75,d) * vC.a * exp(-vD*0.0085) * smoothstep(1.0,4.0,vD); gl_FragColor = vec4( vC.rgb * a, 1.0 ); }` });
    this.glow = new THREE.Points(g, m); this.glow.frustumCulled = false; this.glow.renderOrder = 5; this.group.add(this.glow);
  }
  private lampY(l: { x: number; y: number; z: number }): number { if (l.y > 5.3 && l.y < 5.5) return l.y; const u = -l.z, L = this.level; return L.elevation(u) + l.y; }
  killLamp(id: number): void { this.dead.add(id); this.glowA.setW(id, 0); this.glowA.needsUpdate = true; }
  flicker(id: number, k: number): void { if (!this.dead.has(id)) { this.glowA.setW(id, k); this.glowA.needsUpdate = true; } }
  reviveLamps(): void { this.dead.clear(); for (let i = 0; i < this.glowA.count; i++) this.glowA.setW(i, 1); this.glowA.needsUpdate = true; }
  private updateLamps(px: number, pz: number, dt: number): void {
    const Ls = this.level.lamps, G = this.glow!.geometry.attributes.position!;
    // Settle glow heights onto real terrain once the chunk exists, and assign lights to the nearest lamps.
    for (const p of this.pool) { const l = Ls[p.id]; if (l && (this.dead.has(p.id) || Math.hypot(l.x - px, l.z - pz) > 46)) { p.w = damp(p.w, 0, 9, dt); if (p.w < 0.03) p.id = -1; } else if (l) p.w = damp(p.w, 1, 5, dt); }
    this.glowIds.length = 0;
    for (let i = 0; i < Ls.length; i++) {
      const l = Ls[i]!; if (Math.abs(l.z - pz) > 90) continue;
      if (Math.abs(l.z - pz) < 60 && !l.indoor && !(l.y > 5.3 && l.y < 5.5)) { const y = this.level.height(l.x, l.z) + l.y; if (Math.abs(G.getY(i) - y) > 0.02) { G.setY(i, y); G.needsUpdate = true; } }
      if (this.dead.has(i) || Math.hypot(l.x - px, l.z - pz) > 42) continue; if (!this.pool.some((p) => p.id === i)) this.glowIds.push(i);
    }
    for (const p of this.pool) if (p.id < 0 && this.glowIds.length) {
      let b = 0, bd = 1e9; for (let i = 0; i < this.glowIds.length; i++) { const l = Ls[this.glowIds[i]!]!, d = Math.hypot(l.x - px, l.z - (pz - 9)); if (d < bd) { bd = d; b = i; } }
      p.id = this.glowIds.splice(b, 1)[0]!; const l = Ls[p.id]!; p.light.color.set(l.color).lerp(_white, 0.3); p.light.position.set(l.x, G.getY(p.id), l.z); p.w = 0;
    }
    for (const p of this.pool) { const l = Ls[p.id]; p.light.intensity = l ? l.power * p.w * this.glowA.getW(p.id) : 0; }
  }

  // ---------- set dressing ----------
  private buildGarage(): void {
    const Z = this.level.zones[0]!, L = Z.u1 - Z.u0, W = 19, H = 9, y = 4, l: THREE.BufferGeometry[] = [], roof: THREE.BufferGeometry[] = [];
    const add = (w: number, h: number, d: number, x: number, yy: number, z: number, a: number, b = a, t = l) => t.push(surf(paint(new THREE.BoxGeometry(w, h, d), a, b, 0.05), h > 5 || t === roof && w > 9 && d > 3 ? 'steel' : 'plate').translate(x, yy, z));
    for (const s of [-1, 1]) {
      add(0.4, H + 1, L + 12, s * W, y + H / 2 - 0.5, -L / 2 + 6, 0x24312f, 0x32423e); add(0.44, 0.7, L + 12, s * (W - 0.05), y + 1.6, -L / 2 + 6, 0xb07f20);
      for (let u = 8; u < L; u += 15) { add(0.6, H, 0.5, s * (W - 0.3), y + H / 2, -u, 0x3b4b47); add(0.2, 1.7, 5, s * (W - 0.18), y + 6, -u - 7, 0x40565a, 0x6f8c8c); }
    }
    for (let u = 6; u < L - 2; u += 15) { add(W * 2, 0.35, 0.35, 0, y + H - 0.3, -u, 0x33413e, 0x3d4d49, roof); add(W * 2, 0.2, 0.2, 0, y + H - 1.5, -u, 0x33413e, 0x33413e, roof); for (let x = -W + 2; x < W; x += 3.2) { const t = paint(new THREE.BoxGeometry(0.12, 1.7, 0.12), 0x33413e); t.rotateZ(x % 6.4 < 3 ? 0.9 : -0.9).translate(x, y + H - 0.9, -u); roof.push(t); } }
    // Corrugated roof with skylight gaps.
    for (let u = -4; u < L; u += 10) { add(W * 2 + 2, 0.16, 6.8, 0, y + H, -u - 3, 0x1c2624, 0x222e2b, roof); add(W * 0.9, 0.16, 3.2, -W * 0.6, y + H, -u - 8, 0x1c2624, 0x1c2624, roof); add(W * 0.9, 0.16, 3.2, W * 0.6, y + H, -u - 8, 0x1c2624, 0x1c2624, roof); }
    for (const [z, open] of [[0 - L, true]] as const) { add(W - 9.4, H + 1, 0.5, -(W + 9.4) / 2, y + H / 2, z, 0x2b3a37); add(W - 9.4, H + 1, 0.5, (W + 9.4) / 2, y + H / 2, z, 0x2b3a37); add(19, 1.6, 0.6, 0, y + H - 0.6, z, 0xb07f20); void open; }
    for (const s of [-1, 1]) add(W - 5.5, H + 1, 0.5, s * (W + 5.5) / 2, y + H / 2, 9.5, 0x24312f, 0x32423e);
    add(11.4, 2.2, 0.5, 0, y + H - 1, 9.5, 0x2b3a37);
    for (let u = 20; u < L; u += 40) add(9, 0.03, 0.9, 0, y + 0.03, -u, 0xb88a2a); // floor bars
    const mk = (a: THREE.BufferGeometry[]) => { const m = new THREE.Mesh(merge(a), this.deckMat); m.castShadow = m.receiveShadow = true; this.statics.add(m); return m; };
    mk(l); this.garageRoof.push(mk(roof));
    for (const s of [-1, 1]) {
      const p: THREE.BufferGeometry[] = [surf(paint(new THREE.BoxGeometry(5.6, 7, 0.24), 0x6b5a46, 0x8a6c50), 'planks')]; for (let k = -2; k <= 2; k++) p.push(paint(new THREE.BoxGeometry(5.4, 0.18, 0.4), 0x2c2a26).translate(0, k * 1.5, 0)); p.push(paint(new THREE.BoxGeometry(0.4, 6.8, 0.34), 0xb88a2a).translate(-s * 2.5, 0, 0));
      const d = new THREE.Group(), m = new THREE.Mesh(merge(p), this.deckMat); m.castShadow = m.receiveShadow = true; m.position.x = -s * 2.8; d.add(m); d.position.set(s * 5.6, y + 3.4, 9.4); this.statics.add(d); this.doors.push(d);
    }
    // Hanging tools, hooks and chains that sway with each footstep.
    for (let u = 13, i = 0; u < L; u += 15, i++) for (const s of [-1, 1]) {
      const o = new THREE.Group(), len = 2.2 + (i * 7 % 5) * 0.35, a: THREE.BufferGeometry[] = [paint(tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -len, 0)], [0.025, 0.025], 4), 0x7a8480)];
      if (i % 3 === 0) a.push(paint(new THREE.TorusGeometry(0.28, 0.06, 5, 9, 4.6), 0xc58d22).translate(0, -len - 0.25, 0)); else if (i % 3 === 1) a.push(paint(new THREE.BoxGeometry(0.14, 1, 0.08), 0x99a29b).translate(0, -len - 0.4, 0), paint(new THREE.CylinderGeometry(0.2, 0.2, 0.09, 8), 0x99a29b).rotateX(1.57).translate(0, -len - 0.95, 0)); else a.push(paint(new THREE.CylinderGeometry(0.4, 0.4, 0.2, 12), 0x23292a).rotateX(1.57).translate(0, -len - 0.4, 0));
      const m = new THREE.Mesh(merge(a.map((g) => (g.index ? g.toNonIndexed() : g))), this.deckMat); m.castShadow = true; o.add(m); o.position.set(s * (6.5 + (i % 3) * 1.6), y + H - 1.6, -u); this.statics.add(o); this.swing.push(o);
    }
  }
  private buildFerry(): void {
    const F = this.level.ferry, g = new THREE.Group(), l: THREE.BufferGeometry[] = []; g.position.set(F.x, 0, F.z);
    const add = (w: number, h: number, d: number, x: number, y: number, z: number, a: number, b = a) => l.push((a === 0xffd28a ? (g: THREE.BufferGeometry) => g : (g: THREE.BufferGeometry) => surf(g, 'plate'))(paint(new THREE.BoxGeometry(w, h, d), a, b, 0.05)).translate(x, y, z));
    // Local -Z is away from the dock. Deck spans z = +33 .. -36.
    add(19, 3.1, 69, 0, 1.6, -1.5, 0x7a2f22, 0x34474a); add(18.2, 0.1, 68, 0, 3.25, -1.5, 0x55625c, 0x66736c);
    for (const s of [-1, 1]) { add(0.5, 1.5, 66, s * 9.2, 4, -1.5, 0xd9d2bb, 0xe8e2cd); add(0.56, 0.25, 66, s * 9.2, 4.5, -1.5, 0xc4542c); for (let z = -30; z < 30; z += 8) add(0.4, 6, 0.4, s * 9, 6, z, 0xd9d2bb); }
    add(17, 3.6, 13, 0, 9.6, -24, 0xe3dcc6, 0xf0ead8); add(12, 2.8, 8, 0, 12.8, -25, 0xe3dcc6, 0xf0ead8); add(12.3, 1, 8.3, 0, 13, -25, 0x16282c); add(2, 4, 2.4, 0, 16, -28, 0xc4542c, 0x7a2f22); add(17.4, 0.3, 13.4, 0, 7.75, -24, 0x4b5a56);
    for (let x = -6; x <= 6; x += 3) add(1.5, 1.1, 0.1, x, 9.8, -17.45, 0xffd28a);
    for (let z = 28; z > -10; z -= 9) add(0.3, 0.04, 4, 0, 3.32, z, 0xe0c060);
    const m = new THREE.Mesh(merge(l), this.deckMat); m.castShadow = m.receiveShadow = true; g.add(m); this.statics.add(g); this.ferry = g;
    const pts: number[] = []; for (const s of [-1, 1]) for (let z = -30; z < 32; z += 8) pts.push(s * 9, 9, z); for (let x = -7; x <= 7; x += 3.5) pts.push(x, 11.6, -17.2); pts.push(0, 19, -28);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); pg.setAttribute('lc', new THREE.Float32BufferAttribute(new Array(pts.length / 3).fill(0).flatMap(() => [1, 0.62, 0.28, 1]), 4));
    const gl = new THREE.Points(pg, this.glow!.material); gl.frustumCulled = false; gl.renderOrder = 5; g.add(gl);
  }
  get stats(): { chunks: number } { return { chunks: this.views.size }; }
  dispose(): void { this.dropAll(); for (const l of this.free) for (const g of l) g.dispose(); }
}
const _white = new THREE.Color(1, 0.93, 0.8);
