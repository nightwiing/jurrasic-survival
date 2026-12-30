import type { DifficultyId, QualityId } from '../config';
import type { Upgrades } from '../vehicle/meters';
import { NO_UPGRADES } from '../vehicle/meters';
import { DEFAULT_KEYS, type Action } from './input';
export interface Settings { master: number; music: number; effects: number; ambience: number; shake: number; reduceFlash: boolean; motionBlur: boolean; bloom: boolean; vignette: boolean; grain: boolean; grade: boolean; subtitles: boolean; textSize: number; assist: number; brightness: number; quality: QualityId; autoScale: boolean; brightPickups: boolean; hudFade: boolean; units: 'metric' | 'imperial'; difficulty: DifficultyId; keys: Record<Action, string[]> }
export interface RunRecord { score: number; rank: string; time: number; date: string; difficulty: DifficultyId; mode: string; seed: number }
export interface SaveData { version: number; scrap: number; upgrades: Upgrades; paint: number; light: number; boxes: number[]; achievements: string[]; finished: boolean; taught: boolean; best: Record<string, RunRecord>; history: RunRecord[]; daily: Record<string, number>; totals: { runs: number; wins: number; distance: number; nearMiss: number; lunges: number; under: number; bait: number; raptors: number; scrap: number }; settings: Settings }
export const SAVE_VERSION = 3, SAVE_KEY = 'last-ferry-save';
export const defaultSettings = (): Settings => ({ master: 0.8, music: 0.7, effects: 0.9, ambience: 0.8, shake: 1, reduceFlash: false, motionBlur: true, bloom: true, vignette: true, grain: true, grade: true, subtitles: true, textSize: 1, assist: 0, brightness: 1, quality: 'medium', autoScale: true, brightPickups: false, hudFade: true, units: 'metric', difficulty: 'ranger', keys: structuredClone(DEFAULT_KEYS) });
export const defaultSave = (): SaveData => ({ version: SAVE_VERSION, scrap: 0, upgrades: { ...NO_UPGRADES }, paint: 0, light: 0, boxes: [], achievements: [], finished: false, taught: false, best: {}, history: [], daily: {}, totals: { runs: 0, wins: 0, distance: 0, nearMiss: 0, lunges: 0, under: 0, bait: 0, raptors: 0, scrap: 0 }, settings: defaultSettings() });
type Raw = Record<string, unknown>;
const isObj = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Each step upgrades one version. v1 stored a flat `blackBoxes` list; v2 kept a single volume and a boolean steering assist. */
const STEPS: Record<number, (d: Raw) => void> = {
  1: (d) => { d.boxes = Array.isArray(d.blackBoxes) ? d.blackBoxes : []; delete d.blackBoxes; d.best = typeof d.bestScore === 'number' ? { story: { score: d.bestScore, rank: 'Bronze', time: 0, date: '', difficulty: 'ranger', mode: 'story', seed: 0 } } : {}; delete d.bestScore; },
  2: (d) => { const s = isObj(d.settings) ? d.settings : (d.settings = {} as Raw) as Raw; if (typeof s.volume === 'number') { s.master = s.volume; delete s.volume; } if (typeof s.assist === 'boolean') s.assist = s.assist ? 0.5 : 0; },
};
/** Copies known keys of matching type from `src` over defaults, recursively. Unknown or broken values are dropped. */
function merge<T>(def: T, src: unknown): T {
  if (Array.isArray(def)) return (Array.isArray(src) ? src : def) as T; if (isObj(def)) { if (!isObj(src)) return def; const out: Raw = { ...def }; const open = Object.keys(def).length === 0; for (const k of open ? Object.keys(src) : Object.keys(def)) out[k] = open ? src[k] : merge((def as Raw)[k], src[k]); return out as T; } return (typeof src === typeof def && !(typeof src === 'number' && !Number.isFinite(src)) ? src : def) as T;
}
export function migrate(raw: unknown): SaveData { if (!isObj(raw)) return defaultSave(); const d = structuredClone(raw) as Raw; let v = typeof d.version === 'number' ? d.version : 1; if (v > SAVE_VERSION) return { ...merge(defaultSave(), d), version: SAVE_VERSION }; while (v < SAVE_VERSION) { STEPS[v]?.(d); v++; } d.version = SAVE_VERSION; return merge(defaultSave(), d); }
export interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }
function browserStore(): Store | null { try { const s = window.localStorage; s.setItem('lf-test', '1'); s.removeItem('lf-test'); return s; } catch { return null; } }
/** Persists to localStorage; silently keeps working in memory when storage is blocked or corrupt. */
export class SaveFile {
  data: SaveData; readonly persistent: boolean; private store: Store | null;
  constructor(store: Store | null = browserStore()) { this.store = store; this.persistent = !!store; let raw: unknown = null; try { const t = store?.getItem(SAVE_KEY); raw = t ? JSON.parse(t) : null; } catch { raw = null; } this.data = migrate(raw); }
  write(): void { try { this.store?.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch { /* full or blocked: keep playing from memory */ } }
}
