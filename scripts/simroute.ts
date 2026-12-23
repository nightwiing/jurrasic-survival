import { Level } from '../src/world/level';
import { Tumbler } from '../src/vehicle/tumbler';
import { Autopilot } from '../src/vehicle/autopilot';
import { Bus } from '../src/core/events';
const [seed, fork, trace, maxT] = [Number(process.argv[2]), process.argv[3] === '1', process.argv[4] === '1', Number(process.argv[5] ?? 600)];
const w0 = performance.now(), L = new Level(seed), v = new Tumbler(L, new Bus()), ap = new Autopilot(); ap.preferFork = fork; v.meters.god = true;
let hits = 0; const kinds: Record<string, number> = {}; v.onHitProp = (c) => { hits++; kinds[c.kind] = (kinds[c.kind] ?? 0) + 1; };
v.place(0, -14, 0); let t = 0, z = -1, zt = 0, rec = 0; const times: string[] = [], recAt: string[] = [];
for (let i = 0; t < maxT && -v.cur.z < L.finishU + 12; i++) {
  if (i % 30 === 0) { L.ensure(v.cur.x, v.cur.z, 45); L.unloadFar(v.cur.x, v.cur.z, 140); }
  const I = ap.update(1 / 60, v, L); v.step(1 / 60, I); t += 1 / 60; const u = -v.cur.z, Z = L.zoneAt(u);
  if (trace && i % 20 === 0) console.log(t.toFixed(0), Z.kind, 'u', (u - Z.u0) | 0, 'v', v.speed.toFixed(1), 'top', v.topNow.toFixed(0), v.surface, 'thr', I.throttle.toFixed(1), 'st', I.steer.toFixed(2), 'y', v.cur.y.toFixed(1), 'roll', v.cur.roll.toFixed(2), 'lane', L.nearestLane(v.cur.x, u).id, (v.cur.x - L.laneX(L.nearestLane(v.cur.x, u), u)).toFixed(1),  (v.cur.yaw-L.laneYaw(L.nearestLane(v.cur.x,u),u)).toFixed(2), v.airborne ? "air" : "", v.stuck.toFixed(1), 'hits', hits);
  if (ap.recoveries > rec) { rec = ap.recoveries; recAt.push(`${Z.kind}@${(u - Z.u0) | 0}/${(Z.u1 - Z.u0) | 0}`); }
  if (Z.index !== z) { if (z >= 0) times.push((t - zt).toFixed(0)); z = Z.index; zt = t; }
}
times.push((t - zt).toFixed(0));
console.log(seed, fork ? 'fork' : 'main', -v.cur.z >= L.finishU + 12 ? 'DONE' : 'FAIL@' + L.zoneAt(-v.cur.z).kind + ((-v.cur.z - L.zoneAt(-v.cur.z).u0) | 0), 't', t.toFixed(0), times.join(','), 'rec', recAt.join(' '), 'hits', JSON.stringify(kinds), 'y', v.cur.y.toFixed(1), 'cpu', ((performance.now() - w0) / 1000).toFixed(1));
