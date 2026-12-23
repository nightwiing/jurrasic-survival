import { CONFIG } from '../config';
import { clamp, fwdX, fwdZ, wrap } from '../core/math';
import type { Collider } from '../world/hash';
import { Actor } from './actor';
import { RAPTOR } from './species/raptor';
import type { Sim } from '../core/sim';
const C = CONFIG.raptor, hard = (c: Collider): boolean => c.r > 0.3 && c.kind !== 'lantern' && c.kind !== 'sapling' && c.y1 - c.y0 > 1.7 && c.kind !== 'log';
export type RaptorState = 'wait' | 'run' | 'leap' | 'flee' | 'tumble';
/** One pack member. The pack assigns sides so they flank in pairs. */
export class Raptor extends Actor {
  state: RaptorState = 'wait'; side = 1; slot = 0; cool = 2; shakes = 0; hits = 0; private hitDone = false; private yawT = 0; private seed = 0;
  constructor(sim: Sim, i: number) { super(sim, 'raptor', RAPTOR.gait); this.radius = 0.5; this.seed = i * 1.7; this.gait!.onContact = (_n, x, y, z) => { if (this.distCar() < 26) sim.bus.emit('footstep', { species: 'raptor', x, y, z, weight: 0.2 }); }; }
  engage(side: number, slot: number, delay: number): void { this.side = side; this.slot = slot; this.state = 'wait'; this.t = -delay; this.cool = 1.4 + slot * 0.9 + delay; this.shakes = 0; this.hits = 0; }
  scatter(x: number, z: number): void { if (!this.active || this.state === 'flee') return; this.state = 'flee'; this.t = 0; this.yaw = wrap(Math.atan2(x - this.x, z - this.z)); this.call('yelp'); }
  call(kind: string): void { this.sim.bus.emit('call', { species: 'raptor', kind, x: this.x, y: this.y + 1, z: this.z }); }
  step(dt: number): void {
    if (!this.active) return; this.begin(); this.t += dt; this.cool -= dt; const S = this.sim, car = S.car, c = car.cur, d = this.distCar(), P = this.pose, fx = fwdX(c.yaw), fz = fwdZ(c.yaw), rx = -fz, rz = fx; P.jaw = 0.1; P.headDrop = 0.1; P.crouch = 0; P.excite = 0; let look = this.angleTo(c.x, c.z), air = 0;
    if (this.state === 'wait') { P.crouch = 0.7; P.headDrop = 0.4; this.move(dt, Math.atan2(-(c.x - this.x), -(c.z - this.z)), 0, 10, 3); if (this.t > 0) { this.state = 'run'; this.t = 0; } }
    else if (this.state === 'run') {
      const back = 1.5 + this.slot * 3.2 - (this.cool < 0.8 ? 2.2 : 0), out = this.cool < 0.9 ? 3.4 : 5.4 + this.slot * 1.3 + Math.sin(this.t * 1.3 + this.seed) * 1.1, gx = c.x + rx * this.side * out - fx * back + car.vx * 0.22, gz = c.z + rz * this.side * out - fz * back + car.vz * 0.22, gd = Math.hypot(gx - this.x, gz - this.z), top = C.speed * (this.level.zoneAt(-this.z).kind === 'ridge' ? 0.9 : 1), want = d > 45 ? this.route(gx, gz, 12) : gd > 2.5 ? Math.atan2(-(gx - this.x), -(gz - this.z)) : c.yaw;
      this.move(dt, this.steerAround(want, 7, 0.6, hard), clamp(gd < 7 ? Math.max(2, Math.abs(car.speed)) + (gd - 2) * 1.5 : top, 0, top), C.accel, C.turnRate); P.jaw = 0.25 + 0.2 * Math.sin(this.t * 6 + this.seed);
      if (this.cool <= 0 && d < C.leapRange && d > 1.8) { this.state = 'leap'; this.t = 0; this.hitDone = false; this.call('attack'); }
      // Sharp swerves throw them off.
      if (d < 7.5 && Math.abs(car.yawRate) > C.shakeYaw && car.speed > 9) { this.yawT += dt; if (this.yawT > C.shakeTime) this.shaken(); } else this.yawT = Math.max(0, this.yawT - dt);
      if (this.t > 9 && d > C.giveUp + 24 || this.t > 34) { this.state = 'flee'; this.t = 0; }
    } else if (this.state === 'leap') {
      const k = this.t / C.leapTime, tx = c.x + rx * this.side * 1.75 + car.vx * (1 - k) * C.leapTime, tz = c.z + rz * this.side * 1.75 + car.vz * (1 - k) * C.leapTime, e = clamp(dt / Math.max(dt, C.leapTime - this.t + dt), 0, 1); const ox = this.x, oz = this.z; this.x += clamp((tx - this.x) * e, -30 * dt, 30 * dt); this.z += clamp((tz - this.z) * e, -30 * dt, 30 * dt); this.speed = Math.hypot(this.x - ox, this.z - oz) / dt; this.yaw = wrap(this.yaw + clamp(wrap(Math.atan2(-(c.x - this.x), -(c.z - this.z)) - this.yaw), -6 * dt, 6 * dt)); air = Math.sin(clamp(k, 0, 1) * Math.PI) * 1.5; P.jaw = 1; P.crouch = 0;
      if (Math.abs(car.yawRate) > C.shakeYaw * 0.9 && car.speed > 8 && k > 0.35 && !this.hitDone) { this.shaken(); }
      else if (k >= 1 && !this.hitDone) { this.hitDone = true; if (this.distCar() < 3.1) { this.hits++; car.hurt(CONFIG.damage.raptor, 'raptor', -this.side * Math.PI / 2, this.x, c.y, this.z, 6); car.yawRate -= this.side * 0.5; } this.cool = C.cooldown + this.slot * 0.6; this.state = this.hits >= C.hits ? 'flee' : 'run'; this.t = 0; this.speed = Math.max(4, this.speed * 0.7); }
    } else if (this.state === 'tumble') { P.crouch = 1; P.jaw = 0.8; P.excite = 1; this.move(dt, this.yaw + 0.8, Math.max(0, 9 - this.t * 12), 20, 5); if (this.t > 1) { this.state = this.shakes >= 2 ? 'flee' : 'run'; this.t = 0; this.cool = 3.2; } }
    else { look = 0; const u = -this.z, out = this.level.centerX(u), away = Math.atan2(-(this.x - out || this.side), 0.8); this.move(dt, this.steerAround(this.t < 1.2 ? this.yaw : away, 7, 0.6, hard), C.speed * 0.9, C.accel, C.turnRate); if (this.t > 5 && (d > 30 || this.t > 8)) this.active = false; }
    P.lookYaw = clamp(look, -1.2, 1.2); const hit = this.state === 'leap' ? null : this.resolve(0.55, hard); if (hit && this.speed > 14 && this.state === 'run' && d < 10 && Math.abs(this.angleTo(hit.x, hit.z)) < 0.6) this.shaken(); this.unstick(dt, this.speed > 3 && this.state !== 'wait'); this.settle(dt, air); this.y += 0; this.air = air;
    if (this.state !== 'leap') { const k = car.bump(this.x, this.z, 0.35, fwdX(this.yaw) * this.speed, fwdZ(this.yaw) * this.speed, 0.12); if (k > C.swipeSpeed && this.state === 'run') this.shaken(); }
  }
  private shaken(): void { this.yawT = 0; this.shakes++; this.state = 'tumble'; this.t = 0; this.call('yelp'); this.sim.stunt('raptor'); }
}
export class RaptorPack {
  readonly all: Raptor[]; private sim: Sim; private callT = 0;
  constructor(sim: Sim) { this.sim = sim; this.all = Array.from({ length: C.packMax }, (_, i) => new Raptor(sim, i)); }
  get count(): number { let n = 0; for (const r of this.all) if (r.active && r.state !== 'flee') n++; return n; }
  spawn(n: number, side: number): void { const c = this.sim.car.cur, L = this.sim.level; for (let i = 0; i < n; i++) { const r = this.all[i]!, u = -c.z + (i < 2 ? 34 : -16) + i * 4, s = i % 2 ? -side : side, lane = L.nearestLane(c.x, u), cos = Math.cos(L.heading(u)), x = L.laneX(lane, u) + s * (Math.min(lane.halfW, 8) + 7 + i) / cos; r.spawn(x, -u, Math.atan2(-(c.x - x), -(c.z + u))); r.engage(s, i >> 1, C.engageDelay + i * 0.45); } this.callT = 0; this.sim.bus.emit('call', { species: 'raptor', kind: 'call', x: c.x + side * 25, y: c.y + 2, z: c.z - 20 }); }
  scatter(x: number, z: number, r: number): void { for (const q of this.all) if (q.active && Math.hypot(q.x - x, q.z - z) < r) q.scatter(x, z); }
  clear(): void { for (const r of this.all) r.active = false; }
  step(dt: number): void { this.callT += dt; if (this.count && this.callT > 3.4) { this.callT = 0; const r = this.all.find((q) => q.active && q.state === 'run'); r?.call('call'); } for (const r of this.all) r.step(dt); }
}
