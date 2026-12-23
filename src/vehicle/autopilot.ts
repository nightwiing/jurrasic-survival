import { CONFIG } from '../config';
import { clamp, wrap } from '../core/math';
import { measure, type Collider } from '../world/hash';
import type { Lane, Level } from '../world/level';
import type { DriveInput, Tumbler } from './tumbler';
import type { Sim } from '../core/sim';

/**
 * A small dynamic-window driver used by tests, the title screen and ?debug=1.
 * It rolls out a few steering choices and picks the clearest; it senses colliders like a player would see them.
 */
export class Autopilot {
  readonly input: DriveInput = { throttle: 1, steer: 0, boost: false, handbrake: false };
  /** Prefer a fork when one is open. */ preferFork = false;
  /** 0..1 pace. */ cruise = 1; useBoost = false; recoveries = 0;
  private near: Collider[] = []; private reverse = 0; private slow = 0; private think = 0; private steer = 0; private brake = 0; private clear = 5; private revSteer = 1;
  private commit: Lane | null = null; private best = -99; private bestT = 0; private lost = 0;
  private mov = Array.from({ length: 40 }, () => ({ x: 0, z: 0, r: 0, vx: 0, vz: 0 })); private mn = 0;
  private see(x: number, z: number, r: number, vx = 0, vz = 0): void { const o = this.mov[this.mn]; if (!o) return; this.mn++; o.x = x; o.z = z; o.r = r; o.vx = vx; o.vz = vz; }
  pickLane(L: Level, x: number, u: number): Lane {
    const main = L.lanes[0]!, ls = L.lanesAt(u + 16); if (this.lost > 0) { this.commit = null; return main; }
    if (this.commit && this.commit.id !== 0 && u + 10 < this.commit.u1 && u > this.commit.u0 - 20) return this.commit;
    this.commit = null;
    if (this.preferFork) { for (const l of ls) if (l.id !== 0 && u + 16 > l.u0 && u < l.u0 + 40) { if (!this.commit || Math.abs(L.laneX(l, u) - x) < Math.abs(L.laneX(this.commit, u) - x)) this.commit = l; } }
    const n = L.nearestLane(x, u);
    if (!this.commit && n.id !== 0 && Math.abs(x - L.laneX(main, u)) * Math.cos(L.heading(u)) > 12) this.commit = n;
    return this.commit ?? main;
  }
  private rollout(L: Level, v: Tumbler, lane: Lane, n: number, k: number, slow: boolean): number {
    const c = v.cur, V = CONFIG.vehicle; let x = c.x, z = c.z, yaw = c.yaw, w = v.yawRate, sp = Math.max(4, v.speed), clear = 2.2, hit = 9;
    const dt = 0.1, hold = 6, N = slow ? 15 : 17;
    for (let i = 1; i <= N; i++) {
      const u = -z, lim = Math.min(V.yawRateLow, V.lateralAccel * 0.92 / Math.max(1, sp));
      let st = k;
      if (i > hold) { const e = wrap(L.laneYaw(lane, u + 6) - yaw); st = clamp(e * 2.4, -1, 1); }
      w += (st * lim - w) * 0.5; yaw = wrap(yaw + w * dt); if (slow) sp = Math.max(6, sp - 12 * dt);
      x -= Math.sin(yaw) * sp * dt; z -= Math.cos(yaw) * sp * dt;
      for (let q = 0; q < n; q++) { const col = this.near[q]!; if (col.y1 < c.y - 0.9 || col.y0 > c.y + 2.5) continue; const g = measure(col, x, z, 1.95); if (g < clear) clear = g; if (g < 0 && i * dt < hit) hit = i * dt; }
      for (let q = 0; q < this.mn; q++) { const o = this.mov[q]!, g = Math.hypot(o.x + o.vx * i * dt - x, o.z + o.vz * i * dt - z) - o.r - 1.9; if (g < clear) clear = g; if (g < 0 && i * dt < hit) hit = i * dt; }
      if (hit < 9) break;
    }
    const u = -z, cos = Math.cos(L.heading(u)), hw = Math.min(lane.halfW, L.zoneAt(u).kind === 'bamboo' ? 4.8 : 7.5), off = Math.abs(x - L.laneX(lane, u)) * cos;
    return (hit < 9 ? -60 + hit * 22 : Math.min(clear, 1.3) * 7) - off * 0.5 - Math.max(0, off - hw + 1.6) * 4 - Math.abs(k - this.steer) * 1.4 - Math.abs(k) * 0.6 - (slow ? 5 : 0);
  }
  update(dt: number, v: Tumbler, L: Level): DriveInput {
    const c = v.cur, u = -c.z, I = this.input; I.handbrake = false; I.boost = false;
    this.think -= dt; this.lost -= dt; if (u > this.best + 1 || u < this.best - 60) { this.best = u; this.bestT = 0; } else if ((this.bestT += dt) > 7) { this.bestT = 0; this.lost = 6; }
    if (this.think <= 0) {
      this.think = 0.066;
      const lane = this.pickLane(L, c.x, u), R = 14 + Math.max(0, v.speed) * 0.95, n = L.hash.query(c.x - Math.sin(c.yaw) * R * 0.75, c.z - Math.cos(c.yaw) * R * 0.75, R, this.near);
      let bs = -1e9, bk = 0, slow = false;
      for (let m = 0; m < 2; m++) { for (let i = -5; i <= 5; i++) { const k = i / 5, s = this.rollout(L, v, lane, n, k, m === 1); if (s > bs) { bs = s; bk = k; slow = m === 1; } } if (bs > 2) break; }
      this.steer = bk; this.brake = slow ? 1 : 0; this.clear = bs;
    }
    I.steer = this.steer;
    const cap = CONFIG.vehicle.boostSpeed * this.cruise;
    I.throttle = this.brake && v.speed > 7 ? -0.8 : v.speed > cap ? 0 : 1;
    I.boost = this.useBoost && this.clear > 6 && Math.abs(this.steer) < 0.3 && v.meters.charge > 35;
    if (Math.abs(v.speed) < 1.5) this.slow += dt; else this.slow = Math.max(0, this.slow - dt);
    if (this.slow > 0.6 && this.reverse <= 0) { this.reverse = 1.5; this.slow = 0; const e = wrap(L.laneYaw(L.nearestLane(c.x, u), u) - c.yaw); this.revSteer = Math.abs(e) > 0.3 ? Math.sign(e) : -this.revSteer; }
    if (this.reverse > 0) { this.reverse -= dt; I.throttle = -1; I.steer = this.revSteer * 0.5; }
    if (v.canRecover) { v.recover(); this.recoveries++; this.slow = 0; this.reverse = 0; this.commit = null; }
    return I;
  }
  /** Adds simple evasive play on top of lane driving: dodge lunges, shake raptors, throw flares. */
  drive(dt: number, S: Sim): DriveInput {
    this.mn = 0; const cc = S.car.cur, nearby = (x: number, z: number) => Math.abs(x - cc.x) < 45 && Math.abs(z - cc.z) < 45;
    for (const h of S.herd) if (h.active && nearby(h.x, h.z)) for (const f of h.gait!.feet) this.see(f.x, f.z, 1.7);
    if (S.trike.active && nearby(S.trike.x, S.trike.z)) { const t = S.trike, k = t.state === 'charge' ? 1 : 0; this.see(t.x, t.z, 2.4, -Math.sin(t.yaw) * t.speed * k, -Math.cos(t.yaw) * t.speed * k); }
    for (const q of S.hazards.rollers) if (q.on && nearby(q.x, q.z)) this.see(q.x, q.z, q.r + 0.4, q.vx, q.vz);
    for (const q of S.level.sparks) if (nearby(q.x, q.z)) this.see(q.x, q.z, q.r - 0.8);
    for (const q of S.pteras) if (q.active && (q.state === 'warn' || q.state === 'dive')) this.see(q.bx, q.bz, 2);
    const I = this.update(dt, S.car, S.level), v = S.car, r = S.rex, d = r.active ? r.distCar() : 1e9;
    if (this.reverse > 0) return I;
    if (r.active && r.state === 'lunge' && r.lungePhase === 'go' && d < 22) { const a = r.angleTo(v.cur.x, v.cur.z); I.steer = clamp(I.steer * 0.4 + (a >= 0 ? 0.8 : -0.8), -1, 1); I.boost = v.meters.charge > 5; I.throttle = 1; }
    else if (r.active && d < 24 && (r.state === 'chase' || r.state === 'lunge')) { I.boost = v.meters.charge > 8 && this.clear > 3; if (S.flares > 0 && d < 15 && S.time - this.lastFlare > 7) { this.lastFlare = S.time; S.throwFlare(); } }
    for (const q of S.pack.all) if (q.active && q.state === 'leap' && this.clear > 1) { I.steer = clamp(-Math.sign(v.yawRate || q.side) * -1, -1, 1); I.handbrake = v.speed > 14; }
    return I;
  }
  private lastFlare = -99;
}
