import { expect, it } from 'vitest';
import { Bus } from '../../src/core/events';
import { Autopilot } from '../../src/vehicle/autopilot';
import { Tumbler } from '../../src/vehicle/tumbler';
import { Level } from '../../src/world/level';
/** Drives a bare level with the autopilot: proves no lane is blocked. */
export function drive(seed: number, fork: boolean): { done: boolean; t: number; recoveries: number; zones: number } {
  const L = new Level(seed), v = new Tumbler(L, new Bus()), ap = new Autopilot(), seen = new Set<number>(); ap.preferFork = fork; v.meters.god = true; v.place(0, -14, 0); let t = 0;
  while (t < 900 && -v.cur.z < L.finishU + 12) { if ((t * 60 | 0) % 30 === 0) { L.ensure(v.cur.x, v.cur.z, 45); L.unloadFar(v.cur.x, v.cur.z, 140); seen.add(L.zoneAt(-v.cur.z).index); } v.step(1 / 60, ap.update(1 / 60, v, L)); t += 1 / 60; }
  return { done: -v.cur.z >= L.finishU + 12, t, recoveries: ap.recoveries, zones: seen.size };
}
export function suite(from: number, to: number, fork: boolean): void { for (let s = from; s <= to; s++) it(`seed ${s * 7919} ${fork ? 'by the forks' : 'on the main lane'}`, () => { const r = drive(s * 7919, fork); expect(r.done).toBe(true); expect(r.zones).toBe(6); expect(r.recoveries).toBeLessThan(5); }); }
