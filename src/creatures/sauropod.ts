import { CONFIG } from '../config';
import { clamp, fwdX, fwdZ, wrap } from '../core/math';
import { Actor } from './actor';
import { SAUROPOD } from './species/sauropod';
import type { Sim } from '../core/sim';
const C = CONFIG.sauropod;
/** Weather with legs. Only dangerous where the feet come down. */
export class Sauropod extends Actor {
  panic = 0; dir = 0; scored = false; part = 0; private pan = 0; private inside = false;
  constructor(sim: Sim) { super(sim, 'sauropod', SAUROPOD.gait); this.radius = 2.4; this.gait!.onContact = (_i, x, y, z) => { sim.bus.emit('footstep', { species: 'sauropod', x, y, z, weight: 0.9 }); const c = sim.car.cur; if (Math.hypot(c.x - x, c.z - z) < C.footRadius + 1.1 && c.y - y < 3) { sim.failHint = 'stomp'; sim.car.hurt(CONFIG.damage.sauropod, 'stomp', wrap(Math.atan2(-(x - c.x), -(z - c.z)) - c.yaw), c.x, c.y + 1, c.z, 12); } }; }
  go(dir: number): void { this.dir = dir; this.scored = false; this.panic = 0; this.pan = 0; this.part = 0; }
  step(dt: number): void {
    if (!this.active) return; this.begin(); this.t += dt; const S = this.sim, car = S.car, c = car.cur; this.pan += (this.panic - this.pan) * dt * 1.3; this.part = Math.max(0, this.part - dt); const sp = C.walk + (C.panic - C.walk) * this.pan + (this.part > 0 ? 2.6 : 0); this.move(dt, this.dir + (this.part > 0 ? 0.35 * Math.sign(wrap(this.dir - c.yaw)) : 0), sp, 2.4, 0.35); const P = this.pose; P.lookYaw = clamp(Math.sin(this.t * 0.35) * 0.7 + this.pan * 0.3, -1, 1); P.headDrop = this.pan > 0.4 ? -0.35 : 0.25 * Math.sin(this.t * 0.23); P.jaw = this.pan > 0.4 ? 0.5 : 0.06; P.excite = this.pan * 0.4; this.settle(dt);
    for (const f of this.gait!.feet) if (f.down) { const k = car.bump(f.x, f.z, 0.75, 0, 0, 1); if (k > 5) car.hurt(Math.min(20, k * 1.1), 'crash', wrap(Math.atan2(-(f.x - c.x), -(f.z - c.z)) - c.yaw), c.x, c.y, c.z, k); }
    // Driving between the legs: enter the rectangle under the belly and leave it alive.
    const dx = c.x - this.x, dz = c.z - this.z, al = dx * fwdX(this.yaw) + dz * fwdZ(this.yaw), la = dx * fwdZ(this.yaw) - dz * fwdX(this.yaw), now = Math.abs(al) < 2.6 && Math.abs(la) < 1.7; if (now) this.inside = true; else if (this.inside && (Math.abs(la) > 2.6 || Math.abs(al) > 4)) { this.inside = false; if (!this.scored && car.meters.invuln <= 0) { this.scored = true; S.stunt('under'); } }
    if (-c.z > -this.z + 110 || Math.abs(this.x - this.level.centerX(-this.z)) > 115) this.active = false;
  }
}
