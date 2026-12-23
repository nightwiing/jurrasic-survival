import { CONFIG, type SurfaceId } from '../config';
import { clamp, damp, fwdX, fwdZ, sstep, wrap, yawTo } from '../core/math';
import type { Bus } from '../core/events';
import { contact, measure, type Collider } from '../world/hash';
import type { Level } from '../world/level';
import { Meters, crashDamage } from './meters';

export interface DriveInput { throttle: number; /** Positive steers left. */ steer: number; boost: boolean; handbrake: boolean }
export interface Pose { x: number; y: number; z: number; yaw: number; roll: number; pitch: number; swing: number; spinL: number; spinR: number; cl: number; cr: number }
const V = CONFIG.vehicle;
const NATURAL = new Set(['giantA', 'giantB', 'tree', 'dead', 'palm', 'rock', 'boulder', 'crag', 'log', 'stump', 'bamboo', 'container', 'containerHigh', 'truck', 'column', 'pipe', 'shack']);
const FRAGILE = new Set(['barrel', 'crate', 'sapling', 'bollard']);
const pose = (): Pose => ({ x: 0, y: 0, z: 0, yaw: 0, roll: 0, pitch: 0, swing: 0, spinL: 0, spinR: 0, cl: 0, cr: 0 });

/** Arcade physics for the Jeep on a height field. Two sprung contacts, one per side, carry it. */
export class Tumbler {
  readonly cur = pose(); readonly prev = pose();
  vx = 0; vy = 0; vz = 0; yawRate = 0; rollRate = 0; swingVel = 0;
  speed = 0; lateral = 0; accelLong = 0; load = 0;
  surface: SurfaceId = 'dirt'; airborne = false; airTime = 0; boosting = false; tipped = 0; stuck = 0; canRecover = false; sinking = 0; drift = 0;
  godSpeed = false; steerNow = 0; topNow = V.topSpeed;
  onHitProp: ((c: Collider, speed: number) => void) | null = null;
  onNearMiss: ((c: Collider) => void) | null = null;
  readonly meters: Meters;
  private near: Collider[] = []; private pending: Collider[] = []; private lastRecover = -999; private repeat = 0; private anchorX = 0; private anchorZ = 0; private wasCl = 0; private wasCr = 0; private slopeA = 0;
  private level: Level; private bus: Bus;
  constructor(level: Level, bus: Bus, meters = new Meters()) { this.level = level; this.bus = bus; this.meters = meters; }
  setLevel(l: Level): void { this.level = l; }

  place(x: number, z: number, yaw: number): void {
    const c = this.cur, g = this.level.ground(x, z);
    c.x = x; c.z = z; c.y = g + V.wheelRadius; c.yaw = yaw; c.roll = 0; c.pitch = 0; c.swing = 0;
    this.vx = this.vy = this.vz = this.yawRate = this.rollRate = this.swingVel = 0; this.speed = 0; this.lateral = 0; this.wasCl = this.wasCr = 0; this.stuck = 0; this.canRecover = false; this.sinking = 0; this.tipped = 0; this.airTime = 0; this.airborne = false; this.pending.length = 0; this.load = 0;
    this.anchorX = x; this.anchorZ = z;
    Object.assign(this.prev, c);
  }

