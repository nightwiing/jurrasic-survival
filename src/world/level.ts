import { CONFIG, type SurfaceId } from '../config';
import { Rng, fbm, hash2, noise2 } from '../core/rng';
import { clamp, lerp, sstep } from '../core/math';
import { SpatialHash, type Collider } from './hash';
import { PROP_DEFS, type Prop, type PropType } from './props';

/**
 * The level is a graph along u = -z. The route centre is x = f(u), which keeps (x, z) -> route lookups O(1).
 * Everything here is free of rendering so tests can drive the full route headlessly.
 */
export type ZoneKind = 'garage' | 'forest' | 'valley' | 'bamboo' | 'ridge' | 'dock';
export type GameMode = 'story' | 'endless' | 'daily';
export interface Zone { index: number; kind: ZoneKind; name: string; s0: number; s1: number; u0: number; u1: number; danger: number }
export interface Lane {
  id: number; zone: number; u0: number; u1: number; side: number; amp: number; halfW: number; risky: boolean;
  x: Float32Array; lift: Float32Array; line: Float32Array;
}
export interface Deck {
  id: number; ax: number; az: number; bx: number; bz: number; hw: number; ya: number; yb: number; kind: SurfaceId; style: 'plank' | 'bridge' | 'ramp' | 'ferry';
  collapse: boolean; t: number; fallen: boolean; len: number; dx: number; dz: number;
}
export type PickupType = 'marker' | 'scrap' | 'glass' | 'wheel' | 'med' | 'power' | 'flare' | 'drone' | 'shield' | 'mask' | 'box';
export interface PickupSpot { id: number; type: PickupType; x: number; y: number; z: number; zone: number; box: number }
export interface Spark { x: number; y: number; z: number; r: number; period: number; phase: number }
export interface MudPatch { x: number; u: number; r: number }
export type TriggerType = 'rexIntro' | 'treeFall' | 'herd' | 'raptors' | 'ptera' | 'landslide' | 'trike' | 'strike' | 'flock' | 'pipes' | 'rexSmash' | 'finale' | 'fog';
export interface Trigger { id: number; type: TriggerType; u: number; x: number; z: number; zone: number; side: number }
export interface Lamp { x: number; y: number; z: number; color: number; power: number; id: number; indoor: boolean }
export interface Chunk { cx: number; cz: number; h: Float32Array; mat: Float32Array; props: Prop[]; cols: Collider[]; stamp: number }

const NAMES: Record<ZoneKind, string> = { garage: 'Service Garage', forest: 'Lantern Forest', valley: 'Drowned Valley', bamboo: 'Bamboo Maze', ridge: 'Stormback Ridge', dock: 'The Dock' };
const DU = 2, PRE = 120, POST = 320;
/** Elevation control points per zone kind, as [fraction, height]. Ends join near y = 3.5 so zones chain in any order. */
const ELEV: Record<ZoneKind, [number, number][]> = {
  garage: [[0, 4], [1, 4]],
  forest: [[0, 4], [0.2, 7], [0.38, 3], [0.6, 9], [0.8, 5], [1, 3.4]],
  valley: [[0, 3.4], [0.1, 1.3], [0.9, 1.2], [1, 3.4]],
  bamboo: [[0, 3.4], [0.3, 6], [0.6, 3], [0.8, 7], [1, 3.4]],
  ridge: [[0, 3.4], [0.3, 22], [0.62, 56], [0.7, 57], [0.86, 26], [1, 3.4]],
  dock: [[0, 3.4], [0.12, 1.3], [1, 1.3]],
};
interface KindParams { amp: number; bankL: number; bankR: number; rough: number; hw: number; bend: number; period: number }
const KP: Record<ZoneKind, KindParams> = {
  garage: { amp: 0, bankL: 0, bankR: 0, rough: 0, hw: 10.5, bend: 0, period: 300 },
  forest: { amp: 1.5, bankL: 2.2, bankR: 2.2, rough: 2.4, hw: 7, bend: 0.5, period: 330 },
  valley: { amp: 0.25, bankL: -1.7, bankR: -1.7, rough: 0.7, hw: 7.5, bend: 0.38, period: 420 },
  bamboo: { amp: 0.9, bankL: 1.2, bankR: 1.2, rough: 1.3, hw: 4.8, bend: 0.62, period: 210 },
  ridge: { amp: 1.7, bankL: -13, bankR: 15, rough: 4.5, hw: 8, bend: 0.98, period: 330 },
  dock: { amp: 0, bankL: -4.2, bankR: -4.2, rough: 0.3, hw: 8.5, bend: 0.16, period: 500 },
};
const mkArr = (n: number) => new Float32Array(n);
export const ckey = (cx: number, cz: number) => (cx + 4096) * 65536 + (cz + 32768);

export class Level {
  readonly zones: Zone[] = [];
  readonly lanes: Lane[] = [];
  readonly decks: Deck[] = [];
  readonly pickups: PickupSpot[] = [];
  readonly sparks: Spark[] = [];
  readonly triggers: Trigger[] = [];
  readonly lamps: Lamp[] = [];
  readonly muds: MudPatch[] = [];
  readonly hash = new SpatialHash();
  readonly chunks = new Map<number, Chunk>();
  readonly totalU: number; readonly totalS: number;
  readonly finishU: number;
  /** Ferry deck landing centre; only meaningful when the level has a dock. */
  ferry = { x: 0, z: 0, y: 3.2 };
  private f: Float32Array; private th: Float32Array; private sA: Float32Array; private el: Float32Array;
  private amp: Float32Array; private bL: Float32Array; private bR: Float32Array; private rough: Float32Array; private zi: Uint8Array;
  private n: number;
  private laneBuckets: Lane[][] = [];
  private deckBuckets: Deck[][] = [];
  private mudBuckets: MudPatch[][] = [];
  private placed = new Map<number, Prop[]>();
  private stamp = 0;
  readonly seed: number; readonly mode: GameMode; readonly pickupRate: number;

