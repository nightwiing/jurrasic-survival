import { CONFIG } from '../config';
import { clamp, wrap } from '../core/math';
import { Rng } from '../core/rng';
import type { Prop } from '../world/props';
import type { Collider } from '../world/hash';
import type { Sim } from '../core/sim';
export interface Roller { on: boolean; kind: 'rock' | 'pipe'; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; r: number; spin: number; yaw: number; life: number; hit: boolean }
export interface FallingTree { on: boolean; x: number; y: number; z: number; dir: number; t: number; warn: number; angle: number; vel: number; len: number; r: number; burning: boolean; landed: boolean; cols: Collider[]; kind: 'giant' | 'small'; hold: boolean; prop: string; s: number }
/** Everything that moves or breaks and is not alive: boulders, pipes, trees, sparking wire, planks. */
export class Hazards {
  readonly rollers: Roller[] = Array.from({ length: 14 }, () => ({ on: false, kind: 'rock', x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, r: 1, spin: 0, yaw: 0, life: 0, hit: false }));
  readonly trees: FallingTree[] = Array.from({ length: 12 }, () => ({ on: false, x: 0, y: 0, z: 0, dir: 0, t: 0, warn: 0, angle: 0, vel: 0, len: 10, r: 0.5, burning: false, landed: false, cols: [], kind: 'small', hold: false, prop: 'tree', s: 1 }));
  private rng = new Rng(99); private sim: Sim; private slides: { u: number; side: number; n: number; t: number }[] = []; private near: Collider[] = [];
  constructor(sim: Sim) { this.sim = sim; }
  clear(): void { for (const r of this.rollers) r.on = false; for (const t of this.trees) this.drop(t); this.slides.length = 0; }
  private drop(t: FallingTree): void { for (const c of t.cols) this.sim.level.hash.remove(c); t.cols.length = 0; t.on = false; }
  rock(x: number, z: number, r: number, vx: number, vz: number, up = 1, kind: Roller['kind'] = 'rock'): void { const q = this.rollers.find((o) => !o.on) ?? this.rollers[0]!, L = this.sim.level; q.on = true; q.kind = kind; q.x = q.px = x; q.z = q.pz = z; q.y = q.py = L.ground(x, z) + r + up; q.vx = vx; q.vy = 0; q.vz = vz; q.r = r; q.spin = 0; q.yaw = Math.atan2(vx, vz); q.life = 9; q.hit = false; }
  landslide(u: number, side: number): void { this.slides.push({ u, side, n: 6, t: 0 }); }
  /** A tree that creaks, then falls across part of the lane, always leaving a way round. */
  fall(x: number, z: number, dir: number, len: number, r: number, warn: number, burning = false, kind: FallingTree['kind'] = 'giant', prop = 'snag', s = 1): FallingTree { let t = this.trees.find((o) => !o.on); if (!t) { t = this.trees.reduce((a, b) => (a.t > b.t ? a : b)); this.drop(t); } t.on = true; t.x = x; t.z = z; t.y = this.sim.level.height(x, z); t.dir = dir; t.t = 0; t.warn = warn; t.angle = 0; t.vel = 0; t.len = len; t.r = r; t.burning = burning; t.landed = false; t.kind = kind; t.prop = prop; t.s = s; t.hold = false; if (kind === 'giant') this.sim.bus.emit('call', { species: 'tree', kind: 'creak', x, y: t.y + 3, z }); return t; }
  /** Plants a dead snag now that topples when the player gets close. */
  snag(x: number, z: number, dir: number, len: number, r: number, warn: number, burning: boolean): void { const t = this.fall(x, z, dir, len, r, warn, burning); t.hold = true; }
  step(dt: number): void {
    const S = this.sim, L = S.level, car = S.car, c = car.cur;
    for (let i = this.slides.length - 1; i >= 0; i--) { const s = this.slides[i]!; s.t -= dt; if (s.t <= 0) { s.t = 0.42; s.n--; const u = s.u + this.rng.range(-16, 18), x = L.centerX(u) + s.side * this.rng.range(24, 32) / Math.cos(L.heading(u)); this.rock(x, -u, this.rng.range(0.7, 1.35), -s.side * this.rng.range(7, 11), this.rng.range(-1, 2), 0.5); if (s.n <= 0) this.slides.splice(i, 1); } }
    for (const q of this.rollers) {
      if (!q.on) continue; q.px = q.x; q.py = q.y; q.pz = q.z; q.life -= dt; const e = 0.8, gx = (L.height(q.x + e, q.z) - L.height(q.x - e, q.z)) / (2 * e), gz = (L.height(q.x, q.z + e) - L.height(q.x, q.z - e)) / (2 * e), g = L.ground(q.x, q.z, q.y) + q.r; q.vy -= 20 * dt;
      if (q.y <= g + 0.05) { q.y = g; const vn = q.vx * gx + q.vz * gz; if (q.vy < vn - 4) { S.bus.emit('footstep', { species: 'rock', x: q.x, y: q.y, z: q.z, weight: clamp(q.r * 0.4, 0.2, 0.6) }); q.vy = vn + (vn - q.vy) * 0.28; } else q.vy = Math.max(q.vy, vn); q.vx -= gx * 14 * dt; q.vz -= gz * 14 * dt; const f = q.kind === 'pipe' ? 0.12 : 0.3; q.vx *= 1 - f * dt; q.vz *= 1 - f * dt; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; const sp = Math.hypot(q.vx, q.vz); q.spin += sp / q.r * dt; if (sp > 1) q.yaw = Math.atan2(q.vx, q.vz); if (sp < 0.7) q.life -= dt * 3; if (q.life < 0 || L.height(q.x, q.z) < -2) { q.on = false; continue; }
      if (Math.abs(q.y - c.y) < q.r + 1.6) { const half = q.kind === 'pipe' ? 2.4 : 0; for (let o = -half; o <= half; o += 1.2) { const k = car.bump(q.x + Math.cos(q.yaw) * o, q.z - Math.sin(q.yaw) * o, q.r * 0.9, q.vx, q.vz, 0.6); if (k > 5 && !q.hit) { q.hit = true; S.failHint = 'rock'; car.hurt(CONFIG.damage.rollingRock * clamp(k / 16, 0.4, 1.2), 'rock', wrap(Math.atan2(-(q.x - c.x), -(q.z - c.z)) - c.yaw), (q.x + c.x) / 2, c.y, (q.z + c.z) / 2, k); q.vx *= 0.4; q.vz *= 0.4; } if (half === 0) break; } }
    }
    for (const t of this.trees) {
      if (!t.on) continue; if (t.hold) { if (Math.abs(t.z - c.z) < 43) { t.hold = false; S.bus.emit('call', { species: 'tree', kind: 'creak', x: t.x, y: t.y + 3, z: t.z }); if (t.burning) S.bus.emit('lightning', { dist: 0, x: t.x, z: t.z, strike: true }); } else if (c.z < t.z - 20) this.drop(t); continue; } t.t += dt; if (t.t < t.warn) { t.angle = Math.sin(t.t * 13) * 0.012 * t.t; continue; } if (t.landed) { if (t.t > 60) this.drop(t); continue; }
      t.vel += (0.35 + Math.sin(Math.min(1.5, t.angle)) * 3.1) * dt; t.angle += t.vel * dt; const ex = t.x + Math.sin(t.dir) * t.len * Math.sin(t.angle), ez = t.z + Math.cos(t.dir) * t.len * Math.sin(t.angle), rest = Math.PI / 2 - Math.atan2(L.height(ex, ez) - t.y + t.r * 0.4, t.len) * 1;
      if (t.angle >= rest) {
        t.angle = rest; t.landed = true; S.bus.emit('treeBreak', { x: (t.x + ex) / 2, y: t.y + 0.5, z: (t.z + ez) / 2, h: t.len }); if (t.kind === 'giant') { const mx = t.x + Math.sin(t.dir) * t.len * 0.5, mz = t.z + Math.cos(t.dir) * t.len * 0.5; t.cols.push(L.hash.box(mx, mz, t.r * 0.9, t.len * 0.5, t.dir, t.y - 2, Math.max(L.height(mx, mz), t.y) + t.r * 2.1, 'log')); }
        const dx = c.x - t.x, dz = c.z - t.z, al = dx * Math.sin(t.dir) + dz * Math.cos(t.dir), la = Math.abs(dx * Math.cos(t.dir) - dz * Math.sin(t.dir)); if (al > 0 && al < t.len + 1 && la < t.r + 1.5) { S.failHint = 'tree'; car.hurt(t.kind === 'giant' ? 30 : 12, 'tree', 0, c.x, c.y + 1, c.z, 14); }
      }
    }
    // Live wires pulse; the bright phase is the dangerous one.
    for (const s of L.sparks) { if (Math.abs(s.z - c.z) > 60) continue; const ph = ((S.time + s.phase) % s.period) / s.period, live = ph < 0.55; if (!live) continue; if (Math.floor(S.tick / 7) !== Math.floor((S.tick - 1) / 7)) S.bus.emit('spark', { x: s.x, y: L.height(s.x, s.z) + 0.4, z: s.z }); if (Math.hypot(c.x - s.x, c.z - s.z) < s.r + 0.7 && c.y - 1.3 < L.height(s.x, s.z) + 1.2) { if (car.hurt(CONFIG.damage.spark, 'spark', wrap(Math.atan2(-(s.x - c.x), -(s.z - c.z)) - c.yaw), s.x, c.y - 0.5, s.z, 5)) car.meters.charge = Math.max(0, car.meters.charge - 15); } }
    for (const d of L.decks) {
      if (d.style === 'ramp') { const dist = Math.hypot(c.x - d.bx, c.z - d.bz); d.yb = d.ya + 2.3 + 2.1 * clamp((150 - dist) / 120, 0, 1); continue; } if (!d.collapse || Math.abs(d.az - c.z) > 60) continue; if (d.t >= 0) { const was = d.t; d.t += dt; if (Math.floor(was * 9) !== Math.floor(d.t * 9) && d.t < 1.4) S.bus.emit('wood', { x: (d.ax + d.bx) / 2, y: d.ya, z: (d.az + d.bz) / 2 }); if (d.t > 1.45 && !d.fallen) { d.fallen = true; S.bus.emit('treeBreak', { x: (d.ax + d.bx) / 2, y: d.ya, z: (d.az + d.bz) / 2, h: 4 }); } }
      else if (L.deckAt(c.x, c.z, c.y - 1) === d) d.t = 0; else if (S.rex.active && L.deckAt(S.rex.x, S.rex.z, S.rex.y + 0.5) === d) d.t = 0.8;
    }
  }
  /** Finds a real tree near a spot to topple, so set pieces use what is already there. */
  findTree(x: number, z: number, r: number): { c: Collider; p: Prop } | null { const L = this.sim.level; L.ensure(x, z, r + 6); const n = L.hash.query(x, z, r, this.near); let b: Collider | null = null, bd = 1e9; for (let i = 0; i < n; i++) { const c = this.near[i]!; if (!['giantA', 'giantB', 'dead'].includes(c.kind) || !c.ref) continue; const ld = L.laneDist(c.x, -c.z); if (ld < c.r || ld > 9) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; b = c; } } return b ? { c: b, p: b.ref as Prop } : null; }
}
