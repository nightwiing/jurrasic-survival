import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config';
import { applyPickup, tickDrone, type PickupState } from '../../src/pickups/pickups';
import { ACHIEVEMENTS, award, unlocked, type RunSummary } from '../../src/scoring/achievements';
import { rankFor, Score } from '../../src/scoring/scoring';
import { crashDamage, hitSide, Meters } from '../../src/vehicle/meters';
import { defaultSave } from '../../src/core/save';
const st = (): PickupState => ({ flares: 1, maxFlares: 3, scrap: 0, droneT: 0, maskT: 0, boxes: new Set() });
describe('damage', () => {
  it('is zero below 5 m/s and full at top speed', () => { expect(crashDamage(4.9)).toBe(0); expect(crashDamage(22)).toBeCloseTo(CONFIG.damage.crashMax); expect(crashDamage(40)).toBeCloseTo(CONFIG.damage.crashMax); });
  it('makes glancing hits about a third', () => expect(crashDamage(22, 0.2) / crashDamage(22, 1)).toBeCloseTo(0.33));
  it('knows sides', () => { expect(hitSide(0)).toBe('front'); expect(hitSide(1.5)).toBe('left'); expect(hitSide(-1.5)).toBe('right'); expect(hitSide(3.1)).toBe('rear'); });
  it('wears the wheel on the side that was hit', () => { const m = new Meters(); m.hit(20, 1.5); expect(m.left).toBeLessThan(100); expect(m.right).toBe(100); });
  it('gives one second of invulnerability after a major hit', () => { const m = new Meters(); m.hit(20, 0); const c = m.cabin; m.hit(20, 0); expect(m.cabin).toBe(c); m.tick(1.01); m.hit(20, 0); expect(m.cabin).toBeLessThan(c); });
  it('passes a quarter of heavy hits to the driver while the cabin holds', () => { const m = new Meters(); m.hit(40, 0); expect(m.cabin).toBe(60); expect(m.driver).toBe(90); });
  it('passes everything to the driver once the cabin is gone', () => { const m = new Meters(); m.cabin = 0; m.hit(40, 0); expect(m.driver).toBe(60); m.tick(2); m.hit(80, 0); expect(m.dead).toBe(true); });
  it('lets Shock Plating absorb exactly one hit', () => { const m = new Meters(); m.shield = true; expect(m.hit(45, 0).absorbed).toBe(true); expect(m.cabin).toBe(100); m.tick(2); m.hit(45, 0); expect(m.cabin).toBe(55); });
  it('crack stages follow the Cabin meter', () => { const m = new Meters(); expect([100, 75, 50, 25, 0].map((c) => { m.cabin = c; return m.stage; })).toEqual([0, 1, 2, 3, 4]); });
  it('spends and refills Charge', () => { const m = new Meters(); m.drain(1); expect(m.charge).toBe(80); m.regen(1, false); expect(m.charge).toBe(84); m.regen(1, true); expect(m.charge).toBe(92); });
  it('retry floors never lower a meter', () => { const m = new Meters(); m.cabin = 10; m.left = 90; m.driver = 5; m.floorForRetry(); expect([m.cabin, m.left, m.driver]).toEqual([50, 90, 60]); });
  it('every upgrade level reduces what it should', () => { const a = new Meters(), b = new Meters(); b.up = { ...b.up, glass: 3, wheels: 3, battery: 3 }; a.hit(30, 1.5); b.hit(30, 1.5); expect(b.cabin).toBeGreaterThan(a.cabin); expect(b.left).toBeGreaterThan(a.left); a.drain(1); b.drain(1); expect(b.charge).toBeGreaterThan(a.charge); });
});
describe('scoring and combo', () => {
  it('raises the multiplier by half a step up to five', () => { const s = new Score(); expect(s.stunt('nearMiss')).toBe(50); expect(s.stunt('nearMiss')).toBe(75); for (let i = 0; i < 20; i++) s.stunt('nearMiss'); expect(s.combo).toBe(5); });
  it('expires after five seconds or on damage', () => { const s = new Score(); s.stunt('lunge'); s.tick(4.9); expect(s.combo).toBe(1.5); s.tick(0.2); expect(s.combo).toBe(1); s.stunt('lunge'); s.breakCombo(); expect(s.combo).toBe(1); });
  it('multiplies markers but not other pickups or distance', () => { const s = new Score(); s.stunt('nearMiss'); s.stunt('nearMiss'); expect(s.marker()).toBe(100); expect(s.flat(500)).toBe(500); s.distance = 100; expect(s.total).toBe(50 + 75 + 100 + 500 + 100); });
  it('pays time and cabin at the end', () => { const s = new Score(); expect(s.finishRun(61, 40)).toEqual({ time: 610, cabin: 400 }); });
  it('ranks', () => { const r = CONFIG.scoring.ranks; expect([0, r.silver, r.gold, r.apex].map(rankFor)).toEqual(['Bronze', 'Silver', 'Gold', 'Apex']); });
  it('survives a checkpoint round trip', () => { const s = new Score(); s.stunt('bait'); s.marker(); s.distance = 12; const t = new Score(); t.load(s.save()); expect(t.total).toBe(s.total); expect(t.counts.bait).toBe(1); });
});
describe('pickups', () => {
  it('repairs the worse wheel', () => { const m = new Meters(); m.left = 80; m.right = 30; applyPickup('wheel', m, st()); expect([m.left, m.right]).toEqual([80, 70]); });
  it('pays 25 points when it would do nothing', () => { const m = new Meters(); for (const t of ['glass', 'wheel', 'med', 'power', 'drone'] as const) expect(applyPickup(t, m, st())).toMatchObject({ wasted: true, points: 25 }); const s = st(); s.flares = 3; expect(applyPickup('flare', m, s).wasted).toBe(true); });
  it('applies every type', () => { const m = new Meters(), s = st(); m.cabin = m.driver = m.charge = 20; applyPickup('glass', m, s); applyPickup('med', m, s); applyPickup('power', m, s); applyPickup('flare', m, s); applyPickup('scrap', m, s); applyPickup('mask', m, s); applyPickup('shield', m, s); applyPickup('drone', m, s); expect(applyPickup('box', m, s, 4).points).toBe(500); expect([m.cabin, m.driver, m.charge, s.flares, s.scrap, s.maskT, m.shield, s.droneT, s.boxes.has(4)]).toEqual([50, 55, 70, 2, 5, 10, true, 8, true]); });
  it('drone repairs 40 over eight seconds', () => { const m = new Meters(), s = st(); m.cabin = 20; s.droneT = 8; for (let i = 0; i < 600; i++) tickDrone(m, s, 1 / 60); expect(m.cabin).toBeCloseTo(60); expect(s.droneT).toBe(0); });
});
describe('achievements', () => {
  const run = (o: Partial<RunSummary> = {}): RunSummary => ({ mode: 'story', difficulty: 'ranger', won: true, rank: 'Bronze', score: new Score(), stats: { topSpeed: 0, boosted: false, flaresUsed: 0, hornUsed: 0, crashes: 0, hits: 0, retries: 0, pickups: 0, cleanZones: [], time: 0, airTime: 0, recovers: 0 }, distance: 0, timer: 0, scrap: 0, ...o });
  it('has at least fifteen with unique ids', () => { expect(ACHIEVEMENTS.length).toBeGreaterThanOrEqual(15); expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length); });
  it('awards once and unlocks cosmetics', () => { const s = defaultSave(); expect(unlocked(s, 'paint', 1)).toBe(false); expect(award(run(), s).map((a) => a.id)).toEqual(expect.arrayContaining(['ferry', 'noboost', 'noflares', 'oneshot'])); expect(unlocked(s, 'paint', 1)).toBe(true); expect(award(run(), s)).toEqual([]); });
  it('every locked cosmetic has a source', () => { for (let i = 1; i < 6; i++) expect(ACHIEVEMENTS.some((a) => a.unlock === `paint:${i}`)).toBe(true); for (let i = 1; i < 4; i++) expect(ACHIEVEMENTS.some((a) => a.unlock === `light:${i}`)).toBe(true); });
});
