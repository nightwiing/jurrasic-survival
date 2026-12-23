import { clamp, damp, fwdX, fwdZ, moveTo, wrap } from '../core/math';
import { contact, measure, type Collider } from '../world/hash';
import type { Level } from '../world/level';
import { Gait, type GaitSpec } from './gait';
import { poseIn, type PoseIn } from './rig';
import type { Sim } from '../core/sim';

export type Species = 'rex' | 'raptor' | 'trike' | 'sauropod' | 'ptera' | 'ornithopod';
const near: Collider[] = [];
/** Shared body for every ground creature: motion, obstacle steering, gait and pose targets. */
export abstract class Actor {
  x = 0; y = 0; z = 0; yaw = 0; speed = 0; turn = 0; px = 0; py = 0; pz = 0; pyaw = 0; active = false; air = 0; radius = 1; t = 0; ghost = 0; avoidYaw = 0;
  readonly pose: PoseIn = poseIn(); readonly gait: Gait | null; readonly species: Species; protected sim: Sim; private slowT = 0; private lastG = 0; private anchX = 0; private anchZ = 0;
  constructor(sim: Sim, species: Species, gait: GaitSpec | null) { this.sim = sim; this.species = species; this.gait = gait ? new Gait(gait) : null; }
  get level(): Level { return this.sim.level; }
  ground = (x: number, z: number): number => this.level.ground(x, z, this.y + 1.5);
  spawn(x: number, z: number, yaw: number): void { this.active = true; this.x = this.px = this.anchX = x; this.z = this.pz = this.anchZ = z; this.y = this.py = this.lastG = this.level.ground(x, z); this.yaw = this.pyaw = yaw; this.speed = 0; this.turn = 0; this.air = 0; this.ghost = 0; this.slowT = 0; this.gait?.reset(x, z, yaw, this.ground); this.t = 0; }
  despawn(): void { this.active = false; }
  distCar(): number { const c = this.sim.car.cur; return Math.hypot(c.x - this.x, c.z - this.z); }
  angleTo(x: number, z: number): number { return wrap(Math.atan2(-(x - this.x), -(z - this.z)) - this.yaw); }
  protected begin(): void { this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw; }
  /** Turns and accelerates toward a heading, then plants feet. */
  protected move(dt: number, wantYaw: number, wantSpeed: number, accel: number, turnRate: number, clampTurn = true): void {
    const e = wrap(wantYaw - this.yaw), tr = clamp(e * 2.6, -turnRate, turnRate); this.turn = damp(this.turn, tr, 6, dt); this.yaw = wrap(this.yaw + this.turn * dt); this.speed = moveTo(this.speed, clampTurn ? wantSpeed * (1 - 0.35 * clamp(Math.abs(e) - 0.6, 0, 1)) : wantSpeed, accel * dt);
    this.x += fwdX(this.yaw) * this.speed * dt; this.z += fwdZ(this.yaw) * this.speed * dt;
  }
  protected settle(dt: number, airY = 0): void { this.air = airY; const g = this.level.ground(this.x, this.z, this.y + 1.5), dg = g - this.lastG; this.lastG = g; if (Math.abs(dg) < 0.9) this.y += dg; this.y = damp(this.y, g, 14, dt); if (Math.abs(this.y - g) > 3) this.y = g; this.gait?.step(dt, this.x, this.z, this.yaw, this.speed, this.ground, airY > 0.05); this.pose.speed = Math.abs(this.speed); this.pose.turn = this.turn; }
  /** Picks the clearest heading near `want`. `blocks` decides which colliders matter. */
  protected steerAround(want: number, look: number, r: number, blocks: (c: Collider) => boolean): number {
    if (this.ghost > 0) return want; const fx = fwdX(this.yaw), fz = fwdZ(this.yaw), n = this.level.hash.query(this.x + fx * look * 0.5, this.z + fz * look * 0.5, look * 0.62 + r, near); let any = false; for (let i = 0; i < n; i++) if (blocks(near[i]!)) { any = true; break; } if (!any) { this.avoidYaw = 0; return want; }
    let best = want, bs = -1e9; for (let k = -5; k <= 5; k++) { const h = want + k * 0.24, hx = fwdX(h), hz = fwdZ(h); let clear = look; for (let i = 0; i < n; i++) { const c = near[i]!; if (!blocks(c)) continue; for (let s = r; s < clear; s += Math.max(0.8, r * 0.7)) if (measure(c, this.x + hx * s, this.z + hz * s, r) < 0) { clear = s; break; } } const sc = clear / look * 3.2 - Math.abs(k) * 0.16 - Math.abs(k * 0.24 - this.avoidYaw) * 0.35; if (sc > bs) { bs = sc; best = h; this.avoidYaw = k * 0.24; } } return best;
  }
  /** Resolves overlap with solid colliders. Returns the collider hit hardest, if any. */
  protected resolve(r: number, blocks: (c: Collider) => boolean, onTouch?: (c: Collider) => void): Collider | null {
    const n = this.level.hash.query(this.x, this.z, r + 1, near); let hit: Collider | null = null; for (let i = 0; i < n; i++) { const c = near[i]!; if (c.dead || measure(c, this.x, this.z, r) >= 0) continue; const nx = contact.nx, nz = contact.nz, g = Math.max(contact.gap, -0.35); if (!blocks(c)) { onTouch?.(c); continue; } if (this.ghost > 0) continue; this.x -= nx * g; this.z -= nz * g; hit = c; } return hit;
  }
  /** Frees anything that has stopped making progress. */
  protected unstick(dt: number, trying: boolean): void { this.ghost = Math.max(0, this.ghost - dt); if (Math.hypot(this.x - this.anchX, this.z - this.anchZ) > 1.6 || !trying) { this.anchX = this.x; this.anchZ = this.z; this.slowT = 0; } else { this.slowT += dt; if (this.slowT > 0.6) { this.ghost = 1.2; this.slowT = 0; } } }
  /** A point to run toward that follows the lanes when the goal is far along the route. */
  protected route(gx: number, gz: number, ahead: number): number { const L = this.level, u = -this.z, gu = -gz, du = gu - u; if (Math.abs(du) < ahead * 1.15) return Math.atan2(-(gx - this.x), -(gz - this.z)); const tu = u + Math.sign(du) * ahead, l = L.nearestLane(this.x + (gx - this.x) * 0.3, tu), tx = L.laneX(l, tu); return Math.atan2(-(tx - this.x), tu - u); }
  abstract step(dt: number): void;
}
