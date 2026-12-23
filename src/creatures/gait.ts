import { clamp, fwdX, fwdZ, lerp, sstep } from '../core/math';
/** Foot planting. Runs in the simulation so contacts (sound, shake, stomps) and rendering agree. */
export interface LegSpec { x: number; z: number; phase: number }
export interface GaitSpec { legs: LegSpec[]; stride: number; strideK: number; dutyWalk: number; dutyRun: number; runSpeed: number; lift: number; reach: number }
export interface Foot { x: number; y: number; z: number; px: number; pz: number; py: number; fx: number; fy: number; fz: number; down: boolean; t: number; lift: number; release: boolean; stepT: number }
export class Gait {
  readonly feet: Foot[]; phase = 0; readonly spec: GaitSpec; private lastYaw = 0; onContact: ((i: number, x: number, y: number, z: number) => void) | null = null; duty = 0.6;
  constructor(spec: GaitSpec) { this.spec = spec; this.feet = spec.legs.map(() => ({ x: 0, y: 0, z: 0, px: 0, pz: 0, py: 0, fx: 0, fy: 0, fz: 0, down: true, t: 0, lift: 0, release: false, stepT: 0 })); }
  reset(x: number, z: number, yaw: number, ground: (x: number, z: number) => number): void {
    this.lastYaw = yaw; const c = Math.cos(yaw), s = Math.sin(yaw); this.feet.forEach((f, i) => { const l = this.spec.legs[i]!; f.x = x + l.x * c + l.z * s; f.z = z - l.x * s + l.z * c; f.y = ground(f.x, f.z); f.px = f.fx = f.x; f.pz = f.fz = f.z; f.py = f.fy = f.y; f.down = true; f.lift = 0; f.t = 0; f.release = false; });
  }
  step(dt: number, x: number, z: number, yaw: number, speed: number, ground: (x: number, z: number) => number, airborne = false): void {
    const S = this.spec, sp = Math.abs(speed), run = clamp(sp / S.runSpeed, 0, 1), duty = this.duty = lerp(S.dutyWalk, S.dutyRun, run), stride = S.stride + S.strideK * sp, turn = Math.abs(yaw - this.lastYaw) < 1 ? (yaw - this.lastYaw) / dt : 0; this.lastYaw = yaw;
    const c = Math.cos(yaw), s = Math.sin(yaw), F = this.feet; let need = false;
    for (let i = 0; i < F.length; i++) { const f = F[i]!, l = S.legs[i]!; f.px = f.x; f.py = f.y; f.pz = f.z; if (Math.hypot(x + l.x * c + l.z * s - f.x, z - l.x * s + l.z * c - f.z) > stride * 0.14 + 0.12) need = true; }
    const moving = sp > 0.25, freq = moving ? Math.max(0.35, sp / stride) : need || F.some((f) => !f.down) ? 0.75 : 0; this.phase = (this.phase + freq * dt) % 1;
    const dirX = fwdX(yaw) * Math.sign(speed || 1), dirZ = fwdZ(yaw) * Math.sign(speed || 1);
    for (let i = 0; i < F.length; i++) {
      const f = F[i]!, l = S.legs[i]!, p = (this.phase + l.phase) % 1, hx = x + l.x * c + l.z * s, hz = z - l.x * s + l.z * c, swinging = freq > 0 && p >= duty;
      if (airborne) { f.down = false; f.x = lerp(f.x, hx, 0.3); f.z = lerp(f.z, hz, 0.3); f.y = lerp(f.y, ground(x, z) * 0 + f.fy, 0.02); f.fx = f.x; f.fz = f.z; f.lift = lerp(f.lift, 1, 0.2); continue; }
      const stretch = f.down ? Math.hypot(hx - f.x, hz - f.z) : 0;
      if (f.down && (swinging && !f.release || stretch > S.reach)) { f.down = false; f.fx = f.x; f.fy = f.y; f.fz = f.z; f.t = 0; f.stepT = swinging ? (1 - p) / Math.max(freq, 0.3) : 0.22; f.release = !swinging; }
      if (!f.down) {
        f.t += dt; const left = Math.max(0, f.stepT - f.t), k = clamp(f.t / Math.max(0.05, f.stepT), 0, 1), half = moving ? stride * duty * 0.5 : 0, a = turn * left * 0.8, ca = Math.cos(a), sa = Math.sin(a), rx = hx - x, rz = hz - z;
        const tx = x + rx * ca + rz * sa + dirX * (sp * left + half), tz = z - rx * sa + rz * ca + dirZ * (sp * left + half), e = sstep(0, 1, k), gy = ground(tx, tz);
        f.x = lerp(f.fx, tx, e); f.z = lerp(f.fz, tz, e); f.lift = Math.sin(k * Math.PI); f.y = Math.max(lerp(f.fy, gy, e) + f.lift * S.lift * (0.45 + 0.55 * run), ground(f.x, f.z));
        if (k >= 1) { f.down = true; f.x = tx; f.z = tz; f.y = gy; f.lift = 0; this.onContact?.(i, tx, gy, tz); }
      } else { f.lift = 0; if (!swinging) f.release = false; }
    }
  }
}
