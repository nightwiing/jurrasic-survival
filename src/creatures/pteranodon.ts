import { CONFIG } from '../config';
import { clamp, damp, lerp, sstep, wrap } from '../core/math';
import { Actor } from './actor';
import type { Sim } from '../core/sim';
const C = CONFIG.ptera;
/** Circles above the ridge, then dives along a line the player can see and leave. */
export class Ptera extends Actor {
  state: 'circle' | 'warn' | 'dive' | 'climb' | 'leave' = 'circle'; cool = 3; ax = 0; ay = 0; az = 0; bx = 0; by = 0; bz = 0; dives = 0; private a = 0; private hit = false; pitch = 0; roll = 0;
  constructor(sim: Sim, i: number) { super(sim, 'ptera', null); this.a = i * 2.1; this.radius = 1; }
  enter(i: number): void { const c = this.sim.car.cur; this.spawn(c.x + 40 * (i % 2 ? 1 : -1), c.z - 60, 0); this.y = this.py = c.y + C.height; this.state = 'circle'; this.cool = 2.5 + i * 2.6; this.dives = 0; this.a = i * 2.1; }
  step(dt: number): void {
    if (!this.active) return; this.begin(); this.t += dt; this.cool -= dt; const S = this.sim, car = S.car, c = car.cur, P = this.pose; P.flap = 0.5; P.wing = 1; P.jaw = 0.1; P.pitch = this.pitch; P.roll = this.roll; const sx = this.x, sy = this.y, sz = this.z;
    if (this.state === 'circle') { this.a += dt * 0.6; const R = 24, gx = c.x + Math.cos(this.a) * R + car.vx * 1.2, gz = c.z + Math.sin(this.a) * R + car.vz * 1.6 - 14; this.fly(dt, gx, c.y + C.height + Math.sin(this.a * 2) * 3, gz, 1.5); if (this.cool <= 0 && S.director.quiet <= 0) { this.state = 'warn'; this.t = 0; const T = C.warn + 1.15, u = -c.z - car.vz * T * 0.8, L = this.level, l = L.nearestLane(c.x, u); this.bx = lerp(c.x + car.vx * T * 0.8, L.laneX(l, u) + clamp(c.x - L.laneX(l, -c.z), -4, 4), 0.6); this.bz = -u; this.by = L.ground(this.bx, this.bz) + 1.2; const s = this.x > this.bx ? 1 : -1; this.ax = this.bx + s * 22; this.az = this.bz - 26; this.ay = this.by + 27; this.hit = false; S.bus.emit('call', { species: 'ptera', kind: 'dive', x: this.x, y: this.y, z: this.z }); } }
    else if (this.state === 'warn') { this.fly(dt, this.ax, this.ay, this.az, 3.2); if (this.t > C.warn) { this.state = 'dive'; this.t = 0; this.x = damp(this.x, this.ax, 20, dt); } }
    else if (this.state === 'dive') { P.flap = 0; P.wing = 0.25; P.jaw = 0.8; const dx = this.bx - this.ax, dy = this.by - this.ay, dz = this.bz - this.az, L = Math.hypot(dx, dy, dz), T = L / C.dive, k = this.t / T, e = 1 - Math.exp(-9 * dt), q = Math.min(1.5, k); const ty = q < 0.86 ? this.ay + dy * q : lerp(this.by + 27 * 0.14, this.by + 0.4, sstep(0.86, 1, q)) + sstep(1, 1.5, q) * 13; this.x += (this.ax + dx * q - this.x) * e; this.y += (ty - this.y) * e; this.z += (this.az + dz * q - this.z) * e; if (!this.hit && Math.hypot(this.x - c.x, this.y - c.y - 0.5, this.z - c.z) < C.hitRadius) { this.hit = true; S.failHint = 'ptera'; car.hurt(CONFIG.damage.ptera, 'ptera', wrap(Math.atan2(-dx, -dz) + Math.PI - c.yaw), this.x, c.y + 1, this.z, 10); car.yawRate += Math.sign(dx) * 0.9; } if (k > 0.98 && k - dt / T <= 0.98) S.hazards.rock(this.bx + (dx > 0 ? -3 : 3), this.bz - 6, 0.8, Math.sign(dx) * 2.5, 5); if (k > 1.5) { this.state = 'climb'; this.t = 0; this.dives++; } }
    else if (this.state === 'climb') { P.flap = 1.2; this.fly(dt, c.x + Math.cos(this.a) * 30, c.y + C.height, c.z - 30, 1.3); if (this.t > 2.6) { this.state = this.dives >= 3 ? 'leave' : 'circle'; this.t = 0; this.cool = C.cooldown; } }
    else { P.flap = 1; this.fly(dt, this.x + 60, this.y + 30, this.z + 40, 0.5); if (this.t > 5) this.active = false; }
    const vx = (this.x - sx) / dt, vy = (this.y - sy) / dt, vz = (this.z - sz) / dt, h = Math.hypot(vx, vz); if (h > 1) { const w = Math.atan2(-vx, -vz), e = wrap(w - this.yaw); this.yaw = wrap(this.yaw + clamp(e, -3 * dt, 3 * dt)); this.roll = damp(this.roll, clamp(e * 1.4, -0.9, 0.9), 3, dt); } this.pitch = damp(this.pitch, Math.atan2(vy, Math.max(3, h)), 5, dt); this.speed = h; P.speed = 0; P.turn = 0; P.lookYaw = 0;
  }
  private fly(dt: number, x: number, y: number, z: number, k: number): void { const m = 34 * dt, e = 1 - Math.exp(-k * dt); this.x += clamp((x - this.x) * e, -m, m); this.y += clamp((y - this.y) * e, -m * 0.7, m * 0.7); this.z += clamp((z - this.z) * e, -m, m); }
}
