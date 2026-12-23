import { CONFIG } from '../config';
import { clamp, damp, fwdX, fwdZ, wrap } from '../core/math';
import type { Collider } from '../world/hash';
import { Actor } from './actor';
import { REX } from './species/rex';
import type { Sim } from '../core/sim';

export type RexState = 'stalk' | 'chase' | 'lunge' | 'search' | 'distracted' | 'stunned' | 'roar' | 'recover';
const C = CONFIG.rex, HARD = new Set(['giantA', 'giantB', 'boulder', 'crag', 'container', 'containerHigh', 'shack', 'pylon', 'rock']), SMASH = new Set(['tree', 'sapling', 'dead', 'palm', 'crate', 'barrel', 'bench', 'lantern', 'lamp', 'fence', 'bollard', 'stump', 'log', 'column', 'truck', 'pipe']);
const blocks = (c: Collider): boolean => HARD.has(c.kind) && c.r > 1.15;
/** The hunter. It only knows what it can see, hear or smell; everything else is a guess. */
export class Rex extends Actor {
  state: RexState = 'stalk'; st = 0; lastX = 0; lastZ = 0; lastSeen = 99; sees = false; hears = false; cool = 3; lungePhase: 'tell' | 'go' = 'tell'; bit = false; minD = 99; aggr = 1; flareX = 0; flareZ = 0; flareT = 0; roared = false; chaseT = 0; lungeN = 0; leash = false; holdBack = false; stunMax = 0; private hist = new Float32Array(48); private hi = 0; private ht = 0; private stepN = 0; private sniff = 0; private losT = 0; private los = true;
  constructor(sim: Sim) { super(sim, 'rex', REX.gait); this.radius = C.bodyRadius; this.gait!.onContact = (_i, x, y, z) => { this.stepN++; sim.bus.emit('footstep', { species: 'rex', x, y, z, weight: 0.55 + 0.45 * clamp(this.speed / 17, 0, 1) }); }; }
  override spawn(x: number, z: number, yaw: number, state: RexState = 'chase'): void { super.spawn(x, z, yaw); this.set(state); const c = this.sim.car.cur; this.lastX = c.x; this.lastZ = c.z; this.lastSeen = 0; this.cool = Math.max(this.cool, 3); for (let i = 0; i < 24; i++) { this.hist[i * 2] = c.x; this.hist[i * 2 + 1] = c.z; } this.speed = state === 'chase' ? 12 : 4; this.holdBack = false; this.chaseT = 0; this.lungeN = 0; }
  set(s: RexState): void { if (this.state !== s) { this.state = s; this.st = 0; } }
  stun(t: number): void { this.set('stunned'); this.stunMax = t; this.speed *= 0.2; this.sim.bus.emit('call', { species: 'rex', kind: 'hurt', x: this.x, y: this.y + 4, z: this.z }); }
  distract(x: number, z: number, t: number): void { if (!this.active || this.state === 'stunned' || this.state === 'lunge' && this.lungePhase === 'go') return; this.flareX = x; this.flareZ = z; this.flareT = t; this.set('distracted'); this.lastSeen = 3; }
  private sense(dt: number): void {
    const S = this.sim, c = S.car.cur, d = this.distCar(); this.ht += dt; if (this.ht > 0.25) { this.ht = 0; this.hi = (this.hi + 1) % 24; this.hist[this.hi * 2] = c.x; this.hist[this.hi * 2 + 1] = c.z; }
    const masked = S.maskT > 0; this.losT -= dt; if (this.losT <= 0) { this.losT = 0.25; this.los = this.lineOfSight(c.x, c.z); }
    this.sees = !masked && d < C.sightRange && (Math.cos(this.angleTo(c.x, c.z)) > C.sightCos || d < 9) && this.los; this.hears = d < S.noise && !(masked && d > 25);
    if (this.sees || this.hears) { this.lastX = c.x; this.lastZ = c.z; this.lastSeen = 0; } else {
      this.lastSeen += dt; // Scent: a trail that lags the player by a few seconds.
      if (!masked && d < 170) { const k = (this.hi + 24 - Math.round(C.scentDelay / 0.25)) % 24, sx = this.hist[k * 2]!, sz = this.hist[k * 2 + 1]!; this.lastX = damp(this.lastX, sx, 1.1, dt); this.lastZ = damp(this.lastZ, sz, 1.1, dt); } }
  }
  private lineOfSight(x: number, z: number): boolean { const n = this.level.hash.query((x + this.x) / 2, (z + this.z) / 2, Math.min(40, this.distCar() / 2), _los); let hid = 0; const dx = x - this.x, dz = z - this.z, L = Math.hypot(dx, dz) || 1; for (let i = 0; i < n; i++) { const c = _los[i]!; if (c.r < 0.9 || c.y1 - c.y0 < 4) continue; const t = ((c.x - this.x) * dx + (c.z - this.z) * dz) / (L * L); if (t < 0.08 || t > 0.94) continue; if (Math.abs((c.x - this.x) * dz - (c.z - this.z) * dx) / L < c.r * 0.8) hid++; } return hid < 2; }
  step(dt: number): void {
    if (!this.active) return; this.begin(); this.t += dt; this.st += dt; this.cool -= dt; this.sense(dt); const S = this.sim, car = S.car, c = car.cur, d = this.distCar(), P = this.pose, L = this.level; const zone = L.zoneAt(-this.z).kind, slow = (zone === 'bamboo' ? C.bambooFactor : 1) * (L.height(this.x, this.z) < -0.5 && !L.deckAt(this.x, this.z, this.y + 1) ? 0.86 : 1), ag = this.aggr * S.ease; P.jaw = 0.12; P.headDrop = 0; P.crouch = 0; P.excite = 0; P.breath = 1; P.lookPitch = 0; let look = this.angleTo(c.x, c.z);
    switch (this.state) {
      case 'stalk': { const far = d > 55; this.move(dt, this.steerAround(this.route(this.lastX, this.lastZ, 14), 12, 1.7, blocks), (far ? C.chase * 0.9 : this.holdBack ? Math.min(C.stalk, Math.abs(car.speed) * 0.7) : C.stalk) * slow, C.accel, C.turnRate); P.headDrop = 0.45; if (!this.holdBack && this.st > 1.2 && (this.sees && d < 62 || this.hears && d < 40)) { if (!this.roared && d > 18) { this.roared = true; this.set('roar'); } else this.set('chase'); } break; }
      case 'roar': this.move(dt, Math.atan2(-(c.x - this.x), -(c.z - this.z)), 0, 14, 1); if (this.st - dt <= 0.35 && this.st > 0.35) S.bus.emit('call', { species: 'rex', kind: 'roar', x: this.x, y: this.y + 4.5, z: this.z }); { const k = clamp((this.st - 0.3) * 4, 0, 1) * clamp((C.roarTime - this.st) * 4, 0, 1); P.jaw = k * 1.15; P.excite = k; P.lookPitch = 0.3 * k; P.headDrop = this.st < 0.35 ? 0.6 : -0.25 * k; } if (this.st > C.roarTime) this.set('chase'); break;
      case 'chase': {
        this.chaseT += dt; const lead = clamp(d / 24, 0, 1.3), gx = this.lastSeen < 0.3 ? c.x + car.vx * lead * 0.7 : this.lastX, gz = this.lastSeen < 0.3 ? c.z + car.vz * lead * 0.7 : this.lastZ, band = clamp((d - C.preferredGap) * C.catchUp, -1.2, C.catchUpMax) + S.rexPush;
        this.move(dt, this.steerAround(this.route(gx, gz, 15), 14, 1.75, blocks), (C.chase + band) * ag * slow * (car.topNow < C.chase ? C.crippledFactor : 1), C.accel, C.turnRate); P.jaw = 0.22 + 0.12 * Math.sin(this.t * 5); P.headDrop = 0.12;
        if (this.cool <= 0 && d < C.lungeRange && d > 4 && this.sees && Math.abs(look) < 0.5 && !this.holdBack) { this.set('lunge'); this.lungePhase = 'tell'; this.bit = false; this.minD = 99; S.bus.emit('call', { species: 'rex', kind: 'lunge', x: this.x, y: this.y + 3.5, z: this.z }); }
        else if (this.lastSeen > C.memory) this.set('search'); else if (this.holdBack && d > 24) this.set('stalk'); break; }
      case 'lunge':
        if (this.lungePhase === 'tell') { P.headDrop = 1; P.crouch = 0.6; P.jaw = 0.05; P.breath = 3; const lead = 0.55; this.move(dt, this.steerAround(Math.atan2(-(c.x + car.vx * lead - this.x), -(c.z + car.vz * lead - this.z)), 9, 1.6, blocks), Math.max(C.chase * 0.92, Math.min(22, car.speed * 1.02)) * slow, C.accel * 1.4, C.turnRate); if (this.st > C.tell) { this.lungePhase = 'go'; this.st = 0; } }
        else { P.jaw = this.st < 1.2 ? 1 : 0.1; P.headDrop = 0.55; const w = this.steerAround(Math.atan2(-(c.x - this.x), -(c.z - this.z)), 8, 1.5, blocks); this.move(dt, w, C.lunge * Math.min(1.1, ag) * slow, 34, C.lungeTurn, false); const hx = this.x + fwdX(this.yaw) * 4.3, hz = this.z + fwdZ(this.yaw) * 4.3, hd = Math.hypot(hx - c.x, hz - c.z); this.minD = Math.min(this.minD, hd);
          if (!this.bit && hd < C.biteRadius) { this.bit = true; const nx = fwdX(this.yaw), nz = fwdZ(this.yaw); if (car.hurt(CONFIG.damage.rexBite, 'rex', wrap(Math.atan2(-(this.x - c.x), -(this.z - c.z)) - c.yaw), hx, this.y + 1.6, hz, this.speed)) { S.failHint = 'rex'; } car.vx += nx * 5; car.vz += nz * 5; car.vy += 2.5; car.yawRate += (hx - c.x) * fwdZ(c.yaw) * 0.4; this.endLunge(true); }
          else if (this.st > C.lungeTime) this.endLunge(this.minD > C.dodgeWindow || this.bit); } break;
      case 'recover': P.headDrop = 0.35; P.breath = 3; this.move(dt, this.route(this.lastX, this.lastZ, 14), 5.5 * slow, 16, 0.6); if (this.st > C.recover) this.set(this.lastSeen > C.memory ? 'search' : 'chase'); break;
      case 'search': { const dd = Math.hypot(this.lastX - this.x, this.lastZ - this.z); this.sniff += dt; P.headDrop = 0.6 + 0.3 * Math.sin(this.sniff * 1.6); look = Math.sin(this.sniff * 0.9) * 0.9; this.move(dt, this.steerAround(dd > 5 ? this.route(this.lastX, this.lastZ, 13) : this.yaw + Math.sin(this.sniff * 0.5) * 0.7, 11, 1.7, blocks), C.search * slow, C.accel * 0.7, C.turnRate * 0.8); if (this.lastSeen < 0.3) this.set('chase'); else if (this.st > 7 && S.maskT <= 0) this.set('stalk'); break; }
      case 'distracted': { const dx = this.flareX - this.x, dz = this.flareZ - this.z, dd = Math.hypot(dx, dz); look = this.angleTo(this.flareX, this.flareZ); if (dd > 5.2) this.move(dt, this.steerAround(Math.atan2(-dx, -dz), 10, 1.7, blocks), Math.min(11, 4 + dd) * slow, C.accel * 1.5, 1.5); else { this.move(dt, Math.atan2(-dx, -dz), 0, 16, 0.9); P.headDrop = 0.9; P.excite = 0.3; P.jaw = 0.3 + 0.2 * Math.sin(this.t * 7); } if (this.st > this.flareT + 0.8) { this.cool = Math.max(this.cool, 2.5); this.set('search'); } break; }
      case 'stunned': P.headDrop = 0.8; P.crouch = 1; P.jaw = 0.4; look = Math.sin(this.t * 3) * 0.4; this.move(dt, this.yaw, 0, 18, 0.2); if (this.st > (this.stunMax || C.stunTime)) { this.set('chase'); this.cool = 3; } break;
    }
    P.lookYaw = clamp(look, -1.1, 1.1); const hit = this.resolve(1.55, blocks, (q) => { if (SMASH.has(q.kind)) S.smash(q, this.speed, this.x, this.z); }); if (hit && this.state === 'lunge' && this.lungePhase === 'go' && this.speed > 18 && Math.abs(this.angleTo(hit.x, hit.z)) < 0.45) { S.bus.emit('treeBreak', { x: hit.x, y: this.y + 3, z: hit.z, h: 0 }); this.endLunge(this.minD > C.dodgeWindow); this.stun(C.stunTime); }
    this.unstick(dt, this.speed > 3 && this.state !== 'distracted'); this.settle(dt); const k = car.bump(this.x, this.z, 1.35, fwdX(this.yaw) * this.speed, fwdZ(this.yaw) * this.speed, 0.7); if (k > 9) car.hurt(6, 'rex', wrap(Math.atan2(-(this.x - c.x), -(this.z - c.z)) - c.yaw), c.x, c.y, c.z, k);
  }
  private endLunge(noScore: boolean): void { this.lungeN++; this.cool = C.lungeCooldown / Math.max(0.6, this.aggr * this.sim.ease); if (!noScore) { this.sim.stunt('lunge'); } this.set('recover'); }
}
const _los: Collider[] = [];
