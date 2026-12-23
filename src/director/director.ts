import { CONFIG } from '../config';
import { clamp, moveTo, wrap } from '../core/math';
import { Rng } from '../core/rng';
import type { Trigger, Zone } from '../world/level';
import type { Sim } from '../core/sim';
import { ZONE_RADIO } from '../ui/story';
const D = CONFIG.director, R = CONFIG.rex;
/**
 * Paces the run. It owns the tension curve, decides when the rex presses or backs off, fires set pieces,
 * and brings the rex back along a plausible shortcut when it falls too far behind.
 */
export class Director {
  tension = 0; quiet = 0; tired = 0; private sim: Sim; private next = 0; private queue: { t: Trigger; until: number }[] = []; private pressT = 0; private far = 0; private incoming: { t: number; x: number; z: number; warned: boolean } | null = null; private rng = new Rng(5); private seqT = 0; private seq = -1; private lampI = 0; private rexOut = false; private helpT = 0; private lowT = 0; finale = false; doorsOpen = 0; rhythm = 0; private rhythmT = 0; private lastThreat = 0; private calmed = true;
  constructor(sim: Sim) { this.sim = sim; }
  reset(zone: number): void {
    const S = this.sim, z = S.level.zones[zone]!; this.tension = 0; this.quiet = 4; this.tired = 0; this.pressT = 0; this.far = 0; this.incoming = null; this.queue.length = 0; this.rng = new Rng(S.opt.seed + zone * 31 + S.stats.retries); this.next = 0; while (this.next < S.level.triggers.length && S.level.triggers[this.next]!.u < z.u0 - 1) this.next++; this.seqT = 0; this.seq = z.kind === 'garage' ? 0 : -1; this.lampI = 0; this.rexOut = z.kind !== 'garage'; this.finale = false; this.doorsOpen = z.kind === 'garage' ? 0 : 1; this.rhythm = 0; this.helpT = 0; this.lastThreat = 0; this.calmed = true; this.stampede = 0;
    if (z.kind !== 'garage') this.onZone(z, true);
  }
  /** True in the hush before something arrives. */
  get ambush(): boolean { return this.incoming !== null; }
  /** Major threats currently in play. */
  get threats(): number { const S = this.sim; let n = 0; if (S.rex.active && S.rex.distCar() < 65 && ['chase', 'lunge', 'roar', 'recover'].includes(S.rex.state)) n++; if (S.pack.count) n++; if (S.trike.active && S.trike.state !== 'graze' && S.trike.distCar() < 60) n++; if (S.pteras.some((p) => p.active)) n++; return n; }
  onHorn(): void { if (!this.sim.rex.active) this.far = Math.max(this.far, R.shortcutDelay * 0.7); }
  onZone(z: Zone, retry = false): void {
    const S = this.sim; this.helpT = 0; const lines = ZONE_RADIO[z.kind]; if (lines && !S.endless) S.bus.emit('radio', { text: retry ? lines.retry : lines.enter }); else if (S.endless && z.index % 2 === 1) S.bus.emit('radio', { text: `Zone ${z.index + 1}. Still reading you, Wren. Keep rolling.` });
    if (z.kind === 'bamboo') { S.rex.holdBack = true; this.tired = 24; this.quiet = Math.max(this.quiet, 5); } else if (retry || z.kind !== 'forest') { this.tired = Math.max(this.tired, retry ? 9 : 7); }
  }
  step(dt: number): void {
    const S = this.sim, L = S.level, car = S.car, u = -car.cur.z, rex = S.rex; this.quiet = Math.max(0, this.quiet - dt); this.tired = Math.max(0, this.tired - dt); rex.aggr = S.difficulty.rex * (S.endless ? Math.min(1.25, 0.9 + S.zone.index * 0.035) : 1);
    if (this.seq >= 0) this.garage(dt); this.tickHerd(dt);
    // Tension follows danger, and danger follows tension.
    const th = this.threats; this.tension = clamp(this.tension + (th > 0 ? D.tensionRise * th : -D.tensionFall) * dt, 0, 1); if (th > 0) { this.lastThreat += dt; this.calmed = false; } else if (!this.calmed) { this.calmed = true; if (this.lastThreat > 8) this.quiet = Math.max(this.quiet, D.calm); this.lastThreat = 0; }
    this.rexPacing(dt); while (this.next < L.triggers.length && L.triggers[this.next]!.u - 92 < u) { const t = L.triggers[this.next++]!; this.queue.push({ t, until: t.u + 70 }); }
    for (let i = this.queue.length - 1; i >= 0; i--) { const q = this.queue[i]!; if (this.fire(q.t, u)) this.queue.splice(i, 1); else if (u > q.until) this.queue.splice(i, 1); }
    this.helpT += dt; if (this.helpT > 3) { this.helpT = 0; S.offerHelp(); const M = car.meters; this.lowT -= 3; if (this.lowT <= 0 && !S.endless) { if (M.driver < 35) { this.lowT = 60; S.bus.emit('radio', { text: 'You sound hurt. White pouches, green cross. Find one.' }); } else if (S.timer < 90 && S.timer > 80) { this.lowT = 60; S.bus.emit('radio', { text: 'Ninety seconds. I am holding her against the pier with my teeth.' }); } } }
  }
  private garage(dt: number): void {
    const S = this.sim, L = S.level, u = -S.car.cur.z; this.seqT += dt * (u > 70 ? 1.7 : u > 25 ? 1.2 : 1); const T = this.seqT, lamps = L.lamps.filter((l) => l.indoor);
    if (this.lampI < lamps.length && T > 2.6 + this.lampI * 0.72) { const l = lamps[this.lampI++]!; S.bus.emit('lampOut', { x: l.x, y: l.y, z: l.z }); this.onLamp(l.id); }
    this.rhythmT -= dt; if (T > 3.5 && this.rhythmT <= 0 && !this.rexOut) { this.rhythmT = 1.15 - Math.min(0.45, T * 0.03); this.rhythm = clamp(0.3 + (T - 3.5) * 0.09, 0, 1); S.bus.emit('footstep', { species: 'rexfar', x: 0, y: 4, z: 26 - T, weight: 0.35 + this.rhythm * 0.6 }); }
    if (T > 9 && this.doorsOpen < 0.35 && !this.rexOut) { if (Math.floor(T * 1.4) !== Math.floor((T - dt) * 1.4)) { this.doorsOpen += 0.11; S.bus.emit('treeBreak', { x: 0, y: 7, z: 9, h: 0 }); } }
    if (!this.rexOut && (T > 12.4 || u > 135)) { this.rexOut = true; this.doorsOpen = 1; S.bus.emit('treeBreak', { x: 0, y: 6, z: 9, h: 8 }); const r = S.rex, back = Math.max(0, u - 95); r.spawn(clamp(S.car.cur.x, -6, 6), Math.min(12, 12 - back), 0, 'roar'); r.roared = true; S.bus.emit('radio', { text: 'Wren, that is not thunder. Drive.' }); }
    if (this.rexOut && u > L.zones[0]!.u1 + 20) this.seq = -1;
  }
  onLamp: (id: number) => void = () => {};
  /** Alternates pressure and relief, and handles shortcuts. */
  private rexPacing(dt: number): void {
    const S = this.sim, rex = S.rex, car = S.car, c = car.cur, L = S.level; if (!this.rexOut) return; const kind = S.zone.kind, d = rex.active ? rex.distCar() : 1e9;
    S.rexPush = moveTo(S.rexPush, this.finale ? clamp((d - 17) * 0.4, -1, 9) : 0, 4 * dt);
    if (rex.active) {
      if (['chase', 'lunge', 'recover'].includes(rex.state)) this.pressT += dt;
      // After a sustained chase it backs off for at least the calm period.
      if (!this.finale && !rex.holdBack && (this.pressT > 44 || rex.lungeN >= 4) && rex.state === 'chase' && d > 12) { this.pressT = 0; rex.lungeN = 0; rex.holdBack = true; this.tired = D.calm + this.rng.range(1, 7) - S.difficulty.rex * 2; this.quiet = Math.max(this.quiet, 6); }
      if (rex.holdBack && this.tired <= 0) { rex.holdBack = false; this.pressT = 0; if (rex.state === 'stalk') rex.roared = d < 30; }
    }
    if (this.incoming) {
      const I = this.incoming; I.t -= dt; if (!I.warned) { I.warned = true; S.bus.emit('call', { species: 'rex', kind: 'distant', x: I.x, y: c.y + 4, z: I.z }); S.bus.emit('footstep', { species: 'rexfar', x: I.x, y: c.y, z: I.z, weight: 0.5 }); }
      if (I.t <= 0) { const p = this.shortcut(I.x < L.centerX(-I.z) ? -1 : 1); if (p) { rex.spawn(p.x, p.z, Math.atan2(-(c.x - p.x), -(c.z - p.z)), kind === 'bamboo' ? 'stalk' : 'chase'); rex.holdBack = kind === 'bamboo'; this.far = 0; this.incoming = null; } else I.t = 0.6; } return;
    }
    const missing = !rex.active || d > R.shortcutDist; this.far = missing ? this.far + dt * (this.tired > 0 ? 0.15 : 1) : 0; if (rex.active && d > 190) rex.active = false;
    if (this.far > R.shortcutDelay && this.quiet <= (this.finale ? 99 : 0) && this.threats < D.maxThreats && !(kind === 'bamboo' && this.tired > 4)) { const p = this.shortcut(this.rng.sign()); if (p) this.incoming = { t: R.shortcutWarn, x: p.x, z: p.z, warned: false }; }
  }
  /** A spot 60-82 m out that the player cannot currently see. */
  private shortcut(side: number): { x: number; z: number } | null {
    const S = this.sim, c = S.car.cur, L = S.level, u = -c.z; for (let i = 0; i < 14; i++) { const dist = this.rng.range(R.shortcutMin + 2, R.shortcutMax), back = this.finale ? 1 : this.rng.next(), du = back > 0.45 ? -dist * this.rng.range(0.75, 0.98) : dist * this.rng.range(0.35, 0.8), lat = Math.sqrt(Math.max(0, dist * dist - du * du)) * (i % 3 === 2 ? -side : side), uu = u + du; if (uu < 10 || uu > L.finishU - 60) continue; const cx = L.centerX(uu) , x = clamp(c.x + lat, cx - 46, cx + 46), z = -uu, dd = Math.hypot(x - c.x, z - c.z); if (dd < R.shortcutMin) continue; L.ensure(x, z, 8, 4); if (L.height(x, z) < -1.4 && !L.deckAt(x, z, 9)) continue; const a = Math.abs(wrap(Math.atan2(-(x - c.x), -(z - c.z)) - c.yaw)); if (a < 1.0) { if (L.laneDist(x, uu) < 9) continue; const n = L.hash.query((x + c.x) / 2, (z + c.z) / 2, dd / 2, _q); let cover = 0; const dx = x - c.x, dz = z - c.z; for (let k = 0; k < n; k++) { const q = _q[k]!; if (q.r > 0.45 && q.y1 - q.y0 > 4 && Math.abs((q.x - c.x) * dz - (q.z - c.z) * dx) / dd < q.r + 0.8) cover++; } if (cover < 2) continue; } return { x, z }; } return null;
  }
  private fire(t: Trigger, u: number): boolean {
    const S = this.sim, L = S.level, near = t.u - u, busy = this.threats >= D.maxThreats, z = L.zones[t.zone]!, danger = z.danger;
    switch (t.type) {
      case 'rexIntro': return true;
      case 'fog': return true;
      case 'flock': { if (near > 48) return false; const cos = Math.cos(L.heading(t.u)), h = 11 / cos, lane = L.nearestLane(S.car.cur.x, t.u), cx = L.laneX(lane, t.u); S.flock.forEach((f, i) => { const uu = t.u + (i % 4) * 2.6 - 4, x = cx + t.side * (h + (i >> 2) * 2.4 + (i % 3)); L.ensure(x, -uu, 6); f.put(x, -uu, t.side > 0 ? Math.PI / 2 : -Math.PI / 2); }); return true; }
      case 'raptors': if (near > 26 || busy || this.quiet > 3 || S.pack.count) return false; S.pack.spawn(clamp(Math.round(CONFIG.raptor.packMin + danger * 1.2 - 0.9 + (S.difficulty.rex > 1 ? 1 : 0)), 3, S.difficulty.rex < 0.9 ? 3 : 5), t.side || 1); return true;
      case 'rexSmash': case 'treeFall': case 'strike': { const lane = L.nearestLane(S.car.cur.x, t.u), cx = L.laneX(lane, t.u) + (t.side || 1) * lane.halfW, f = S.hazards.findTree(cx, -t.u, 26); this.topple(f ? f.c.x : cx, f ? f.c.z : -t.u, t.type === 'treeFall' ? 1.1 : 0.85, t.type === 'strike'); return true; }
      case 'landslide': if (near > 40) return false; S.hazards.landslide(t.u, t.side || 1); S.bus.emit('call', { species: 'rock', kind: 'slide', x: t.x + 24, y: S.car.cur.y + 12, z: t.z }); if (!S.endless && t.zone === S.zone.index) S.bus.emit('radio', { text: 'The hill is coming down. Read the gaps.' }); return true;
      case 'pipes': if (near > 46) return false; for (let i = 0; i < 4; i++) { const uu = t.u + i * 7, cx = L.laneX(L.nearestLane(S.car.cur.x, uu), uu); S.hazards.rock(cx + t.side * (17 + i * 5), -uu, 0.7, -t.side * (6.5 + i * 0.6), 0, 0.4, 'pipe'); } S.bus.emit('call', { species: 'rock', kind: 'slide', x: t.x, y: 4, z: t.z }); return true;
      case 'ptera': if (near > 30 || busy) return false; S.pteras.forEach((p, i) => { if (i < (danger > 1.3 ? 3 : 2)) p.enter(i); }); return true;
      case 'trike': { if (near > 88) return false; const cos = Math.cos(L.heading(t.u)), x = L.laneX(L.lanes[0]!, t.u + 8) + t.side * 5 / cos; L.ensure(x, -(t.u + 8), 8); S.trike.spawn(x, -(t.u + 8), L.routeYaw(t.u) + Math.PI + t.side * 0.7); return true; }
      case 'herd': { if (near > 57) return false; S.herd.forEach((h, i) => { const uu = t.u + 12 + i * 21 + (i % 2) * 5, s = t.side || 1, x = L.centerX(uu) + s * (7 + (i * 17) % 30) - (i % 3) * s * 6; L.ensure(x, -uu, 14); const dir = s > 0 ? Math.PI / 2 : -Math.PI / 2; h.spawn(x, -uu, dir + (i % 2 ? 0.12 : -0.1)); h.go(dir + (i % 2 ? 0.12 : -0.1)); }); this.stampede = 6.5; if (!S.endless) S.bus.emit('radio', { text: 'Those are the big ones. Mind the feet, not the faces.' }); return true; }
      case 'finale': if (near > 0) return false; this.finale = true; S.rex.holdBack = false; this.tired = 0; this.quiet = 0; if (!S.rex.active || S.rex.distCar() > 90) this.far = 99; else S.rex.set('chase'); S.bus.emit('radio', { text: 'I see your lights! The ramp is coming up. Do not lift your foot!' }); return true;
    } }
  private stampede = 0;
  private topple(tx: number, tz: number, warn: number, burn: boolean): void {
    const S = this.sim, L = S.level, u = -tz, l = L.nearestLane(tx, u), cx = L.laneX(l, u), cos = Math.cos(L.heading(u)), s = Math.sign(cx - tx) || 1, hw = l.id === 0 ? Math.min(l.halfW, 7) : l.halfW, x = cx - s * (hw + 1.4) / cos;
    // Reach only part-way across so at least 5.5 m of the lane stays open.
    S.hazards.snag(x, tz, Math.atan2(s * cos, s * Math.sin(L.heading(u))), Math.max(5, hw * 2 + 1.4 - 5.8), 0.75, warn, burn);
  }
  /** The stampede begins a few seconds after the herd comes into view. */
  tickHerd(dt: number): void { const S = this.sim; if (this.stampede <= 0) return; this.stampede -= dt; if (this.stampede <= 0) { const h = S.herd.filter((q) => q.active); if (!h.length) return; for (const q of h) q.panic = 1; S.bus.emit('call', { species: 'sauropod', kind: 'panic', x: h[0]!.x, y: h[0]!.y + 8, z: h[0]!.z }); this.tired = 0; this.quiet = 0; const r = S.rex; if (!r.active || r.distCar() > 60) { const p = this.shortcut(1); if (p) { r.spawn(p.x, p.z, 0, 'chase'); r.cool = 6; } } else { r.holdBack = false; r.set('chase'); } S.bus.emit('call', { species: 'rex', kind: 'roar', x: r.x, y: r.y + 4, z: r.z }); } }
}
const _q: import('../world/hash').Collider[] = [];
