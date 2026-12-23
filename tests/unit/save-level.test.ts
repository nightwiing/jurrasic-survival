import { describe, expect, it } from 'vitest';
import { defaultSave, migrate, SAVE_KEY, SAVE_VERSION, SaveFile, type Store } from '../../src/core/save';
import { Sim } from '../../src/core/sim';
import { RECORDINGS } from '../../src/ui/story';
import { Level } from '../../src/world/level';
const mem = (init?: string): Store & { v: string | null } => ({ v: init ?? null, getItem() { return this.v; }, setItem(_k, v) { this.v = v; }, removeItem() { this.v = null; } });
describe('save data', () => {
  it('migrates version 1', () => { const d = migrate({ version: 1, scrap: 70, blackBoxes: [1, 2], bestScore: 900, settings: { volume: 0.3, assist: true } }); expect(d).toMatchObject({ version: SAVE_VERSION, scrap: 70, boxes: [1, 2] }); expect(d.best.story!.score).toBe(900); expect(d.settings.master).toBe(0.3); expect(d.settings.assist).toBe(0.5); });
  it('drops broken values and keeps good ones', () => { const d = migrate({ version: 3, scrap: 'lots', upgrades: { glass: 2, wheels: null }, settings: { shake: NaN, units: 'imperial' } }); expect(d.scrap).toBe(0); expect(d.upgrades.glass).toBe(2); expect(d.upgrades.wheels).toBe(0); expect(d.settings.shake).toBe(1); expect(d.settings.units).toBe('imperial'); });
  it('falls back on junk, blocked or full storage', () => { expect(new SaveFile(mem('{oops')).data).toEqual(defaultSave()); expect(new SaveFile(null).data).toEqual(defaultSave()); const s = new SaveFile({ getItem: () => null, setItem: () => { throw new Error('full'); }, removeItem: () => undefined }); expect(() => s.write()).not.toThrow(); });
  it('round trips', () => { const m = mem(), a = new SaveFile(m); a.data.scrap = 42; a.data.best['story-ranger'] = { score: 5, rank: 'Bronze', time: 1, date: '', difficulty: 'ranger', mode: 'story', seed: 1 }; a.write(); expect(new SaveFile(m).data).toEqual(a.data); expect(SAVE_KEY).toBeTruthy(); });
});
describe('seeded generation', () => {
  const sig = (L: Level) => { L.ensure(0, -500, 60); return JSON.stringify([L.zones, L.pickups, L.triggers, [...L.chunks.values()].map((c) => [c.cx, c.cz, c.props.length, Array.from(c.h.slice(0, 40))])]); };
  it('repeats for a seed and differs between seeds', () => { expect(sig(new Level(42))).toBe(sig(new Level(42))); expect(sig(new Level(42))).not.toBe(sig(new Level(43))); });
  it('honours the route plan and pickup counts', () => { for (const seed of [1, 99, 23757, 777]) { const L = new Level(seed), n = (t: string, z?: number) => L.pickups.filter((p) => p.type === t && (z === undefined || p.zone === z)).length; expect(L.zones.map((z) => z.kind)).toEqual(['garage', 'forest', 'valley', 'bamboo', 'ridge', 'dock']); expect(Math.abs(L.totalS - 6400)).toBeLessThan(20); expect(new Set(L.pickups.filter((p) => p.type === 'box').map((p) => p.box)).size).toBe(12); for (let z = 1; z < 6; z++) { expect(n('box', z), `boxes zone ${z}`).toBeGreaterThanOrEqual(2); expect(n('glass', z)).toBeGreaterThanOrEqual(1); expect(n('flare', z)).toBeGreaterThanOrEqual(1); } } });
  it('recordings are 40 to 70 words', () => { expect(RECORDINGS).toHaveLength(12); for (const r of RECORDINGS) { const w = r.text.split(/\s+/).length; expect(w, r.title).toBeGreaterThanOrEqual(40); expect(w, r.title).toBeLessThanOrEqual(70); } });
});
describe('checkpoints', () => {
  it('restores the beacon snapshot with minimum meters and no spent pickups returned', () => { const S = new Sim({ seed: 5, mode: 'story', difficulty: 'ranger' }); S.jump(2); S.score.flat(300); S.car.meters.driver = 0; S.step(1 / 60, { throttle: 0, steer: 0, boost: false, handbrake: false }); expect(S.state).toBe('failed'); S.retry(); expect(S.state).toBe('run'); expect(S.zone.index).toBe(2); expect(S.score.pickups).toBe(0); expect(S.car.meters.driver).toBeGreaterThanOrEqual(60); expect(S.stats.retries).toBe(1); });
  it('eases the rex by 15% after two failures at one beacon', () => { const S = new Sim({ seed: 5, mode: 'story', difficulty: 'ranger' }); S.retry(); expect(S.ease).toBe(1); S.retry(); expect(S.ease).toBeCloseTo(0.85); });
});
