import { CONFIG } from '../config';
import { clamp, fwdX, fwdZ, wrap } from '../core/math';
import type { Collider } from '../world/hash';
import { Actor } from './actor';
import { TRIKE } from './species/triceratops';
import type { Sim } from '../core/sim';
const C = CONFIG.trike, big = (c: Collider): boolean => ['giantA', 'giantB', 'boulder', 'crag', 'container', 'containerHigh', 'shack'].includes(c.kind);
/** Territorial guard. Paws, then commits to a straight line that can be turned against anything in the way. */
export class Trike extends Actor {
  state: 'graze' | 'warn' | 'paw' | 'charge' | 'rest' | 'dazed' = 'graze'; private hx = 0; private hz = 0; private dir = 0; private hitCar = false; private hitRex = false; charges = 0;
  constructor(sim: Sim) { super(sim, 'trike', TRIKE.gait); this.radius = C.radius; this.gait!.onContact = (_i, x, y, z) => sim.bus.emit('footstep', { species: 'trike', x, y, z, weight: 0.3 + 0.3 * clamp(this.speed / 16, 0, 1) }); }
  override spawn(x: number, z: number, yaw: number): void { super.spawn(x, z, yaw); this.hx = x; this.hz = z; this.state = 'graze'; this.charges = 0; }
  private go(s: Trike['state']): void { this.state = s; this.t = 0; }
  step(dt: number): void {
    if (!this.active) return; this.begin(); this.t += dt; const S = this.sim, car = S.car, c = car.cur, d = this.distCar(), P = this.pose, rx = S.rex; P.headDrop = 0; P.crouch = 0; P.jaw = 0; P.excite = 0; const rexNear = rx.active && Math.hypot(rx.x - this.x, rx.z - this.z) < 30, tx = rexNear && d > 26 ? rx.x : c.x, tz = rexNear && d > 26 ? rx.z : c.z; let look = this.angleTo(tx, tz);
    switch (this.state) {
      case 'graze': P.headDrop = 0.5; look = 0; this.move(dt, Math.atan2(-(this.hx + Math.sin(this.t * 0.3) * 5 - this.x), -(this.hz - this.z)), C.walk * 0.5, 2, 0.4); if (d < C.range + 22 || rexNear) this.go('warn'); break;
      case 'warn': this.move(dt, Math.atan2(-(tx - this.x), -(tz - this.z)), 0, 6, 1.4); P.headDrop = -0.1; if (this.t - dt <= 0 || this.t < dt * 1.5) S.bus.emit('call', { species: 'trike', kind: 'warn', x: this.x, y: this.y + 2, z: this.z }); if (d < C.range && this.t > 0.7 && Math.abs(look) < 0.5) this.go('paw'); else if (d > C.range + 40) this.go('graze'); break;
      case 'paw': this.move(dt, Math.atan2(-(tx + (tx === c.x ? car.vx * 0.8 : 0) - this.x), -(tz + (tx === c.x ? car.vz * 0.8 : 0) - this.z)), 0, 6, 1.5); P.headDrop = 0.75 + 0.25 * Math.sin(this.t * 9); P.crouch = 0.3 + 0.3 * Math.sin(this.t * 9); P.excite = 0.5; if (Math.floor(this.t * 2.6) !== Math.floor((this.t - dt) * 2.6)) S.bus.emit('call', { species: 'trike', kind: 'paw', x: this.x, y: this.y, z: this.z }); if (this.t > C.paw) { this.dir = this.yaw; this.hitCar = this.hitRex = false; this.charges++; this.go('charge'); } break;
      case 'charge': { P.headDrop = 0.7; this.move(dt, this.dir, C.charge, 22, C.turnRate, false); if (!this.hitRex && rx.active && Math.hypot(rx.x - this.x, rx.z - this.z) < 4.4) { this.hitRex = true; rx.stun(C.stunRex); rx.x += fwdX(this.yaw) * 1.5; rx.z += fwdZ(this.yaw) * 1.5; S.stunt('bait'); this.go('rest'); } const hit = this.resolve(1.7, big, (q) => S.smash(q, this.speed, this.x, this.z)); if (hit) { S.bus.emit('treeBreak', { x: this.x, y: this.y + 1, z: this.z, h: 0 }); this.go('dazed'); } if (this.t > C.chargeTime) this.go('rest'); break; }
      case 'rest': this.move(dt, this.yaw, 0, 13, 0.4); P.headDrop = 0.3; P.breath = 3; if (this.t > C.rest) this.go(d < 70 ? 'warn' : 'graze'); break;
      case 'dazed': this.move(dt, this.yaw, 0, 40, 0); P.headDrop = 0.9; P.crouch = 0.8; if (this.t > C.rest * 1.4) this.go('warn'); break;
    }
    P.lookYaw = clamp(look, -0.7, 0.7); if (this.state !== 'charge') this.resolve(1.6, big); this.settle(dt);
    for (const o of [1.6, -0.6]) { const k = car.bump(this.x + fwdX(this.yaw) * o, this.z + fwdZ(this.yaw) * o, 1.25, fwdX(this.yaw) * this.speed, fwdZ(this.yaw) * this.speed, 0.95); if (k > 7 && !this.hitCar && (this.state === 'charge' || k > 11)) { this.hitCar = true; const a = wrap(Math.atan2(-(this.x - c.x), -(this.z - c.z)) - c.yaw); car.hurt(this.state === 'charge' ? CONFIG.damage.trike : 14, 'trike', a, c.x, c.y, c.z, k); car.vy += 4; S.failHint = 'trike'; } }
    if (this.t > 0.1 && -c.z > -this.z + 95) this.active = false;
  }
}