  step(dt: number, inp: DriveInput): void {
    const c = this.cur, p = this.prev, M = this.meters, L = this.level;
    Object.assign(p, c); M.tick(dt);
    const fx = fwdX(c.yaw), fz = fwdZ(c.yaw), rx = -fz, rz = fx; // right = (cos yaw, -sin yaw)
    // --- suspension: two springs, one per side
    const ch = Math.cos(c.roll), sh = Math.sin(c.roll), T = V.halfTrack;
    const lxw = c.x - rx * T * ch, lzw = c.z - rz * T * ch, rxw = c.x + rx * T * ch, rzw = c.z + rz * T * ch;
    const ly = c.y - sh * T, ry = c.y + sh * T, R = V.wheelRadius;
    const gl = L.ground(lxw, lzw, ly - R + 0.5), gr = L.ground(rxw, rzw, ry - R + 0.5);
    let kl = gl + R - ly, kr = gr + R - ry;
    const dl = kl > 0 ? (kl - this.wasCl) / dt : 0, dr = kr > 0 ? (kr - this.wasCr) / dt : 0; this.wasCl = Math.max(0, kl); this.wasCr = Math.max(0, kr);
    const fl = kl > 0 ? clamp(V.springK * Math.min(kl, 0.6) + V.springC * clamp(dl, -9, 14), 0, 190) : 0;
    const fr = kr > 0 ? clamp(V.springK * Math.min(kr, 0.6) + V.springC * clamp(dr, -9, 14), 0, 190) : 0;
    const touching = (kl > -0.14 ? 0.5 : 0) + (kr > -0.14 ? 0.5 : 0);
    const wasAir = this.airborne, fallV = this.vy;
    this.airborne = touching === 0;
    if (this.airborne) this.airTime += dt;
    this.vy += (fl + fr - V.gravity) * dt;
    this.rollRate += ((fr - fl) * T * 0.62 / V.rollInertia) * dt;
    const slopeRoll = Math.atan2(gr - gl, 2 * T);
    if (touching > 0) this.rollRate -= (c.roll - slopeRoll * 0.9) * 26 * dt + this.rollRate * 5 * dt; else this.rollRate *= 1 - 0.6 * dt;
    if (wasAir && !this.airborne) {
      const impact = Math.max(0, -fallV) + clamp(this.slopeA, 0, 8) * 0.4;
      if (this.airTime > 0.18) this.bus.emit('land', { speed: impact });
      if (impact > CONFIG.damage.landingSpeed) this.hurt((impact - CONFIG.damage.landingSpeed) / 8 * CONFIG.damage.landing, 'landing', 0, c.x, c.y - 1, c.z, impact);
      this.airTime = 0;
    }
    // --- horizontal dynamics in the vehicle frame
    const surf = this.surface = L.surface(c.x, c.z, c.y - R), S = CONFIG.surfaces[surf];
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * rx + this.vz * rz; const v0 = vf;
    const ahead = 1.6, slope = (L.ground(c.x + fx * ahead, c.z + fz * ahead, c.y) - L.ground(c.x - fx * ahead, c.z - fz * ahead, c.y)) / (2 * ahead);
    const cross = (gr - gl) / (2 * T); this.slopeA = slope * vf;
    const limp = (M.left <= 0 || M.right <= 0) ? V.wheelLimpTop : 1;
    const wantBoost = inp.boost && inp.throttle > 0.1 && !this.airborne;
    this.boosting = wantBoost && M.charge > 0.5 ? M.drain(dt) : false;
    if (!this.boosting) M.regen(dt, slope < -0.05 && vf > 5 && !inp.boost);
    const top = (this.boosting ? V.boostSpeed : V.topSpeed) * S.speed * limp * (1 + clamp(-slope, -0.25, 0.3) * 0.55);
    this.topNow = top;
    let a = 0;
    const depth = -L.height(c.x, c.z);
    const deckOver = c.y - R > -depth + 0.4;
    const deep = depth > -V.deepWater && !deckOver;
    if (touching > 0) {
      const thr = clamp(inp.throttle, -1, 1);
      if (thr > 0.02) {
        const k = clamp(vf / top, -1, 1.5);
        a += (this.boosting ? V.boostAccel : V.accel) * thr * (vf < 0 ? 1.6 : k < 1 ? 1 - k ** 5 : 0) * (0.65 + 0.35 * S.grip);
      } else if (thr < -0.02) { if (vf > 0.6) a += V.brake * thr * (0.5 + 0.5 * S.grip); else a += V.accel * 0.7 * thr * clamp(1 + vf / V.reverseSpeed, 0, 1); }
      else a -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, V.coastDrag + Math.abs(vf) * 0.09);
      if (vf > top) a -= (vf - top) * V.overspeedDrag * (surf === 'mud' || surf === 'water' ? 3.4 : 1);
      if (inp.handbrake && vf > 0) a -= V.handbrakeDrag;
      a -= V.gravity * V.downhillPull * clamp(slope, -0.8, 0.8);
      a *= touching;
      if (deep) { a -= vf * 2.6; }
    } else a -= vf * 0.02;
    vf += a * dt;
    // --- steering: tight when slow, wide when fast
    const gripUp = 1 + CONFIG.upgrades.grip * M.up.grip, g = S.grip + (1 - S.grip) * 0.28 * M.up.grip;
    const sp = Math.abs(vf), lat = V.lateralAccel * (0.55 + 0.45 * g) * gripUp;
    let maxYaw = Math.min(V.yawRateLow, lat / Math.max(1, sp)); if (inp.handbrake) maxYaw *= V.handbrakeYaw;
    this.steerNow = damp(this.steerNow, inp.steer, 11, dt);
    let wantYaw = this.steerNow * maxYaw;
    const pull = (h: number) => clamp((V.wheelPullBelow - h) / V.wheelPullBelow, 0, 1);
    wantYaw += (pull(M.left) - pull(M.right)) * V.wheelPull * sstep(2, 14, sp);
    if (touching > 0) this.yawRate = damp(this.yawRate, wantYaw, (inp.handbrake ? V.yawResponseHandbrake : V.yawResponse) * (0.5 + 0.5 * g), dt);
    else this.yawRate = damp(this.yawRate, this.steerNow * 0.7, 1.2, dt);
    c.yaw = wrap(c.yaw + this.yawRate * dt);
    if (touching > 0) {
      const grip = (inp.handbrake ? V.handbrakeGrip : V.grip) * g * gripUp, keep = Math.exp(-grip * dt * touching), lost = Math.abs(vl) * (1 - keep);
      vl *= keep; vl += -V.gravity * 0.28 * cross * dt * (1.3 - g);
      if (vf > 3) vf += lost * 0.25;
    }
    this.drift = Math.abs(vl); this.lateral = vl;
    this.vx = fx * vf + rx * vl; this.vz = fz * vf + rz * vl;
    // --- integrate
    c.x += this.vx * dt; c.z += this.vz * dt; c.y += this.vy * dt; c.roll = clamp(c.roll + this.rollRate * dt, -1.9, 1.9);
    // Hard stop at full compression.
    const g2l = L.ground(c.x - rx * T, c.z - rz * T, c.y - R + 0.5), g2r = L.ground(c.x + rx * T, c.z + rz * T, c.y - R + 0.5);
    const lo = (g2l + g2r) / 2 + R - V.suspensionTravel;
    if (c.y < lo) { c.y = lo; if (this.vy < this.slopeA) this.vy = this.slopeA; }
    kl = g2l + R - (c.y - Math.sin(c.roll) * T); kr = g2r + R - (c.y + Math.sin(c.roll) * T);
    c.cl = clamp(kl, 0, V.suspensionTravel); c.cr = clamp(kr, 0, V.suspensionTravel);
    // --- tip and self-right
    if (Math.abs(c.roll) > V.tipAngle) this.tipped += dt; else this.tipped = Math.max(0, this.tipped - dt * 2);
    if (this.tipped > 0.4 && touching > 0) this.rollRate -= Math.sign(c.roll) * V.selfRight * dt * 4;
    this.collide(dt);
    // --- derived values
    this.speed = this.vx * fx + this.vz * fz; this.accelLong = damp(this.accelLong, clamp((this.speed - v0) / dt, -60, 40), 14, dt);
    this.load = damp(this.load, touching > 0 ? clamp(Math.abs(inp.throttle) * (1 - sp / (V.boostSpeed + 4)) + (this.boosting ? 0.4 : 0) + Math.max(0, slope) * 2, 0, 1.4) : 0.15, 6, dt);
    c.pitch = damp(c.pitch, Math.atan(slope) * (touching > 0 ? 1 : 0.4), 8, dt);
    this.swingVel += (-V.cabinSwingK * c.swing - V.cabinSwingC * this.swingVel - V.cabinSwingK * V.cabinSwingGain * -this.accelLong) * dt;
    c.swing = clamp(c.swing + this.swingVel * dt, -V.cabinSwingMax, V.cabinSwingMax);
    const wob = (h: number) => 1 - 0.15 * pull(h);
    c.spinL += (this.speed - this.yawRate * T) / R * dt * wob(M.left); c.spinR += (this.speed + this.yawRate * T) / R * dt * wob(M.right);
    // --- stuck and deep water
    const trying = Math.abs(inp.throttle) > 0.2;
    if (Math.hypot(c.x - this.anchorX, c.z - this.anchorZ) > 2.2) { this.anchorX = c.x; this.anchorZ = c.z; this.stuck = 0; } else if (trying || this.tipped > 1) this.stuck += dt;
    if (deep && touching > 0) { this.sinking += dt; if (this.sinking > 1) this.hurt(4 * dt, 'flood', 0, c.x, c.y, c.z, 0, true); } else this.sinking = Math.max(0, this.sinking - dt * 2);
    const off = Math.abs(c.x - L.centerX(-c.z)) * Math.cos(L.heading(-c.z)) > CONFIG.route.bound;
    this.canRecover = this.stuck > V.stuckTime || this.sinking > 0.6 || off;
    if (off) { const d = Math.sign(L.centerX(-c.z) - c.x); this.vx += d * 14 * dt; }
    const cp = L.zones[0]!.kind === 'garage' && c.z > -L.zones[0]!.u1 && c.z < 40; if (cp && Math.abs(c.x) > 17.4) { c.x = Math.sign(c.x) * 17.4; this.vx *= -0.2; }
    if (c.z > 2 && cp) { c.z = 2; this.vz = Math.min(0, this.vz); } else if (c.z > 8) { c.z = 8; this.vz = Math.min(0, this.vz); }
  }

  private collide(dt: number): void {
    const c = this.cur, L = this.level, fx = fwdX(c.yaw), fz = fwdZ(c.yaw), rx = -fz, rz = fx, sp = Math.hypot(this.vx, this.vz);
    const n = L.hash.query(c.x, c.z, 4.6, this.near), S = CONFIG.scoring;
    for (let i = 0; i < n; i++) {
      const col = this.near[i]!; if (col.dead || c.y - V.wheelRadius > col.y1 - 0.25 || c.y + 1.2 < col.y0) continue;
      let minGap = 1e9;
      for (const k of [-1, 1]) {
        const ox = rx * k * V.hullX, oz = rz * k * V.hullX, rr = V.hullR;
        // Circles from nose to tail down each flank.
        for (const q of V.hullZ) {
          const px = c.x + ox - fx * q, pz = c.z + oz - fz * q;
          const gap = measure(col, px, pz, rr); if (gap < minGap) minGap = gap;
          if (gap >= 0) continue;
          const nx = contact.nx, nz = contact.nz; c.x -= nx * gap; c.z -= nz * gap;
          const vn = this.vx * nx + this.vz * nz; if (vn >= -0.05) continue;
          const dot = clamp(-vn / Math.max(0.1, sp), 0, 1), fragile = FRAGILE.has(col.kind);
          if (fragile && -vn > 3) {
            this.vx *= 0.86; this.vz *= 0.86; this.onHitProp?.(col, sp); L.hash.remove(col);
            if (sp > 7) this.hurt(crashDamage(sp, 1) * 0.22, 'debris', wrap(yawTo(-nx, -nz) - c.yaw), px - nx * rr, c.y, pz - nz * rr, sp);
            break;
          }
          const e = 1 + V.restitution; this.vx -= e * vn * nx; this.vz -= e * vn * nz;
          this.yawRate += (ox * nz - oz * nx) * vn * 0.045;
          if (-vn > 1.2 && dot > 0.16) {
            const dmg = crashDamage(sp, dot); this.onHitProp?.(col, sp); col.missed = true;
            this.vy += Math.min(2.2, -vn * 0.09);
            this.hurt(dmg, 'crash', wrap(yawTo(-nx, -nz) - c.yaw), px - nx * rr, c.y, pz - nz * rr, sp);
          }
        }
      }
      if (minGap < S.nearMissDist && !col.missed && sp > S.nearMissSpeed && NATURAL.has(col.kind)) { col.missed = true; if (this.pending.length < 10) this.pending.push(col); }
    }
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const q = this.pending[i]!; if ((q.x - c.x) * this.vx + (q.z - c.z) * this.vz > 0) continue;
      this.pending.splice(i, 1); if (!q.dead && this.meters.invuln <= 0) this.onNearMiss?.(q);
    }
    void dt;
  }
  /** Applies damage and reports it. `angle` is relative to the nose, positive left. */
  hurt(raw: number, kind: string, angle: number, x: number, y: number, z: number, speed = 0, quiet = false): boolean {
    const r = this.meters.hit(raw, angle, quiet);
    if (r.absorbed) { this.bus.emit('shieldBreak', { x, y, z }); return false; }
    if (r.ignored) return false;
    if (!quiet) this.bus.emit('damage', { amount: r.amount, kind, x, y, z, angle, side: r.left > 0 ? -1 : r.right > 0 ? 1 : 0, speed });
    return true;
  }
  /** Moving obstacle (creature leg, rolling rock). Pushes the vehicle out and adds momentum. Returns closing speed or 0. */
  bump(x: number, z: number, r: number, vx: number, vz: number, massRatio = 1): number {
    const c = this.cur, dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz) || 1e-3, rr = r + 1.75; if (d >= rr) return 0;
    const nx = dx / d, nz = dz / d; c.x = x + nx * rr; c.z = z + nz * rr;
    const vn = (this.vx - vx) * nx + (this.vz - vz) * nz; if (vn >= 0) return 0.01;
    this.vx -= nx * vn * 1.15 * massRatio; this.vz -= nz * vn * 1.15 * massRatio; return -vn;
  }
  recover(): void {
    const L = this.level, c = this.cur;
    // Recovering twice in the same spot means the way on is bad: place the Jeep past it instead.
    const again = Math.abs(-c.z - this.lastRecover) < 14; this.repeat = again ? this.repeat + 1 : 0; this.lastRecover = -c.z;
    const dir = again ? -1 : 1;
    let u = clamp(-c.z - 5 + (again ? 10 + this.repeat * 6 : 0), L.zones[0]!.u0 + 2, L.finishU - 40);
    let l = L.nearestLane(c.x, u);
    // Step back until the spot is dry (or bridged) and clear.
    for (let i = 0; i < 40; i++) {
      l = L.nearestLane(c.x, u); const x = L.laneX(l, u) + L.laneLine(l, u) / Math.cos(L.heading(u)), g = L.ground(x, -u);
      const n = L.hash.query(x, -u, 2.6, this.near); let ok = g > -0.9;
      for (let k = 0; k < n && ok; k++) if (measure(this.near[k]!, x, -u, 2.2) < 0 && this.near[k]!.y1 > g + 0.5) ok = false;
      if (ok) break; u = clamp(u - 3 * dir, L.zones[0]!.u0 + 2, L.finishU - 38);
    }
    const inv = this.meters.invuln; this.meters.hit(V.recoverCost / this.meters.damageScale / (1 - CONFIG.upgrades.glass * this.meters.up.glass), 0, true); this.meters.invuln = Math.max(1.5, inv);
    this.place(L.laneX(l, u) + L.laneLine(l, u) / Math.cos(L.heading(u)), -u, L.laneYaw(l, u)); this.bus.emit('recovered', {});
  }
}
