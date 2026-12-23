import { CONFIG, type DifficultyId } from '../config';
import { clamp, fwdX, fwdZ, wrap } from './math';
import { Bus } from './events';
import { Level, type GameMode, type PickupSpot, type PickupType, type Zone } from '../world/level';
import type { Collider } from '../world/hash';
import type { Prop } from '../world/props';
import { Tumbler, type DriveInput } from '../vehicle/tumbler';
import { NO_UPGRADES, type Upgrades } from '../vehicle/meters';
import { Rex } from '../creatures/rex';
import { RaptorPack } from '../creatures/raptor';
import { Trike } from '../creatures/triceratops';
import { Sauropod } from '../creatures/sauropod';
import { Ptera } from '../creatures/pteranodon';
import { Ornithopod } from '../creatures/ornithopod';
import { Hazards } from '../director/hazards';
import { Director } from '../director/director';
import { Score, type StuntId } from '../scoring/scoring';
import { applyPickup, tickDrone, type PickupState } from '../pickups/pickups';

export interface SimOptions { seed: number; mode: GameMode; difficulty: DifficultyId; upgrades?: Upgrades }
export interface LivePickup { spot: PickupSpot; x: number; y: number; z: number; taken: boolean; pull: number }
export interface FlareObj { on: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number }
interface Snapshot { zone: number; meters: number[]; score: number[]; timer: number; flares: number; scrap: number; boxes: number[]; taken: number[]; stats: string; clean: number }
export interface RunStats { topSpeed: number; boosted: boolean; flaresUsed: number; hornUsed: number; crashes: number; hits: number; retries: number; pickups: number; cleanZones: string[]; time: number; airTime: number; recovers: number }
export type FailCause = 'driver' | 'timer';
const stats = (): RunStats => ({ topSpeed: 0, boosted: false, flaresUsed: 0, hornUsed: 0, crashes: 0, hits: 0, retries: 0, pickups: 0, cleanZones: [], time: 0, airTime: 0, recovers: 0 });

