// Headless measurements of the spec's numbers: acceleration, top speeds, surfaces, foot planting, floating. args: seed fork
import { Bus } from '../src/core/events';
import { Sim } from '../src/core/sim';
import { Autopilot } from '../src/vehicle/autopilot';
import { Tumbler } from '../src/vehicle/tumbler';
import { Level } from '../src/world/level';
import type { Actor } from '../src/creatures/actor';
const seed = Number(process.argv[2]), fork = process.argv[3] === '1';
if (seed === 7919 && !fork) { const L = new Level(5), t = new Tumbler(L, new Bus()); t.meters.god = true; L.ensure(0, -80, 200); const go = (boost: boolean, T: number) => { t.place(0, -10, 0); t.meters.charge = 100; let at = 0; for (let i = 0; i < T * 60; i++) { t.cur.x = 0; t.step(1 / 60, { throttle: 1, steer: 0, boost, handbrake: false }); if (!at && t.speed > 21.7) at = i / 60; } return [t.speed.toFixed(1), at.toFixed(1)]; }; console.log('drive: speed after 6 s, time to 21.7 m/s', go(false, 6), 'boost', go(true, 5)); }
const S = new Sim({ seed, mode: 'story', difficulty: 'ranger' }), ap = new Autopilot(); ap.preferFork = fork; S.car.meters.god = true; const slip: Record<string, number> = {}, float: Record<string, number> = {}, seen: Record<string, number> = {}, still: Record<string, number> = {}; const runs = new Map<object, number>(), longest: Record<string, number> = {}; const prev = new Map<object, [number, number, boolean]>();
for (let i = 0; i < 60 * 700 && S.state === 'run'; i++) { S.step(1 / 60, ap.drive(1 / 60, S)); if (i % 30 === 0) S.level.unloadFar(S.car.cur.x, S.car.cur.z, 170);
  for (const a of [S.rex, ...S.pack.all, S.trike, ...S.herd, ...S.flock, ...S.pteras] as Actor[]) { if (!a.active) continue; const k = a.species; seen[k] = (seen[k] ?? 0) + 1; if (!a.gait || a.air > 0.02) { prev.clear(); continue; } const g = S.level.ground(a.x, a.z, a.y + 1.5); float[k] = Math.max(float[k] ?? 0, Math.abs(a.y - g)); const run = Math.abs(a.y - g) > 0.6 ? (runs.get(a) ?? 0) + 1 : 0; runs.set(a, run); longest[k] = Math.max(longest[k] ?? 0, run); if (a.speed > 4 && Math.hypot(a.x - a.px, a.z - a.pz) < 0.01) still[k] = (still[k] ?? 0) + 1;
    for (const f of a.gait.feet) { const p = prev.get(f); if (p && p[2] && f.down) { const d = Math.hypot(f.x - p[0], f.z - p[1]); if (d > 0.02 && d < 3) slip[k] = (slip[k] ?? 0) + 1; } prev.set(f, [f.x, f.z, f.down]); } } }
const r = (o: Record<string, number>, n = 0) => Object.entries(o).map(([k, v]) => k + ' ' + v.toFixed(n)).join(', '); console.log(seed, fork ? 'fork' : 'main', S.state, '| active frames', r(seen), '| planted-foot slips', r(slip) || 'none', '| max body-ground error m', r(float, 2), '| longest run >0.6 m off, frames', r(longest), '| top speed', S.stats.topSpeed.toFixed(1), '| stuck frames', r(still) || 'none');
