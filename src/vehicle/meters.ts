import { CONFIG } from '../config';
import { clamp } from '../core/math';
/** The four meters and every rule that changes them. No rendering, no randomness: easy to unit test. */
export interface Upgrades { glass: number; wheels: number; battery: number; grip: number; quiet: number; flares: number }
export const NO_UPGRADES: Upgrades = { glass: 0, wheels: 0, battery: 0, grip: 0, quiet: 0, flares: 0 };
export type HitSide = 'front' | 'left' | 'right' | 'rear';
export interface HitResult { amount: number; absorbed: boolean; ignored: boolean; major: boolean; cabin: number; left: number; right: number; driver: number; side: HitSide }

/** Damage from hitting something solid at `speed`, before difficulty and upgrades. `dot` is how head-on it was (0..1). */
export function crashDamage(speed: number, dot = 1): number {
  const D = CONFIG.damage, t = clamp((speed - D.crashMinSpeed) / (CONFIG.vehicle.topSpeed - D.crashMinSpeed), 0, 1);
  return D.crashMax * t * (dot < D.glancingDot ? D.glancingFactor : 1);
}
/** Which side a hit landed on. `angle` is relative to the nose: 0 ahead, positive to the left. */
export function hitSide(angle: number): HitSide {
  const a = Math.abs(angle);
  if (a < 0.85) return 'front';
  if (a > 2.35) return 'rear';
  return angle > 0 ? 'left' : 'right';
}
export class Meters {
  cabin = CONFIG.meters.cabin; left = CONFIG.meters.wheel; right = CONFIG.meters.wheel; driver = CONFIG.meters.driver; charge = CONFIG.meters.charge;
  shield = false; invuln = 0; damageTaken = 0; damageScale = 1; god = false;
  up: Upgrades = NO_UPGRADES;
  get maxCharge(): number { return CONFIG.meters.charge; }
  get dead(): boolean { return this.driver <= 0; }
  reset(): void { this.cabin = 100; this.left = 100; this.right = 100; this.driver = 100; this.charge = 100; this.shield = false; this.invuln = 0; this.damageTaken = 0; }
  tick(dt: number): void { if (this.invuln > 0) this.invuln = Math.max(0, this.invuln - dt); }
  hit(raw: number, angle: number, bypassInvuln = false): HitResult {
    const D = CONFIG.damage, side = hitSide(angle), res: HitResult = { amount: 0, absorbed: false, ignored: false, major: false, cabin: 0, left: 0, right: 0, driver: 0, side };
    if (raw <= 0.01 || this.god || (this.invuln > 0 && !bypassInvuln)) { res.ignored = true; return res; }
    if (this.shield && raw >= D.majorHit * 0.5) { this.shield = false; this.invuln = D.invulnerable; res.absorbed = true; return res; }
    const dmg = raw * this.damageScale;
    let cab = dmg, wl = 0, wr = 0;
    if (side === 'left') { cab = dmg * D.sideCabinShare; wl = dmg * D.sideWheelShare; }
    if (side === 'right') { cab = dmg * D.sideCabinShare; wr = dmg * D.sideWheelShare; }
    cab *= 1 - CONFIG.upgrades.glass * this.up.glass; const wk = 1 - CONFIG.upgrades.wheels * this.up.wheels; wl *= wk; wr *= wk;
    let drv = 0;
    if (this.cabin <= 0) drv = cab;
    else {
      if (raw >= D.heavyHit) drv = cab * D.driverShare;
      if (cab > this.cabin) { drv += (cab - this.cabin) * (1 - D.driverShare); cab = this.cabin; }
    }
    const before = [this.cabin, this.left, this.right, this.driver] as const;
    if (before[0] > 0) this.cabin = Math.max(0, this.cabin - cab);
    this.left = Math.max(0, this.left - wl); this.right = Math.max(0, this.right - wr); this.driver = Math.max(0, this.driver - drv);
    res.cabin = before[0] - this.cabin; res.left = before[1] - this.left; res.right = before[2] - this.right; res.driver = before[3] - this.driver;
    res.amount = dmg; res.major = raw >= D.majorHit; this.damageTaken += dmg;
    if (res.major) this.invuln = D.invulnerable;
    return res;
  }
  /** Returns true when there was charge to spend. */
  drain(dt: number): boolean {
    if (this.charge <= 0) return false;
    this.charge = Math.max(0, this.charge - CONFIG.meters.boostDrain * dt / (1 + CONFIG.upgrades.battery * this.up.battery)); return true;
  }
  regen(dt: number, downhill: boolean): void { this.charge = Math.min(100, this.charge + (downhill ? CONFIG.meters.regenDownhill : CONFIG.meters.regen) * dt * (1 + 0.5 * CONFIG.upgrades.battery * this.up.battery)); }
  checkpoint(): void { this.cabin = Math.min(100, this.cabin + CONFIG.checkpoint.cabinRestore); }
  floorForRetry(): void {
    const C = CONFIG.checkpoint;
    this.cabin = Math.max(this.cabin, C.minCabin); this.left = Math.max(this.left, C.minWheel); this.right = Math.max(this.right, C.minWheel); this.driver = Math.max(this.driver, C.minDriver); this.charge = Math.max(this.charge, 50); this.invuln = 1.5;
  }
  /** 0 pristine .. 4 no glass. */
  get stage(): number { const D = CONFIG.damage, c = this.cabin; return c <= 0 ? 4 : c <= D.panelsAt ? 3 : c <= D.heavyCrackAt ? 2 : c <= D.crackAt ? 1 : 0; }
  save(): number[] { return [this.cabin, this.left, this.right, this.driver, this.charge, this.shield ? 1 : 0, this.damageTaken]; }
  load(a: number[]): void { [this.cabin, this.left, this.right, this.driver, this.charge] = a as [number, number, number, number, number]; this.shield = a[5] === 1; this.damageTaken = a[6] ?? 0; }
}
