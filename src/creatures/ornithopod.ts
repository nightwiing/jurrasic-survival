import { CONFIG } from '../config';
import { clamp, wrap } from '../core/math';
import { Actor } from './actor';
import { ORNITHOPOD } from './species/ornithopod';
import type { Collider } from '../world/hash';
import type { Sim } from '../core/sim';
const C = CONFIG.ornithopod, solid = (c: Collider): boolean => c.r > 0.3 && c.kind !== 'log';
/** Harmless. They graze, call, freeze when a predator is near, then bolt across the path. */
export class Ornithopod extends Actor {
  state: 'graze' | 'alert' | 'bolt' = 'graze'; dir = 0; hushed = false; private bumped = false; private callT = 0; private off = 0;
  constructor(sim: Sim, i: number) { super(sim, 'ornithopod', ORNITHOPOD.gait); this.off = i * 0.37; this.radius = 0.35; }
  put(x: number, z: number, dir: number): void { this.spawn(x, z, dir + Math.sin(this.off * 9) * 1.5); this.dir = dir; this.state = 'graze'; this.bumped = false; this.callT = this.off; this.hushed = false; }
  startle(): void { if (this.active && this.state !== 'bolt') { this.state = 'bolt'; this.t = -this.off * 0.35; } }
  step(dt: number): void {
    if (!this.active) return; this.begin(); this.t += dt; const S = this.sim, c = S.car.cur, d = this.distCar(), P = this.pose; P.headDrop = 0; P.crouch = 0; P.lookYaw = 0; P.jaw = 0; const pred = S.predatorDist(this.x, this.z); this.hushed = pred < C.silence;
    if (this.state === 'graze') { P.headDrop = 0.7 + 0.3 * Math.sin(this.t * 2 + this.off * 7); this.move(dt, this.dir + Math.sin(this.t * 0.4 + this.off * 8) * 2, 0.5, 2, 1.2); if (this.hushed || d < C.bolt + 14) { this.state = 'alert'; this.t = 0; } this.callT -= dt; if (this.callT <= 0 && !this.hushed) { this.callT = 1.2 + this.off * 2; S.bus.emit('call', { species: 'ornithopod', kind: 'chirp', x: this.x, y: this.y + 1, z: this.z }); } }
    else if (this.state === 'alert') { P.lookYaw = clamp(this.angleTo(c.x, c.z), -1.2, 1.2); P.headDrop = -0.3; this.move(dt, this.yaw, 0, 6, 1); if (d < C.bolt || pred < 26) this.startle(); }
    else { P.headDrop = 0.15; P.jaw = 0.4; if (this.t > 0) this.move(dt, this.steerAround(this.dir + Math.sin(this.t * 2.4 + this.off * 6) * 0.3, 5, 0.4, solid), C.run, 26, 4.5); if (this.t - dt <= 0 && this.t > 0 && this.off < 0.8) S.bus.emit('call', { species: 'ornithopod', kind: 'alarm', x: this.x, y: this.y + 1, z: this.z }); if (this.t > 6 && d > 24 || this.t > 9) this.active = false; }
    this.resolve(0.35, solid); this.unstick(dt, this.speed > 3); this.settle(dt); const k = S.car.bump(this.x, this.z, 0.2, 0, 0, 0.1); if (k > 5 && !this.bumped) { this.bumped = true; this.startle(); S.car.hurt(3, 'debris', wrap(Math.atan2(-(this.x - c.x), -(this.z - c.z)) - c.yaw), this.x, c.y, this.z, k); this.x += Math.cos(c.yaw) * 1.2; } if (-c.z > -this.z + 60) this.active = false;
  }
}
