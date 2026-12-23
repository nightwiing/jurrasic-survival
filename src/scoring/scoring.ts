import { CONFIG } from '../config';
export type StuntId = 'nearMiss' | 'lunge' | 'under' | 'bait' | 'raptor';
export const STUNT_NAMES: Record<StuntId, string> = { nearMiss: 'Near miss', lunge: 'Lunge dodged', under: 'Under the giant', bait: 'Baited!', raptor: 'Raptor shaken' };
export type Rank = 'Bronze' | 'Silver' | 'Gold' | 'Apex';
const S = CONFIG.scoring;
/** Points and combo. Combo multiplies stunts and Survey Markers only. */
export class Score {
  distance = 0; stunts = 0; markers = 0; bonus = 0; pickups = 0; finish = 0; combo = 1; comboT = 0; bestCombo = 1; counts: Record<StuntId, number> = { nearMiss: 0, lunge: 0, under: 0, bait: 0, raptor: 0 };
  get total(): number { return Math.round(this.distance * S.perMetre + this.stunts + this.markers + this.bonus + this.pickups + this.finish); }
  tick(dt: number): void { if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.breakCombo(); } }
  breakCombo(): void { this.combo = 1; this.comboT = 0; }
  /** Pays at the current multiplier, then raises it. */
  stunt(id: StuntId): number { const pts = Math.round(S[id] * this.combo); this.stunts += pts; this.counts[id]++; this.combo = Math.min(S.comboMax, this.combo + S.comboStep); this.comboT = S.comboTime; this.bestCombo = Math.max(this.bestCombo, this.combo); return pts; }
  marker(): number { const p = Math.round(CONFIG.pickups.marker * this.combo); this.markers += p; return p; }
  flat(p: number): number { this.pickups += p; return p; }
  cleanZone(): number { this.bonus += S.clean; return S.clean; }
  finishRun(seconds: number, cabin: number): { time: number; cabin: number } { const t = Math.round(Math.max(0, seconds) * S.timeBonus), c = Math.round(Math.max(0, cabin) * S.cabinBonus); this.finish = t + c; return { time: t, cabin: c }; }
  save(): number[] { return [this.distance, this.stunts, this.markers, this.bonus, this.pickups, this.bestCombo, ...Object.values(this.counts)]; }
  load(a: number[]): void { [this.distance, this.stunts, this.markers, this.bonus, this.pickups, this.bestCombo] = a as [number, number, number, number, number, number]; (Object.keys(this.counts) as StuntId[]).forEach((k, i) => (this.counts[k] = a[6 + i] ?? 0)); this.finish = 0; this.breakCombo(); }
}
/** Any finish is at least Bronze. */
export function rankFor(total: number): Rank { const r = S.ranks; return total >= r.apex ? 'Apex' : total >= r.gold ? 'Gold' : total >= r.silver ? 'Silver' : 'Bronze'; }