  constructor(seed: number, mode: GameMode = 'story', pickupRate = 1) {
    this.seed = seed >>> 0; this.mode = mode; this.pickupRate = pickupRate;
    const rng = new Rng(seed ^ 0x51f3);
    const plan: { kind: ZoneKind; len: number; danger: number }[] = [];
    const R = CONFIG.route;
    if (mode === 'endless') {
      const kinds: ZoneKind[] = ['forest', 'valley', 'bamboo', 'ridge'];
      let last: ZoneKind = 'garage';
      for (let i = 0; i < 30; i++) {
        let k = i === 0 ? 'forest' as ZoneKind : rng.pick(kinds); while (k === last) k = rng.pick(kinds);
        last = k; plan.push({ kind: k, len: k === 'ridge' ? 1100 : Math.round(rng.range(700, 950)), danger: 0.8 + i * 0.11 });
      }
    } else {
      plan.push({ kind: 'garage', len: R.garage, danger: 0.6 }, { kind: 'forest', len: R.forest, danger: 0.85 }, { kind: 'valley', len: R.valley, danger: 0.95 },
        { kind: 'bamboo', len: R.bamboo, danger: 1 }, { kind: 'ridge', len: R.ridge, danger: 1.1 }, { kind: 'dock', len: R.dock, danger: 1.15 });
    }
    // --- centre line: integrate heading by arc length, then resample on u.
    const total = plan.reduce((a, p) => a + p.len, 0);
    const uTab: number[] = [0], xTab: number[] = [0], tTab: number[] = [0];
    let s = 0, u = 0, x = 0, zoneStart = 0, zi = 0, u0 = 0;
    const phase = plan.map(() => rng.range(-0.5, 0.5));
    const flip = plan.map(() => rng.sign());
    while (s < total) {
      const p = plan[zi]!, kp = KP[p.kind], loc = s - zoneStart;
      const fade = Math.min(1, loc / 70, (p.len - loc) / 70);
      const w = (loc / kp.period) * Math.PI * 2;
      let th = kp.bend * fade * flip[zi]! * (Math.sin(w) * 0.86 + 0.32 * Math.sin(w * 0.47 + phase[zi]! * 4));
      // The dock runs straight at the end so the final jump is lined up.
      if (p.kind === 'dock') th *= 1 - sstep(p.len - 430, p.len - 330, loc);
      th = clamp(th, -1.02, 1.02);
      const ds = 1; s += ds; u += Math.cos(th) * ds; x += Math.sin(th) * ds;
      uTab.push(u); xTab.push(x); tTab.push(th);
      if (s - zoneStart >= p.len) {
        this.zones.push({ index: zi, kind: p.kind, name: NAMES[p.kind], s0: zoneStart, s1: s, u0, u1: u, danger: p.danger });
        zoneStart = s; u0 = u; zi++; if (zi >= plan.length) break;
      }
    }
    this.totalU = u; this.totalS = s; this.finishU = u;
    const n = this.n = Math.ceil((u + PRE + POST) / DU) + 2;
    this.f = mkArr(n); this.th = mkArr(n); this.sA = mkArr(n); this.el = mkArr(n); this.amp = mkArr(n); this.bL = mkArr(n); this.bR = mkArr(n); this.rough = mkArr(n); this.zi = new Uint8Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const uu = i * DU - PRE;
      while (j < uTab.length - 2 && uTab[j + 1]! < uu) j++;
      const t = clamp((uu - uTab[j]!) / Math.max(1e-4, uTab[j + 1]! - uTab[j]!), 0, 1);
      this.f[i] = lerp(xTab[j]!, xTab[j + 1]!, t);
      this.th[i] = uu < 0 || uu > u ? 0 : lerp(tTab[j]!, tTab[j + 1]!, t);
      this.sA[i] = uu < 0 ? uu : uu > u ? this.totalS + uu - u : j + t;
      let z = 0; while (z < this.zones.length - 1 && this.zones[z]!.u1 <= uu) z++;
      this.zi[i] = z;
      const Z = this.zones[z]!, frac = clamp((this.sA[i]! - Z.s0) / (Z.s1 - Z.s0), 0, 1), E = ELEV[Z.kind];
      let e = 0; while (e < E.length - 2 && E[e + 1]![0] < frac) e++;
      const a = E[e]!, b = E[e + 1]!;
      this.el[i] = lerp(a[1], b[1], sstep(a[0], b[0], frac));
    }
    // Blend per-zone noise and bank parameters across borders.
    const BL = 22;
    for (let i = 0; i < n; i++) {
      let a = 0, l = 0, r = 0, q = 0, c = 0;
      for (let k = -BL; k <= BL; k += 2) { const p = KP[this.zones[this.zi[clamp(i + k, 0, n - 1)]!]!.kind]; a += p.amp; l += p.bankL; r += p.bankR; q += p.rough; c++; }
      this.amp[i] = a / c; this.bL[i] = l / c; this.bR[i] = r / c; this.rough[i] = q / c;
    }
    this.buildLanes(rng);
    for (const z of this.zones) this.buildZone(z, new Rng(hash2(z.index, 77, this.seed)));
    this.triggers.sort((p, q) => p.u - q.u);
  }

  // ---------- route lookups ----------
  private idx(u: number): number { return clamp((u + PRE) / DU, 0, this.n - 1.001); }
  private samp(a: Float32Array, u: number): number { const i = this.idx(u), k = i | 0; return a[k]! + (a[k + 1]! - a[k]!) * (i - k); }
  centerX(u: number): number { return this.samp(this.f, u); }
  /** Heading angle of the route: positive means drifting toward +x. */
  heading(u: number): number { return this.samp(this.th, u); }
  /** Yaw (three.js convention) of travel along the route. */
  routeYaw(u: number): number { return -this.heading(u); }
  progress(u: number): number { return this.samp(this.sA, u); }
  elevation(u: number): number { return this.samp(this.el, u); }
  uAtS(s: number): number { let a = 0, b = this.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.sA[m]! < s) a = m; else b = m; } return a * DU - PRE + (s - this.sA[a]!) / Math.max(1e-4, this.sA[b]! - this.sA[a]!) * DU; }
  zoneAt(u: number): Zone { return this.zones[this.zi[Math.round(this.idx(u))]!]!; }
  private bucket<T>(b: T[][], u: number): T[] { return b[clamp(Math.floor((u + PRE) / 20), 0, b.length - 1)] ?? []; }
  lanesAt(u: number): Lane[] { return this.bucket(this.laneBuckets, u); }
  laneX(l: Lane, u: number): number { const i = clamp((u - l.u0) / DU, 0, l.x.length - 1.001), k = i | 0; return l.x[k]! + (l.x[k + 1]! - l.x[k]!) * (i - k); }
  laneLine(l: Lane, u: number): number { const i = clamp((u - l.u0) / DU, 0, l.x.length - 1.001), k = i | 0; return l.line[k]! + (l.line[k + 1]! - l.line[k]!) * (i - k); }
  /** World yaw of a lane, including the bulge of a fork. */
  laneYaw(l: Lane, u: number): number { return Math.atan2(-(this.laneX(l, u + 3) - this.laneX(l, u - 3)), 6); }
  /** Distance outside the nearest lane edge; negative inside. */
  laneDist(x: number, u: number): number {
    const c = Math.cos(this.heading(u)), ls = this.lanesAt(u); let best = 1e9;
    for (let i = 0; i < ls.length; i++) { const l = ls[i]!; if (u < l.u0 || u > l.u1) continue; const d = Math.abs(x - this.laneX(l, u)) * c - l.halfW; if (d < best) best = d; }
    return best;
  }
  nearestLane(x: number, u: number): Lane {
    const ls = this.lanesAt(u); let best = this.lanes[0]!, bd = 1e9;
    for (const l of ls) { if (u < l.u0 || u > l.u1) continue; const d = Math.abs(x - this.laneX(l, u)); if (d < bd) { bd = d; best = l; } }
    return best;
  }

  // ---------- terrain ----------
  private rawHeight(x: number, z: number, u: number): number {
    const c = Math.cos(this.heading(u)), E = this.elevation(u), ls = this.lanesAt(u);
    let wm = 0, ws = 0, hs = 0, near = 1e9;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i]!; if (u < l.u0 || u > l.u1) continue;
      const d = Math.abs(x - this.laneX(l, u)) * c - l.halfW;
      if (d < near) near = d;
      const w = 1 - sstep(-0.5, 8, d); if (w <= 0) continue;
      const k = clamp((u - l.u0) / DU, 0, l.lift.length - 1.001), ki = k | 0, lift = l.lift[ki]! + (l.lift[ki + 1]! - l.lift[ki]!) * (k - ki);
      ws += w; hs += w * lift; if (w > wm) wm = w;
    }
    const amp = this.samp(this.amp, u), roll = amp * noise2(x / 46, z / 46, this.seed + 5) + amp * 0.07 * noise2(x / 7, z / 7, this.seed + 9);
    const cd = (x - this.centerX(u)) * c, off = Math.max(0, near);
    const bank = (cd < 0 ? this.samp(this.bL, u) : this.samp(this.bR, u)) * sstep(1, 26, off);
    const rough = this.samp(this.rough, u) * fbm(x / 21, z / 21, this.seed + 31, 3) * sstep(2, 14, off);
    const lane = E + roll + (ws > 0 ? hs / ws : 0), out = E + roll + bank + rough;
    let h = lerp(out, lane, wm);
    const over = Math.abs(cd) - CONFIG.route.bound;
    if (over > 0) { const flat = this.samp(this.bL, u) < -3.5 && this.samp(this.bR, u) < 0; const r = over * 0.8 + over * over * 0.012;
      // The foot of the wall is as steep as ever; higher up it rounds off into broken ridgelines instead of climbing for ever.
      h += flat ? 0 : r < 25 ? r : 25 + 40 * (1 - Math.exp((25 - r) / 40)) + 26 * sstep(25, 80, r) * fbm(x / 37, z / 37, this.seed + 77, 3); }
    if (u > this.finishU + 4 && this.zones[this.zones.length - 1]!.kind === 'dock') h = Math.min(h, lerp(h, -7, sstep(4, 14, u - this.finishU)));
    return h;
  }
  chunk(cx: number, cz: number): Chunk {
    const k = ckey(cx, cz), have = this.chunks.get(k); if (have) return have;
    const S = CONFIG.world.chunk, N = CONFIG.world.chunkSegs, st = S / N, h = mkArr((N + 1) * (N + 1)), mat = mkArr((N + 1) * (N + 1) * 4);
    for (let j = 0, q = 0; j <= N; j++) for (let i = 0; i <= N; i++, q++) {
      const x = cx * S + i * st, z = cz * S + j * st, u = -z;
      const y = h[q] = this.rawHeight(x, z, u);
      const ld = this.laneDist(x, u), zk = this.zoneAt(u).kind;
      mat[q * 4] = 1 - sstep(-1.2, 2.6, ld + noise2(x / 3.1, z / 3.1, this.seed) * 1.1);
      mat[q * 4 + 1] = this.mudAt(x, u);
      mat[q * 4 + 2] = zk === 'ridge' ? 0.55 + 0.45 * noise2(x / 13, z / 13, this.seed + 3) : zk === 'dock' || zk === 'garage' ? 1 : 0;
      mat[q * 4 + 3] = sstep(0.9, -0.1, y);
    }
    const c: Chunk = { cx, cz, h, mat, props: [], cols: [], stamp: this.stamp };
    this.chunks.set(k, c);
    this.fill(c);
    return c;
  }
  /** Bare terrain height, triangle-interpolated exactly like the render mesh. */
  height(x: number, z: number): number {
    const S = CONFIG.world.chunk, N = CONFIG.world.chunkSegs, cx = Math.floor(x / S), cz = Math.floor(z / S);
    const c = this.chunks.get(ckey(cx, cz)) ?? this.chunk(cx, cz);
    const gx = (x - cx * S) / S * N, gz = (z - cz * S) / S * N, i = Math.min(N - 1, gx | 0), j = Math.min(N - 1, gz | 0), fx = gx - i, fz = gz - j;
    const q = j * (N + 1) + i, a = c.h[q]!, b = c.h[q + 1]!, d = c.h[q + N + 1]!, e = c.h[q + N + 2]!;
    return fx + fz < 1 ? a + (b - a) * fx + (d - a) * fz : e + (d - e) * (1 - fx) + (b - e) * (1 - fz);
  }
  deckAt(x: number, z: number, y: number): Deck | null {
    const ds = this.bucket(this.deckBuckets, -z); let best: Deck | null = null, bh = -1e9;
    for (let i = 0; i < ds.length; i++) {
      const d = ds[i]!; if (d.fallen) continue;
      const rx = x - d.ax, rz = z - d.az, al = rx * d.dx + rz * d.dz; if (al < 0 || al > d.len) continue;
      if (Math.abs(rx * d.dz - rz * d.dx) > d.hw) continue;
      const h = lerp(d.ya, d.yb, al / d.len); if (h > y + 1.0 || h < bh) continue;
      bh = h; best = d;
    }
    return best;
  }
  deckHeight(d: Deck, x: number, z: number): number { return lerp(d.ya, d.yb, clamp(((x - d.ax) * d.dx + (z - d.az) * d.dz) / d.len, 0, 1)); }
  /** Height of whatever a thing at height y would stand on. */
  ground(x: number, z: number, y = 1e9): number {
    const h = this.height(x, z), d = this.deckAt(x, z, y);
    return d ? Math.max(h, this.deckHeight(d, x, z)) : h;
  }
  mudAt(x: number, u: number): number {
    const ms = this.bucket(this.mudBuckets, u); let m = 0;
    for (let i = 0; i < ms.length; i++) { const p = ms[i]!, d = Math.hypot(x - p.x, u - p.u); m = Math.max(m, 1 - sstep(p.r * 0.72, p.r, d)); }
    return m;
  }
  surface(x: number, z: number, y: number): SurfaceId {
    const d = this.deckAt(x, z, y + 0.3), h = this.height(x, z);
    if (d && this.deckHeight(d, x, z) >= h - 0.05) return d.kind;
    if (h < -0.1) return 'water';
    const k = this.zoneAt(-z).kind;
    if (k === 'garage' || k === 'dock') return 'metal';
    if (this.mudAt(x, -z) > 0.5) return 'mud';
    if (k === 'ridge' && noise2(x / 13, z / 13, this.seed + 3) > 0.12) return 'rock';
    return 'dirt';
  }

  // ---------- lanes ----------
  private mkLane(zone: number, u0: number, u1: number, side: number, amp: number, halfW: number, risky: boolean): Lane {
    const m = Math.ceil((u1 - u0) / DU) + 2, x = mkArr(m), l: Lane = { id: this.lanes.length, zone, u0, u1, side, amp, halfW, risky, x, lift: mkArr(m), line: mkArr(m) };
    for (let i = 0; i < m; i++) {
      const u = u0 + i * DU, t = clamp((u - u0) / (u1 - u0), 0, 1);
      x[i] = this.centerX(u) + side * amp * sstep(0, 0.3, t) * (1 - sstep(0.7, 1, t)) / Math.max(0.55, Math.cos(this.heading(u)));
    }
    this.lanes.push(l);
    return l;
  }
  private buildLanes(rng: Rng): void {
    // One continuous main lane, then forks per zone.
    const main = this.mkLane(-1, -PRE, this.totalU + POST - 10, 0, 0, 8, true);
    void main;
    for (const z of this.zones) {
      const kp = KP[z.kind], L = z.u1 - z.u0;
      const forks: [number, number, number, number][] = []; // start, length, side, amplitude
      let sd = rng.sign();
      if (z.kind === 'garage') forks.push([70, 160, sd, 8]);
      else if (z.kind === 'dock') forks.push([90, 230, sd, 26], [L - 420, 210, -sd, 24]);
      else {
        const step = z.kind === 'bamboo' ? 200 : 330; let at = z.kind === 'bamboo' ? 40 : 60;
        while (at + step * 0.7 < L - 60) {
          const len = Math.min(L - 50 - at, step * rng.range(0.72, 0.9));
          const a = z.kind === 'bamboo' ? rng.range(16, 21) : z.kind === 'ridge' ? rng.range(17, 22) : rng.range(24, 31);
          forks.push([at, len, sd, a]);
          if (z.kind === 'bamboo' && rng.chance(0.75)) forks.push([at + 12, len * 0.9, -sd, a * 0.95]);
          at += step + (z.kind === 'bamboo' ? 4 : 20); sd = -sd;
        }
      }
      for (const [a, len, side, am] of forks) this.mkLane(z.index, z.u0 + a, z.u0 + a + len, side, am, kp.hw * (z.kind === 'bamboo' ? 0.92 : z.kind === 'ridge' ? 1.12 : 0.95), false);
    }
    const nb = Math.ceil((this.totalU + PRE + POST) / 20) + 1;
    for (let i = 0; i < nb; i++) { this.laneBuckets.push([]); this.deckBuckets.push([]); this.mudBuckets.push([]); }
    for (const l of this.lanes) this.toBuckets(this.laneBuckets, l, l.u0, l.u1);
  }
  private toBuckets<T>(b: T[][], v: T, u0: number, u1: number): void { for (let i = Math.max(0, Math.floor((u0 + PRE) / 20)); i <= Math.min(b.length - 1, Math.floor((u1 + PRE) / 20)); i++) b[i]!.push(v); }
  private lift(l: Lane, u0: number, u1: number, fn: (t: number) => number): void {
    for (let i = 0; i < l.lift.length; i++) { const u = l.u0 + i * DU; if (u >= u0 && u <= u1) l.lift[i]! += fn((u - u0) / (u1 - u0)); }
  }
  private deck(u0: number, x0: number, u1: number, x1: number, hw: number, y0: number, y1: number, kind: SurfaceId, style: Deck['style'], collapse = false): Deck {
    const len = Math.hypot(x1 - x0, u1 - u0), d: Deck = { id: this.decks.length, ax: x0, az: -u0, bx: x1, bz: -u1, hw, ya: y0, yb: y1, kind, style, collapse, t: -1, fallen: false, len, dx: (x1 - x0) / len, dz: -(u1 - u0) / len };
    this.decks.push(d); this.toBuckets(this.deckBuckets, d, Math.min(u0, u1), Math.max(u0, u1));
    return d;
  }
  private put(t: PropType, x: number, u: number, rot = 0, s = 1, sy = s, sink = 0, tilt = 0, tint = 0.5): Prop {
    const p: Prop = { t, x, y: -sink, z: -u, rot, s, sy, tint, tilt, hidden: false };
    const S = CONFIG.world.chunk, k = ckey(Math.floor(x / S), Math.floor(-u / S)), l = this.placed.get(k);
    if (l) l.push(p); else this.placed.set(k, [p]);
    return p;
  }
  private mud(x: number, u: number, r: number): void { const m = { x, u, r }; this.muds.push(m); this.toBuckets(this.mudBuckets, m, u - r, u + r); }
  private trigger(type: TriggerType, u: number, zone: number, side = 0, x = this.centerX(u)): void { this.triggers.push({ id: this.triggers.length, type, u, x, z: -u, zone, side }); }
  private pickup(type: PickupType, x: number, u: number, zone: number, box = -1): void { this.pickups.push({ id: this.pickups.length, type, x, y: 0, z: -u, zone, box }); }
  lamp(x: number, y: number, u: number, color = 0xffa04a, power = 60, indoor = false): void { this.lamps.push({ x, y, z: -u, color, power, id: this.lamps.length, indoor }); }

  // ---------- zone content ----------
  private buildZone(z: Zone, rng: Rng): void {
    const main = this.lanes[0]!, L = z.u1 - z.u0, kp = KP[z.kind];
    const forks = this.lanes.filter((l) => l.zone === z.index);
    if (z.kind === 'valley') this.valleyRelief(z, main, forks, rng);
    if (z.kind === 'ridge') this.ridgeRelief(z, main, rng);
    if (z.kind === 'dock') this.dockRelief(z, main, forks, rng);
    // Obstacles in every lane, always leaving a drivable gap and recording the clean line through it.
    const u0 = z.u0 + (z.kind === 'garage' ? 34 : 42), u1 = z.u1 - (z.kind === 'dock' ? 175 : 22);
    this.obstacles(z, main, Math.max(u0, main.u0), u1, rng, kp.hw, forks);
    for (const f of forks) { const m = z.kind === 'bamboo' || z.kind === 'garage' ? 26 : 46; this.obstacles(z, f, f.u0 + m, f.u1 - m, rng, f.halfW, forks); }
    if (z.kind === 'garage') this.garageProps(z, rng);
    else this.zoneBeacon(z);
    if (z.kind === 'forest' || z.kind === 'bamboo' || z.kind === 'valley') {
      // Lanterns mark every lane edge so the path always reads.
      for (const l of [main, ...forks]) {
        let sd = 1;
        for (let u = Math.max(z.u0 + 10, l.u0 + 22); u < Math.min(z.u1, l.u1 - 14); u += z.kind === 'forest' ? 34 : 42) {
          const c = Math.cos(this.heading(u)); sd = -sd;
          const x = this.laneX(l, u) + sd * (l.halfW === 8 ? kp.hw + 1.7 : l.halfW + 1.2) / c;
          if (this.laneDist(x, u) < 0.6) continue;
          this.put('lantern', x, u, 0); this.lamp(x, 2.5, u, l === main ? 0xff9a3c : 0xffc06a, 26);
        }
      }
    }
    this.zonePickups(z, main, forks, rng);
    // Set-piece triggers.
    const at = (f: number) => z.u0 + L * f, side = rng.sign();
    if (z.kind === 'garage') { this.trigger('rexIntro', z.u0 + 120, z.index); }
    if (z.kind === 'forest') {
      this.trigger('flock', at(0.12), z.index, side); this.trigger('rexSmash', at(0.24), z.index, side); this.trigger('treeFall', at(0.4), z.index, -side);
      this.trigger('flock', at(0.55), z.index, -side); this.trigger('treeFall', at(0.7), z.index, side); this.trigger('raptors', at(0.8), z.index, side);
    }
    if (z.kind === 'valley') { this.trigger('flock', at(0.1), z.index, side); this.trigger('herd', at(0.36), z.index, side); this.trigger('raptors', at(0.78), z.index, side); }
    if (z.kind === 'bamboo') { this.trigger('fog', at(0.02), z.index); this.trigger('raptors', at(0.14), z.index, side); this.trigger('flock', at(0.42), z.index, side); this.trigger('raptors', at(0.58), z.index, -side); }
    if (z.kind === 'ridge') {
      this.trigger('landslide', at(0.14), z.index, 1); this.trigger('ptera', at(0.24), z.index); this.trigger('strike', at(0.36), z.index, side);
      this.trigger('landslide', at(0.46), z.index, 1); this.trigger('trike', at(0.6), z.index, side); this.trigger('ptera', at(0.76), z.index); this.trigger('landslide', at(0.87), z.index, 1);
    }
    if (z.kind === 'dock') { this.trigger('pipes', at(0.18), z.index, side); this.trigger('raptors', at(0.3), z.index, side); this.trigger('finale', at(0.5), z.index); }
  }
  private zoneBeacon(z: Zone): void {
    const u = z.u0 + 6, x = this.laneX(this.lanes[0]!, u) + (KP[z.kind].hw + 2.5) / Math.cos(this.heading(u));
    this.put('pylon', x, u, 0, 1, 1); this.lamp(x, 9, u, 0xff8a3a, 110);
  }
  private valleyRelief(z: Zone, main: Lane, forks: Lane[], rng: Rng): void {
    // Within each fork the main lane is a raised, broken causeway; the fork is a wide ford.
    const y = 1.25;
    for (const f of forks) {
      const a = f.u0 + (f.u1 - f.u0) * 0.24, b = f.u1 - (f.u1 - f.u0) * 0.24;
      this.lift(main, a - 16, b + 16, (t) => y * sstep(0, 0.1, t) * (1 - sstep(0.9, 1, t)));
      const gaps = 2, g = (b - a) / (gaps + 1);
      for (let i = 1; i <= gaps; i++) {
        const u = a + g * i;
        if (i === 1) this.lift(main, u - 10, u, (t) => 0.8 * t * t);
        this.lift(main, u + 0.1, u + 11, (t) => -2.7 * Math.sin(t * Math.PI) ** 0.8);
        if (i === 2) { this.deck(u - 1, this.laneX(main, u - 1), u + 12, this.laneX(main, u + 12), 4.2, 1.2 + y + 0.12, 1.2 + y + 0.12, 'wood', 'bridge', true); }
      }
      this.lift(f, f.u0 + 30, f.u1 - 30, (t) => -1.75 * sstep(0, 0.16, t) * (1 - sstep(0.84, 1, t)) * (0.86 + 0.14 * Math.sin(t * 40)));
    }
    // Fords across the shared road.
    for (let i = 0; i < 5; i++) { const u = z.u0 + (z.u1 - z.u0) * (0.08 + i * 0.21) + rng.range(-6, 6); if (forks.some((f) => u > f.u0 + 10 && u < f.u1 - 10)) continue; this.lift(main, u - 17, u + 17, (t) => -1.7 * Math.sin(t * Math.PI) ** 0.7); }
  }
  private ridgeRelief(z: Zone, main: Lane, rng: Rng): void {
    for (const fr of [0.31, 0.79]) {
      const u = z.u0 + (z.u1 - z.u0) * fr, half = 9;
      const free = !this.lanes.some((l) => l.zone === z.index && u > l.u0 - 14 && u < l.u1 + 14);
      const ls = free ? [main] : [main];
      for (const l of ls) {
        this.lift(l, u - half, u + half, (t) => -4.2 * Math.sin(t * Math.PI));
        const x0 = this.laneX(l, u - half - 1), x1 = this.laneX(l, u + half + 1);
        this.deck(u - half - 1, x0, u + half + 1, x1, 4.4, this.rawHeight(x0, -(u - half - 1), u - half - 1) + 0.06, this.rawHeight(x1, -(u + half + 1), u + half + 1) + 0.06, 'wood', 'bridge', true);
      }
    }
    void rng;
  }
  private dockRelief(z: Zone, main: Lane, forks: Lane[], rng: Rng): void {
    // Flooded street dips.
    for (let u = z.u0 + 130; u < z.u1 - 420; u += 74) { this.lift(main, u, u + 34, (t) => -1.72 * Math.sin(t * Math.PI) ** 0.6); }
    for (const f of forks.slice(0, 1)) this.lift(f, f.u0 + 60, f.u1 - 60, (t) => -1.6 * Math.sin(t * Math.PI) ** 0.5);
    // The end of the zone is a boardwalk over deep water: main lane planks may collapse, the fork is a solid quay.
    const b0 = z.u1 - 400, b1 = z.u1 - 34, y = 1.42;
    this.lift(main, b0 + 8, z.u1 + POST - 12, () => -5);
    let i = 0;
    for (let u = b0; u < b1; u += 14, i++) {
      const e = Math.min(b1, u + 14), inFork = forks.some((f) => u > f.u0 + 40 && e < f.u1 - 40);
      this.deck(u, this.laneX(main, u), e, this.laneX(main, e), inFork ? 5.2 : 7.5, y, y, 'wood', 'plank', inFork && i % 3 === 1);
    }
    const q = forks[1];
    if (q) for (let u = q.u0; u < q.u1 - 1; u += 10) {
      const e = Math.min(q.u1, u + 10.3);
      this.deck(u, this.laneX(q, u), e, this.laneX(q, e), 6.6, y - 0.02, y - 0.02, 'metal', 'plank');
      this.lift(q, u, Math.min(u + 10, q.u1), () => 0);
    }
    if (q) this.lift(q, q.u0 - 2, q.u1 + 2, () => -5);
    const x = this.laneX(main, z.u1);
    this.deck(b1, x, z.u1, x, 6.5, y, y + 3.7, 'metal', 'ramp');
    this.ferry = { x, z: -(z.u1 + 42), y: 3.3 };
    this.deck(z.u1 + 9, x, z.u1 + 78, x, 9, 3.3, 3.3, 'metal', 'ferry');
    for (let u = b0 + 4; u < b1; u += 28) for (const s of [-1, 1]) {
      const lx = this.laneX(main, u) + s * 8.1; if (forks[1] && u > forks[1].u0 && u < forks[1].u1 && Math.sign(forks[1].side) === s) continue;
      this.lamp(lx, 5.4, u, 0xffa04a, 40);
      const p = this.put('lamp', lx, u, s > 0 ? Math.PI / 2 : -Math.PI / 2); p.y = 1.3; p.sy = -1; // sy<0: absolute y
    }
    void rng;
  }

  private obstacles(z: Zone, l: Lane, u0: number, u1: number, rng: Rng, hw: number, forks: Lane[]): void {
    const spacing: Record<ZoneKind, number> = { garage: 17, forest: 27, valley: 34, bamboo: 38, ridge: 41, dock: 32 };
    let gap = 0, prevU = u0 - 20, n = 0; const line: [number, number][] = [[u0 - 24, 0]];
    let u = u0;
    while (u < u1) {
      const yaw = this.laneYaw(l, u), c = Math.cos(this.heading(u));
      const X = (off: number) => this.laneX(l, u) + off / c;
      const inFork = l === this.lanes[0] && forks.some((f) => u > f.u0 + 20 && u < f.u1 - 20);
      const nearDeck = this.decks.some((d) => u > -d.az - 16 && u < -d.bz + 16 && Math.abs(X(0) - (d.ax + d.bx) / 2) < 12);
      const deep = z.kind === 'dock' && u > z.u1 - 415;
      const risky = l.risky && inFork;
      if (!nearDeck && !deep && this.liftAt(l, u) > -1.2 && Math.abs(this.liftAt(l, u + 8) - this.liftAt(l, u - 8)) < 0.9) {
        const need = 2.75, maxShift = (u - prevU) * (z.kind === 'garage' ? 0.26 : 0.18);
        let g = clamp(gap + rng.range(-maxShift, maxShift), -hw + need, hw - need);
        // Fill the lane on one or both sides of the gap.
        const blockSide = g > 0 ? -1 : 1, room = blockSide > 0 ? hw - (g + need) : g - need + hw;
        const T = (t: PropType, off: number, rot = rng.range(0, 6.28), s = 1) => this.put(t, X(off), u + rng.range(-1, 1), rot, s, s, 0, 0, rng.next());
        const mid = blockSide > 0 ? g + need + room * 0.5 : g - need - room * 0.5;
        const k = rng.next();
        if (room > 1.6) {
          if (z.kind === 'garage') {
            if (k < 0.3) T('truck', mid, yaw + rng.range(-0.5, 0.5)); else if (k < 0.62) { T('crate', mid, rng.range(0, 1.5), 1.1); if (room > 4) T('crate', mid + 1.9, rng.range(0, 1.5)); } else if (k < 0.8) T('bench', mid, yaw + rng.range(-0.3, 0.3)); else { T('barrel', mid); T('barrel', mid + 1.1); T('barrel', mid - 1.2); }
          } else if (z.kind === 'forest') {
            if (k < 0.3 && room > 4) this.put('log', X(blockSide > 0 ? g + need + 3.3 : g - need - 3.3), u, yaw + rng.range(-0.15, 0.15), 1, 1, 0, 0, rng.next());
            else if (k < 0.52) T('giantA', mid, rng.range(0, 6), rng.range(0.7, 0.95)); else if (k < 0.72) T('rock', mid, rng.range(0, 6), rng.range(1, 1.5)); else if (k < 0.88) T('tree', mid, 0, rng.range(0.9, 1.2)); else T('stump', mid, 0, 1.2);
          } else if (z.kind === 'valley') {
            if (k < 0.4) T('rock', mid, 0, rng.range(1, 1.5)); else if (k < 0.6) T('palm', mid, 0, 1.1); else if (k < 0.8 && room > 4) this.put('log', X(blockSide > 0 ? g + need + 3.3 : g - need - 3.3), u, yaw); else T('truck', mid, yaw + rng.range(-1, 1));
          } else if (z.kind === 'bamboo') { T('bamboo', mid, 0, 1.2); if (room > 2.2) T('bamboo', mid + blockSide * 1.1, 1, 1.1); }
          else if (z.kind === 'ridge') { if (k < 0.55) T('boulder', mid, rng.range(0, 6), rng.range(0.7, 1)); else if (k < 0.8) T('rock', mid, 0, 1.5); else T('dead', mid, 0, 1.2); }
          else { if (k < 0.45 && room > 2.8) T('container', mid, yaw + rng.range(-0.12, 0.12)); else if (k < 0.65) T('truck', mid, yaw + rng.range(-0.6, 0.6)); else if (k < 0.85) { T('crate', mid, 0.4, 1.2); T('barrel', mid + blockSide * 1.4); } else T('bollard', mid, 0, 1.4); }
        }
        // Risky lanes pinch from both sides.
        const other = hw - Math.abs(g) - need; void other;
        if (risky && room < hw * 1.2) { const o = -blockSide, r2 = o > 0 ? hw - (g + need) : g - need + hw; if (r2 > 1.4 && rng.chance(0.6)) this.put(z.kind === 'bamboo' ? 'bamboo' : z.kind === 'dock' ? 'barrel' : 'rock', X(g + o * (need + r2 * 0.6)), u + 2, rng.range(0, 6), z.kind === 'bamboo' ? 1 : 0.9); }
        gap = g; prevU = u; line.push([u, g]); n++;
        // Extras between obstacles.
        const mu = u + 13;
        if ((z.kind === 'forest' || z.kind === 'bamboo') && rng.chance(risky ? 0.3 : 0.16)) this.mud(this.laneX(l, mu) + rng.range(-3, 3), mu, rng.range(4.5, 7.5));
        if ((z.kind === 'forest' || z.kind === 'ridge') && rng.chance(0.2) && Math.abs(this.liftAt(l, mu)) < 0.1) this.lift(l, mu - 7, mu + 1, (t) => 1.15 * t * t);
        if (z.kind !== 'valley' && z.kind !== 'ridge' && rng.chance(risky ? 0.2 : 0.07) && room > 2) {
          const sx = X(g + blockSide * (need + 1)), su = u + 9;
          if (this.laneDist(sx, su) < 0) this.sparks.push({ x: sx, y: 0, z: -su, r: 2, period: rng.range(1.6, 2.6), phase: rng.range(0, 2) });
        }
      }
      u += spacing[z.kind] * (l === this.lanes[0] ? 1 : z.kind === 'ridge' ? 1.5 : 1.15) * rng.range(0.85, 1.2) / Math.min(1.35, 0.72 + z.danger * 0.28) * (risky ? 0.82 : 1.08);
    }
    line.push([u1 + 20, 0]);
    let q = 0;
    for (let i = 0; i < l.line.length; i++) {
      const uu = l.u0 + i * DU; if (uu < line[0]![0] || uu > line[line.length - 1]![0]) continue;
      while (q < line.length - 2 && line[q + 1]![0] < uu) q++;
      const a = line[q]!, b = line[q + 1]!; l.line[i] = lerp(a[1], b[1], sstep(a[0], b[0], uu));
    }
    void n;
  }
  private liftAt(l: Lane, u: number): number { return l.lift[clamp(Math.round((u - l.u0) / DU), 0, l.lift.length - 1)]!; }

  private garageProps(z: Zone, rng: Rng): void {
    for (let u = z.u0 + 6; u < z.u1 - 4; u += 15) for (const s of [-1, 1]) this.put('column', s * 13.2, u);
    for (let u = z.u0 + 12; u < z.u1 - 10; u += 11) for (const s of [-1, 1]) {
      const k = rng.next(), x = s * 16.2;
      if (k < 0.35) this.put('bench', x, u, Math.PI / 2 * s); else if (k < 0.6) this.put('crate', x, u, rng.range(-0.2, 0.2), 1.15); else if (k < 0.75) { this.put('barrel', x, u); this.put('barrel', x + s, u + 0.7); } else if (k < 0.86) this.put('truck', x - s * 0.4, u, 0.1);
    }
    for (let u = z.u0 + 14; u < z.u1; u += 24) this.lamp(0, 7.2, u, 0xffb45e, 90, true);
    // Yard beyond the front door.
    for (const s of [-1, 1]) { this.lamp(s * 12, 6, z.u1 + 4, 0xff9a3c, 80); }
  }

  private zonePickups(z: Zone, main: Lane, forks: Lane[], rng: Rng): void {
    const u0 = z.u0 + 30, u1 = z.u1 - (z.kind === 'dock' ? 60 : 24), k = this.pickupRate;
    const on = (l: Lane, u: number, off = 0) => this.laneX(l, u) + (this.laneLine(l, u) + off) / Math.cos(this.heading(u));
    const inside = (l: Lane) => { const a = Math.max(u0, l.u0 + 24), b = Math.min(u1, l.u1 - 24); return a + (b - a) * rng.next(); };
    // Survey Markers trace the clean line through obstacles.
    for (const l of [main, ...forks]) {
      const a = Math.max(u0, l.u0 + 22), b = Math.min(u1, l.u1 - 22);
      for (let u = a + rng.range(0, 25); u < b - 40; u += rng.range(75, 120)) { const n = rng.int(5, 8); for (let i = 0; i < n; i++) { const uu = u + i * 6; if (uu < b) this.pickup('marker', on(l, uu), uu, z.index); } }
    }
    const fork = () => (forks.length ? rng.pick(forks) : main);
    const risk = (): number => { const f = fork(); return f.u0 + (f.u1 - f.u0) * rng.range(0.25, 0.75); };
    const put = (t: PickupType, l: Lane, u: number, box = -1) => {
      // Slide along until clear of markers and sparks.
      let uu = u; for (let i = 0; i < 12; i++) { const x = on(l, uu); if (!this.pickups.some((p) => p.zone === z.index && Math.hypot(p.x - x, p.z + uu) < 3.2) && !this.sparks.some((s) => Math.hypot(s.x - x, s.z + uu) < 4)) break; uu += 3.4; if (uu > u1) uu = u0 + 5; }
      this.pickup(t, on(l, uu), uu, z.index, box);
    };
    const count = (a: number, b: number) => Math.max(1, Math.round(rng.int(a, b) * k));
    const scrap = Math.round((z.kind === 'garage' ? 5 : 11) * k);
    for (let i = 0; i < scrap; i++) { const l = rng.chance(0.5) ? main : fork(); put('scrap', l, inside(l)); }
    for (let i = count(1, 2); i > 0; i--) put('glass', fork(), inside(main));
    for (let i = count(1, 2); i > 0; i--) put('wheel', main, inside(main));
    put('med', fork(), risk());
    for (let i = count(2, 3); i > 0; i--) put('power', main, inside(main));
    put('flare', main, z.kind === 'garage' ? z.u0 + 60 : inside(main));
    const lucky = z.kind !== 'garage' && rng.next() < 0.75 * k;
    if (lucky) put(rng.pick(['drone', 'shield', 'mask'] as const), main, risk());
    if (z.kind === 'bamboo') put('mask', main, risk());
    if (this.mode !== 'endless') {
      const f0 = forks[0] ?? main, f1 = forks[forks.length - 1] ?? main;
      put('box', main, f0.u0 + (f0.u1 - f0.u0) * 0.5, z.index * 2);
      put('box', z.kind === 'garage' ? f1 : main, z.kind === 'garage' ? f1.u0 + (f1.u1 - f1.u0) * 0.62 : f1.u0 + (f1.u1 - f1.u0) * 0.58, z.index * 2 + 1);
    }
    // Snap fork pickups to the fork they were meant for.
    for (const p of this.pickups) if (p.zone === z.index) { const l = this.nearestLane(p.x, -p.z); const c = Math.cos(this.heading(-p.z)), d = (p.x - this.laneX(l, -p.z)) * c, m = (l === main ? KP[z.kind].hw : l.halfW) - 1.6; if (Math.abs(d) > m) p.x = this.laneX(l, -p.z) + Math.sign(d) * m / c; }
  }

  // ---------- chunk filling ----------
  /** Cliff faces: too steep for anything to take root or come to rest. */
  private steep(x: number, z: number): boolean { const e = 1.6; return Math.hypot(this.height(x + e, z) - this.height(x - e, z), this.height(x, z + e) - this.height(x, z - e)) > 2 * e * 1.05; }
  private fill(c: Chunk): void {
    const S = CONFIG.world.chunk, x0 = c.cx * S, z0 = c.cz * S, rng = new Rng(hash2(c.cx, c.cz, this.seed + 101));
    const local = this.placed.get(ckey(c.cx, c.cz)) ?? [];
    const add = (p: Prop) => { c.props.push(p); };
    /** Scattered props must keep their whole footprint out of every lane. */
    const scatter = (p: Prop) => { const d = PROP_DEFS[p.t] as { r: number; solid: boolean; box?: [number, number] }; if (d.solid && this.laneDist(p.x, -p.z) < Math.max(d.r, d.box ? Math.hypot(d.box[0], d.box[1]) : 0) * p.s + 0.6) return; if (!(d as { small?: boolean }).small && this.laneDist(p.x, -p.z) > 14 && this.steep(p.x, p.z)) return; c.props.push(p); };
    for (const p of local) { const q = { ...p, hidden: false }; if (q.sy < 0) q.sy = -q.sy * q.s; else q.y = this.height(q.x, q.z) + p.y; add(q); }
    const mk = (t: PropType, x: number, z: number, s: number, sy = s, sink = 0, tilt = 0): Prop => ({ t, x, y: this.height(x, z) - sink, z, rot: rng.range(0, 6.283), s, sy, tint: rng.next(), tilt, hidden: false });
    const cellN = Math.round(S / CONFIG.world.treeCell), cs = S / cellN;
    for (let j = 0; j < cellN; j++) for (let i = 0; i < cellN; i++) {
      const x = x0 + (i + rng.next()) * cs, z = z0 + (j + rng.next()) * cs, u = -z, k = rng.next(), k2 = rng.next();
      const kind = this.zoneAt(u).kind, ld = this.laneDist(x, u), cd = Math.abs(x - this.centerX(u)) * Math.cos(this.heading(u));
      if (cd > 105 || u < -100) continue;
      if (kind === 'garage' && u < this.zones[0]!.u1 + 2 && u > -20 && Math.abs(x) < 24) continue;
      const h = this.height(x, z), wet = h < -0.35;
      if (local.some((p) => Math.hypot(p.x - x, p.z - z) < 4.2)) continue;
      const edge = ld > 1.7 && ld < 16;
      if (kind === 'forest' || kind === 'garage') {
        if (ld < 1.7) continue;
        if (k < (edge ? 0.24 : 0.2)) scatter(mk(k2 < 0.6 ? 'giantA' : 'giantB', x, z, rng.range(0.8, 1.35), rng.range(0.85, 1.2), 0.3));
        else if (k < 0.4 && cd < 80) scatter(mk('tree', x, z, rng.range(0.8, 1.5), undefined, 0.1, rng.range(-0.06, 0.06)));
        else if (k < 0.52 && cd < 60) scatter(mk('sapling', x, z, rng.range(0.7, 1.3)));
        else if (k < 0.57 && ld > 3) scatter(mk('rock', x, z, rng.range(0.7, 1.8), rng.range(0.7, 1.5), 0.25));
        else if (k < 0.61 && ld > 4.5) scatter(mk('log', x, z, 1, 1, 0.1));
        else if (k < 0.68 && cd < 50) scatter(mk('root', x, z, rng.range(0.8, 1.5)));
      } else if (kind === 'valley') {
        if (ld < 2) continue;
        if (k < 0.09) scatter(mk('palm', x, z, rng.range(0.9, 1.4), undefined, 0.3, rng.range(-0.16, 0.16)));
        else if (k < 0.15 && cd > 26) scatter(mk('giantB', x, z, rng.range(0.8, 1.3), rng.range(0.6, 0.95), 0.6));
        else if (k < 0.2 && ld > 3) scatter(mk('rock', x, z, rng.range(0.8, 2), undefined, 0.3));
        else if (k < 0.24 && cd > 20) scatter(mk('dead', x, z, rng.range(0.8, 1.3), undefined, 0.4));
      } else if (kind === 'bamboo') {
        if (ld < 0.9) continue;
        if (k < (ld < 7 ? 0.86 : 0.5) && cd < 70) scatter(mk('bamboo', x, z, rng.range(0.9, 1.25), rng.range(0.85, 1.2), 0.1));
        else if (k > 0.96 && ld > 8) scatter(mk('giantB', x, z, 1.1, 1, 0.3));
      } else if (kind === 'ridge') {
        if (ld < 2.2) continue;
        if (k < 0.07 && ld > 3.5) scatter(mk('crag', x, z, rng.range(0.7, 1.5), rng.range(0.7, 1.7), 1.2));
        else if (k < 0.16) scatter(mk('boulder', x, z, rng.range(0.6, 1.2), rng.range(0.6, 1.2), 0.4));
        else if (k < 0.27) scatter(mk('dead', x, z, rng.range(0.7, 1.3), undefined, 0.2, rng.range(-0.2, 0.2)));
        else if (k < 0.34) scatter(mk('sapling', x, z, rng.range(0.8, 1.3)));
      } else {
        const last = this.zones[this.zones.length - 1]!, water = u > last.u1 - 405;
        if (water || ld < 2.4) continue;
        if (k < 0.2 && ld > 4 && !wet) { const p = mk(k2 < 0.5 ? 'container' : 'containerHigh', x, z, 1); p.rot = Math.round(k2 * 3) * Math.PI / 2 + 0.05; scatter(p); }
        else if (k < 0.235 && ld > 7) { const p = mk('shack', x, z, 1, 1, 0.8); p.rot = Math.round(k2 * 3) * Math.PI / 2; scatter(p); }
        else if (k < 0.3) scatter(mk('crate', x, z, rng.range(0.9, 1.4))); else if (k < 0.34) scatter(mk('barrel', x, z, 1));
      }
      void wet;
    }
    // Undergrowth.
    const gN = 18, gs = S / gN;
    for (let j = 0; j < gN; j++) for (let i = 0; i < gN; i++) {
      const x = x0 + (i + rng.next()) * gs, z = z0 + (j + rng.next()) * gs, u = -z, k = rng.next();
      const kind = this.zoneAt(u).kind; if (kind === 'dock' || kind === 'garage' && Math.abs(x) < 24) continue;
      const ld = this.laneDist(x, u); if (ld < -2.5 || ld > 42) continue;
      const h = this.height(x, z);
      if (h < -0.12) { if (kind === 'valley' && k < 0.22 && ld > 0.5 && h > -2.2) scatter(mk('reed', x, z, rng.range(0.8, 1.5))); continue; }
      if (ld < 0.3) { if (k < 0.05) scatter(mk('pebble', x, z, rng.range(0.4, 1))); else if (k < 0.14) scatter(mk('grass', x, z, rng.range(0.5, 0.8))); continue; }
      const thin = ld > 20 ? 0.45 : 1;
      if (kind === 'ridge') { if (k < 0.16) scatter(mk('grass', x, z, rng.range(0.8, 1.3))); else if (k < 0.24) scatter(mk('pebble', x, z, rng.range(0.8, 1.8))); else if (k < 0.27) scatter(mk('fern', x, z, rng.range(0.6, 0.9))); }
      else if (kind === 'bamboo') { if (k < 0.3 * thin) scatter(mk('shoots', x, z, rng.range(0.7, 1.3))); else if (k < 0.5 * thin) scatter(mk('fern', x, z, rng.range(0.7, 1.1))); }
      else { if (k < 0.5 * thin) scatter(mk('fern', x, z, rng.range(0.9, 2.1))); else if (k < 0.7 * thin) scatter(mk('grass', x, z, rng.range(0.9, 1.7))); else if (k < 0.77 * thin) scatter(mk('cycad', x, z, rng.range(0.8, 1.4))); else if (k > 0.97 && kind === 'forest') scatter(mk('shroom', x, z, rng.range(0.8, 1.6))); }
    }
    for (const p of c.props) {
      const d = PROP_DEFS[p.t] as { r: number; h: number; soft: boolean; solid: boolean; box?: [number, number] }; if (!d.solid) continue;
      const y1 = p.y + d.h * p.sy;
      const col = d.box ? this.hash.box(p.x, p.z, d.box[0] * p.s, d.box[1] * p.s, p.rot, p.y - 1, y1, p.t, d.soft, p) : this.hash.circle(p.x, p.z, d.r * p.s, p.y - 1, y1, p.t, d.soft, p);
      c.cols.push(col);
    }
  }
  /** Loads every chunk within r of a point. `budget` caps how many are generated per call. Returns true when complete. */
  ensure(x: number, z: number, r: number, budget = 1e9): boolean {
    const S = CONFIG.world.chunk; let left = budget;
    for (let cz = Math.floor((z - r) / S); cz <= Math.floor((z + r) / S); cz++) for (let cx = Math.floor((x - r) / S); cx <= Math.floor((x + r) / S); cx++) {
      if (!this.chunks.has(ckey(cx, cz))) { if (left-- <= 0) return false; this.chunk(cx, cz); }
    }
    return true;
  }
  unloadFar(x: number, z: number, r: number, onDrop?: (c: Chunk) => void): void {
    const S = CONFIG.world.chunk;
    for (const [k, c] of this.chunks) if (Math.abs((c.cx + 0.5) * S - x) > r || Math.abs((c.cz + 0.5) * S - z) > r) { for (const q of c.cols) this.hash.remove(q); this.chunks.delete(k); onDrop?.(c); }
  }
  /** Drops all streamed state and resets broken bridges, for a clean retry. */
  reset(onDrop?: (c: Chunk) => void): void {
    for (const c of this.chunks.values()) { for (const q of c.cols) this.hash.remove(q); onDrop?.(c); }
    this.chunks.clear(); for (const d of this.decks) { d.t = -1; d.fallen = false; }
  }
  isWater(x: number, z: number): boolean { return this.height(x, z) < -0.1; }
}