/** The whole game without a renderer. `step` advances exactly one fixed tick. */
export class Sim implements PickupState {
  readonly bus: Bus; level: Level; readonly car: Tumbler; readonly rex: Rex; readonly pack: RaptorPack; readonly trike: Trike; readonly herd: Sauropod[]; readonly pteras: Ptera[]; readonly flock: Ornithopod[]; readonly hazards: Hazards; readonly director: Director; readonly score = new Score();
  opt: SimOptions; state: 'run' | 'failed' | 'won' = 'run'; failCause: FailCause = 'driver'; failHint = ''; timer = 0; time = 0; tick = 0; flares = 1; maxFlares: number = CONFIG.pickups.maxFlares; scrap = 0; droneT = 0; maskT = 0; boxes = new Set<number>(); noise = 0; hornT = 0; ease = 1; rexPush = 0; freezeAI = false; zone: Zone; stats = stats(); frozen = false;
  readonly pickups: LivePickup[] = []; readonly flareObjs: FlareObj[] = Array.from({ length: 5 }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0 })); private taken = new Set<number>(); private snap!: Snapshot; private flareRow = 0; private flareLast = -99; private maxS = 0; private zoneDmg = 0; private fails = new Map<number, number>(); private healed = -1; onSmash: ((p: Prop, c: Collider) => void) | null = null; onLevelReset: (() => void) | null = null;
  constructor(opt: SimOptions, bus = new Bus()) {
    this.bus = bus; this.opt = opt; const D = CONFIG.difficulty[opt.difficulty]; this.level = new Level(opt.seed, opt.mode, D.pickups); this.car = new Tumbler(this.level, bus); this.car.meters.up = opt.upgrades ?? NO_UPGRADES; this.car.meters.damageScale = D.damage; this.maxFlares = CONFIG.pickups.maxFlares + this.car.meters.up.flares * CONFIG.upgrades.flares; this.flares = 1 + this.car.meters.up.flares;
    this.rex = new Rex(this); this.pack = new RaptorPack(this); this.trike = new Trike(this); this.herd = Array.from({ length: 5 }, () => new Sauropod(this)); this.pteras = [new Ptera(this, 0), new Ptera(this, 1), new Ptera(this, 2)]; this.flock = Array.from({ length: 8 }, (_, i) => new Ornithopod(this, i)); this.hazards = new Hazards(this); this.director = new Director(this);
    this.car.onNearMiss = () => this.stunt('nearMiss'); this.car.onHitProp = (c, sp) => { this.stats.crashes++; if (c.dead || ['barrel', 'crate', 'sapling', 'bollard'].includes(c.kind)) this.hideProp(c); else if (sp > 6) this.bus.emit('treeBreak', { x: c.x, y: this.car.cur.y, z: c.z, h: 0 }); };
    bus.on('damage', () => { this.score.breakCombo(); this.stats.hits++; }); bus.on('recovered', () => { this.stats.recovers++; this.score.breakCombo(); });
    this.timer = D.minutes * 60; this.zone = this.level.zones[0]!; this.placeAt(0); this.saveSnap(0);
  }
  get difficulty(): (typeof CONFIG.difficulty)[DifficultyId] { return CONFIG.difficulty[this.opt.difficulty]; }
  get endless(): boolean { return this.opt.mode === 'endless'; }
  get progress(): number { return clamp(this.level.progress(-this.car.cur.z) / this.level.totalS, 0, 1); }
  private zoneU(i: number): number { return i === 0 ? (this.level.zones[0]!.kind === 'garage' ? 12 : 6) : this.level.zones[i]!.u0 + 9; }
  private placeAt(i: number): void { const L = this.level, u = this.zoneU(i), x = L.laneX(L.lanes[0]!, u); L.ensure(x, -u, 70); this.car.place(x, -u, L.routeYaw(u)); this.maxS = Math.max(0, L.progress(u)); this.zone = L.zones[i]!; this.zoneDmg = this.car.meters.damageTaken; this.buildPickups(); this.director.reset(i); }
  private buildPickups(): void { this.pickups.length = 0; for (const s of this.level.pickups) this.pickups.push({ spot: s, x: s.x, y: 0, z: s.z, taken: this.taken.has(s.id), pull: 0 }); }
  private saveSnap(zone: number): void { this.snap = { zone, meters: this.car.meters.save(), score: this.score.save(), timer: this.timer, flares: this.flares, scrap: this.scrap, boxes: [...this.boxes], taken: [...this.taken], stats: JSON.stringify(this.stats), clean: 0 }; }
  get checkpointZone(): number { return this.snap.zone; }
  get canRetry(): boolean { return !this.endless; }
  /** Back to the last beacon with its saved state, topped up to the retry minimums. */
  retry(): void {
    const s = this.snap, M = this.car.meters, n = (this.fails.get(s.zone) ?? 0) + 1; this.fails.set(s.zone, n); this.ease = n >= CONFIG.director.failsToEase ? 1 - CONFIG.director.easePerFail : 1; const r = this.stats.retries + 1; this.level.reset(); this.onLevelReset?.();
    M.load(s.meters); M.floorForRetry(); this.score.load(s.score); this.timer = Math.max(s.timer, this.endless ? 0 : 90 + (this.level.totalS - this.level.zones[s.zone]!.s0) / 17); this.flares = Math.max(1, s.flares); this.scrap = s.scrap; this.boxes = new Set(s.boxes); this.taken = new Set(s.taken); this.stats = JSON.parse(s.stats) as RunStats; this.stats.retries = r; this.droneT = 0; this.maskT = 0; this.state = 'run'; this.failHint = ''; this.healed = -1; this.clearLife(); this.placeAt(s.zone);
  }
  clearLife(): void { this.rex.active = false; this.pack.clear(); this.trike.active = false; for (const h of this.herd) h.active = false; for (const p of this.pteras) p.active = false; for (const f of this.flock) f.active = false; for (const f of this.flareObjs) f.on = false; this.hazards.clear(); }
  /** Debug and tests: jump to a zone as if its beacon had just been passed. */
  jump(i: number): void { this.clearLife(); this.level.reset(); this.onLevelReset?.(); this.placeAt(i); this.saveSnap(i); }
  stunt(id: StuntId): void { if (this.state !== 'run') return; const p = this.score.stunt(id); this.bus.emit('stunt', { name: id, points: p }); if (id === 'lunge' && this.rex.minD < CONFIG.camera.slowmoDistance) this.bus.emit('slowmo', {}); }
  private hideProp(c: Collider): void { const p = c.ref as Prop | null; if (p && !p.hidden) { p.hidden = true; this.onSmash?.(p, c); } }
  /** A creature runs through something breakable. */
  smash(c: Collider, speed: number, x: number, z: number): void {
    if (c.dead || !c.ref) return; const p = c.ref as Prop; if (speed < 2) return; this.level.hash.remove(c); if (['tree', 'dead', 'palm', 'sapling', 'lamp', 'column'].includes(c.kind) && c.kind !== 'sapling') { p.hidden = true; this.onSmash?.(p, c); this.hazards.fall(c.x, c.z, Math.atan2(c.x - x, c.z - z), (c.y1 - c.y0) * 0.8, 0.35 * p.s, 0, false, 'small', p.t, p.s); this.bus.emit('treeBreak', { x: c.x, y: p.y + 1, z: c.z, h: 6 }); } else { this.hideProp(c); this.bus.emit('treeBreak', { x: c.x, y: p.y + 0.6, z: c.z, h: 1 }); }
  }
  predatorDist(x: number, z: number): number { let d = this.rex.active ? Math.hypot(this.rex.x - x, this.rex.z - z) : 1e9; for (const r of this.pack.all) if (r.active && r.state !== 'flee') d = Math.min(d, Math.hypot(r.x - x, r.z - z)); return d; }
  throwFlare(): boolean {
    if (this.state !== 'run' || this.flares <= 0) return false; const f = this.flareObjs.find((o) => !o.on) ?? this.flareObjs[0]!, c = this.car.cur, bx = -fwdX(c.yaw), bz = -fwdZ(c.yaw); this.flares--; this.stats.flaresUsed++; f.on = true; f.x = c.x + bx * 1.6; f.y = c.y + 1; f.z = c.z + bz * 1.6; f.vx = this.car.vx * 0.35 + bx * 7; f.vy = 6.5; f.vz = this.car.vz * 0.35 + bz * 7; f.t = 0;
    this.flareRow = this.time - this.flareLast < CONFIG.rex.flareResetTime ? this.flareRow + 1 : 0; this.flareLast = this.time; this.bus.emit('flare', { x: f.x, y: f.y, z: f.z }); return true;
  }
  horn(): void { if (this.state !== 'run' || this.hornT > 0) return; this.hornT = 1.4; this.stats.hornUsed++; this.bus.emit('horn', {}); const c = this.car.cur; for (const o of this.flock) if (o.active && o.distCar() < 60) o.startle(); for (const h of this.herd) if (h.active && h.distCar() < 60) h.part = 3.5; if (this.rex.active && this.rex.distCar() < CONFIG.hearing.horn) { this.rex.lastX = c.x; this.rex.lastZ = c.z; this.rex.lastSeen = 0; if (this.rex.state === 'search' || this.rex.state === 'stalk') { this.rex.holdBack = false; this.rex.set('chase'); } } this.director.onHorn(); }
  give(type: PickupType, box = -1): void { const c = this.car.cur; this.collect({ spot: { id: -1, type, x: c.x, y: c.y, z: c.z, zone: this.zone.index, box }, x: c.x, y: c.y, z: c.z, taken: false, pull: 0 }); }
  private collect(p: LivePickup): void { p.taken = true; if (p.spot.id >= 0) this.taken.add(p.spot.id); const r = applyPickup(p.spot.type, this.car.meters, this, p.spot.box); this.stats.pickups++; if (r.combo) this.score.marker(); else if (r.points) this.score.flat(r.points); this.bus.emit('pickup', { type: p.spot.type, wasted: r.wasted, x: p.x, y: p.y, z: p.z }); }
  step(dt: number, input: DriveInput): void {
    if (this.state !== 'run' || this.frozen) return; this.tick++; this.time += dt; this.stats.time += dt; const c = this.car.cur, M = this.car.meters, L = this.level, u = -c.z;
    if (this.tick % 20 === 0) L.ensure(c.x, c.z, 50, 2); if (input.boost && this.car.boosting) this.stats.boosted = true; this.car.step(dt, input); this.stats.topSpeed = Math.max(this.stats.topSpeed, this.car.speed); if (this.car.airborne) this.stats.airTime += dt;
    if (!this.endless) { this.timer = Math.max(0, this.timer - dt); }
    this.hornT = Math.max(0, this.hornT - dt); this.maskT = Math.max(0, this.maskT - dt); this.score.tick(dt); tickDrone(M, this, dt);
    const H = CONFIG.hearing, quiet = 1 - CONFIG.upgrades.quiet * M.up.quiet; this.noise = (H.cruise * clamp(this.car.speed / 15, 0.2, 1.3) + (this.car.boosting ? H.boost : 0) + (this.car.surface === 'wood' ? H.boardwalk : 0)) * quiet + (this.hornT > 0.9 ? H.horn : 0) + (M.invuln > 0.6 ? H.crash : 0);
    if (!this.freezeAI) { this.rex.step(dt); this.pack.step(dt); this.trike.step(dt); for (const h of this.herd) h.step(dt); for (const p of this.pteras) p.step(dt); for (const f of this.flock) f.step(dt); this.director.step(dt); }
    this.hazards.step(dt); this.stepFlares(dt); this.stepPickups(dt);
    const s = Math.min(L.progress(u), L.totalS); if (s > this.maxS) { this.score.distance += s - this.maxS; this.maxS = s; }
    const z = L.zoneAt(u); if (z.index > this.zone.index && u > z.u0 + 4) this.enterZone(z);
    if (M.dead) this.fail('driver'); else if (this.timer <= 0 && !this.endless) this.fail('timer'); else if (!this.endless && u > L.finishU + 13 && c.y > 3.3 && Math.abs(c.x - L.ferry.x) < 9.4) this.win(); else if (this.endless && u > L.totalU - 30) this.win();
  }
  private zoneClean(): void { if (this.car.meters.damageTaken - this.zoneDmg < 0.5) { this.stats.cleanZones.push(this.zone.kind); this.score.cleanZone(); this.bus.emit('stunt', { name: 'clean', points: CONFIG.scoring.clean }); } }
  private enterZone(z: Zone): void { this.zoneClean(); this.zone = z; this.car.meters.checkpoint(); this.zoneDmg = this.car.meters.damageTaken; this.saveSnap(z.index); this.ease = (this.fails.get(z.index) ?? 0) >= CONFIG.director.failsToEase ? 1 - CONFIG.director.easePerFail : 1; this.bus.emit('checkpoint', { index: z.index }); this.director.onZone(z); }
  private fail(c: FailCause): void { this.state = 'failed'; this.failCause = c; }
  private win(): void { this.zoneClean(); this.score.finishRun(this.endless ? 0 : this.timer, this.car.meters.cabin); this.state = 'won'; }
  private stepFlares(dt: number): void { for (const f of this.flareObjs) { if (!f.on) continue; const was = f.t; f.t += dt; f.vy -= 18 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; const g = this.level.ground(f.x, f.z, f.y + 1) + 0.12; if (f.y < g) { f.y = g; f.vy *= -0.3; f.vx *= 0.55; f.vz *= 0.55; } if (was < 0.45 && f.t >= 0.45) { const T = CONFIG.rex.flareTimes; this.pack.scatter(f.x, f.z, 46); if (this.rex.active && Math.hypot(this.rex.x - f.x, this.rex.z - f.z) < 75) this.rex.distract(f.x, f.z, T[Math.min(this.flareRow, T.length - 1)]!); } if (f.t > 7.5) f.on = false; } }
  private stepPickups(dt: number): void { const c = this.car.cur, P = CONFIG.pickups; for (let i = 0; i < this.pickups.length; i++) { const p = this.pickups[i]!; if (p.taken || Math.abs(p.z - c.z) > 40) continue; const g = this.level.ground(p.x, p.z) + 1.15; p.y = Math.max(g, 0.9); const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz), dy = Math.abs(c.y - p.y); if (d < P.magnet && dy < 3.4) { p.pull = Math.min(1, p.pull + dt * 5); const m = P.magnetSpeed * p.pull * dt; p.x += dx / d * Math.min(m, d); p.z += dz / d * Math.min(m, d); } if (d < P.radius && dy < 3) this.collect(p); } }
  /** One repair item per zone, only when it is really needed. */
  offerHelp(): void { const M = this.car.meters, T = CONFIG.director.healThreshold; if (this.healed === this.zone.index) return; const cab = M.cabin < T, wh = Math.min(M.left, M.right) < T; if (!cab && !wh) return; const u = -this.car.cur.z + 62; if (u > this.level.finishU - 60 || u > this.zone.u1) return; this.healed = this.zone.index; const L = this.level, l = L.nearestLane(this.car.cur.x, u), x = L.laneX(l, u) + L.laneLine(l, u) / Math.cos(L.heading(u)); this.pickups.push({ spot: { id: 100000 + this.zone.index, type: cab ? 'glass' : 'wheel', x, y: 0, z: -u, zone: this.zone.index, box: -1 }, x, y: 0, z: -u, taken: false, pull: 0 }); }
  /** Hearing and sight wrapper for the HUD edge glow. */
  threats(out: { a: number; k: number; kind: number }[]): number { let n = 0; const c = this.car.cur, add = (x: number, z: number, r: number, kind: number) => { const d = Math.hypot(x - c.x, z - c.z); if (d < r && n < out.length) { const o = out[n++]!; o.a = wrap(Math.atan2(-(x - c.x), -(z - c.z)) - c.yaw); o.k = 1 - d / r; o.kind = kind; } }; if (this.rex.active) add(this.rex.x, this.rex.z, 85, 0); for (const r of this.pack.all) if (r.active && r.state !== 'flee') add(r.x, r.z, 38, 1); if (this.trike.active && this.trike.state !== 'graze') add(this.trike.x, this.trike.z, 55, 2); for (const p of this.pteras) if (p.active && (p.state === 'warn' || p.state === 'dive')) add(p.bx, p.bz, 45, 3); return n; }
}
