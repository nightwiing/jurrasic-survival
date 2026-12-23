import type { RunStats } from '../core/sim';
import type { SaveData } from '../core/save';
import type { Score, Rank } from './scoring';
import type { DifficultyId } from '../config';
export interface RunSummary { mode: 'story' | 'endless' | 'daily'; difficulty: DifficultyId; won: boolean; rank: Rank; score: Score; stats: RunStats; distance: number; timer: number; scrap: number }
export interface Achievement { id: string; name: string; text: string; unlock?: string; test: (r: RunSummary, s: SaveData) => boolean }
const fin = (r: RunSummary) => r.won && r.mode !== 'endless';
/** Every achievement is evaluated once, when a run ends. */
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'ferry', name: 'On the Boat', text: 'Finish a Story Run.', unlock: 'paint:1', test: (r) => r.mode === 'story' && r.won },
  { id: 'noboost', name: 'No Hurry', text: 'Finish without boosting.', unlock: 'light:2', test: (r) => fin(r) && !r.stats.boosted },
  { id: 'boxes', name: 'The Whole Record', text: 'Recover all 12 Black Boxes.', unlock: 'paint:4', test: (_r, s) => s.boxes.length >= 12 },
  { id: 'noflares', name: 'Lights Out', text: 'Finish without throwing a flare.', unlock: 'paint:3', test: (r) => fin(r) && r.stats.flaresUsed === 0 },
  { id: 'bamboo', name: 'Not a Leaf', text: 'Clear the Bamboo Maze without damage.', unlock: 'paint:2', test: (r) => r.stats.cleanZones.includes('bamboo') },
  { id: 'clean3', name: 'Careful Hands', text: 'Clear three zones without damage in one run.', test: (r) => r.stats.cleanZones.length >= 3 },
  { id: 'bait', name: 'Introductions', text: 'Bait the Triceratops into the Tyrannosaurus.', test: (r) => r.score.counts.bait > 0 },
  { id: 'under', name: 'Low Bridge', text: 'Drive under three sauropods in one run.', test: (r) => r.score.counts.under >= 3 },
  { id: 'lunge', name: 'Almost Dinner', text: 'Dodge three lunges in one run.', test: (r) => r.score.counts.lunge >= 3 },
  { id: 'raptors', name: 'Pest Control', text: 'Shake eight raptors in one run.', test: (r) => r.score.counts.raptor >= 8 },
  { id: 'combo', name: 'In the Groove', text: 'Reach a 5x combo.', unlock: 'light:1', test: (r) => r.score.bestCombo >= 5 },
  { id: 'gold', name: 'Gold Standard', text: 'Earn Gold or better.', test: (r) => fin(r) && (r.rank === 'Gold' || r.rank === 'Apex') },
  { id: 'apexrank', name: 'Top of the Chain', text: 'Earn the Apex rank.', unlock: 'paint:5', test: (r) => fin(r) && r.rank === 'Apex' },
  { id: 'oneshot', name: 'One Tide', text: 'Finish without a single retry.', test: (r) => fin(r) && r.stats.retries === 0 },
  { id: 'hard', name: 'Night Shift Legend', text: 'Finish on Apex difficulty.', test: (r) => fin(r) && r.difficulty === 'apex' },
  { id: 'early', name: 'Early for Once', text: 'Finish with six minutes to spare.', test: (r) => fin(r) && r.timer >= 360 },
  { id: 'endless', name: 'Until Morning', text: 'Travel 4 km in Endless Night.', unlock: 'light:3', test: (r) => r.mode === 'endless' && r.distance >= 4000 },
  { id: 'daily', name: 'Storm Chaser', text: 'Finish a Daily Storm.', test: (r) => r.mode === 'daily' && r.won },
  { id: 'scrap', name: 'Magpie', text: 'Collect 100 Scrap in one run.', test: (r) => r.scrap >= 100 },
];
/** Returns the newly earned achievements and records them in the save. */
export function award(r: RunSummary, s: SaveData): Achievement[] { const n = ACHIEVEMENTS.filter((a) => !s.achievements.includes(a.id) && a.test(r, s)); for (const a of n) s.achievements.push(a.id); return n; }
export const unlocked = (s: SaveData, kind: 'paint' | 'light', i: number): boolean => i === 0 || s.achievements.some((id) => ACHIEVEMENTS.find((a) => a.id === id)?.unlock === `${kind}:${i}`);
export const unlockSource = (kind: 'paint' | 'light', i: number): Achievement | undefined => ACHIEVEMENTS.find((a) => a.unlock === `${kind}:${i}`);
