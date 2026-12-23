import { CONFIG, type DifficultyId } from '../config';
import { DebugPanel } from '../debug/panel';
import { award, type Achievement, type RunSummary } from '../scoring/achievements';
import { rankFor } from '../scoring/scoring';
import { CSS } from '../ui/style';
import { Hud } from '../ui/hud';
import { Menus } from '../ui/menus';
import { ENDINGS, INTRO, RECORDINGS, TIPS } from '../ui/story';
import type { GameMode } from '../world/level';
import { Game } from './game';
import { SaveFile } from './save';

export const STORY_SEED = 23757;
/** Same storm for everyone on the same calendar day. */
export const dailySeed = (d = new Date()): number => { let h = 2166136261; for (const c of dayKey(d)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const dayKey = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export type Phase = 'boot' | 'title' | 'garage' | 'intro' | 'run' | 'paused' | 'failed' | 'ending' | 'results';
/** Game flow: title, garage, intro, run, retry, endings, results. */
export class App {
  readonly save = new SaveFile(); readonly game: Game; readonly ui = document.createElement('div'); readonly hud: Hud; readonly menus: Menus; readonly debug: DebugPanel | null = null; phase: Phase = 'boot'; mode: GameMode = 'story'; private last = 0; private lineT = 0; private lines: string[] = []; private lineI = 0; private lineDone: (() => void) | null = null; private failT = 0; private busy = false; summary: RunSummary | null = null; fresh: Achievement[] = []; lastRetryMs = 0; private boxSeen = 0; private banked = false;
  constructor(root: HTMLElement) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.append(st); this.ui.id = 'ui'; root.append(this.ui); this.game = new Game(root, this.save.data.settings); this.hud = new Hud(this.game, this.ui); this.menus = new Menus(this); this.hud.onTaught = () => { this.save.data.taught = true; this.save.write(); }; const g = this.game;
    g.input.onAny = () => { g.audio.start(); g.audio.setVolumes(this.save.data.settings); }; g.input.onDevice = () => { this.menus.refreshHints(); if (this.phase === 'run') this.hud.show(true); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.lostFocus(); else if (this.phase !== 'paused') g.audio.suspend(false); }); addEventListener('blur', () => this.lostFocus()); addEventListener('focus', () => { if (this.phase !== 'paused') g.audio.suspend(false); });
    g.bus.on('pickup', (e) => { if (e.type === 'box') this.foundBox(); });
    if (new URLSearchParams(location.search).get('debug') === '1') this.debug = new DebugPanel(this);
  }
  private lostFocus(): void { if (this.phase === 'run') this.pause(); if (document.hidden) this.game.audio.suspend(true); }
  private foundBox(): void { const D = this.save.data; let n = 0; for (const b of this.game.sim.boxes) if (!D.boxes.includes(b)) { D.boxes.push(b); n = b + 1; } if (n) { D.boxes.sort((a, b) => a - b); this.boxSeen++; this.save.write(); this.menus.toast(`<b>Black Box ${n} of 12</b><br><span class="small">${RECORDINGS[n - 1]!.title}. Play it from the Black Boxes menu.</span>`); } }
  /** Loads everything up front with a progress bar. */
  async boot(progress: (k: number) => void): Promise<void> { const g = this.game; g.load({ seed: STORY_SEED, mode: 'story', difficulty: this.save.data.settings.difficulty }); g.applySettings(); progress(0.25); let i = 0; for (const _ of g.creatures.warm()) { void _; progress(0.25 + 0.1 * ++i); await new Promise((r) => setTimeout(r)); } this.title(); g.creatures.group.children.forEach((c) => (c.visible = true)); try { g.R.gl.compile(g.scene, g.cam.cam); } catch { /* shaders then compile on first use */ } g.creatures.group.children.forEach((c) => (c.visible = false)); progress(1); requestAnimationFrame(this.loop); }
  private loop = (now: number): void => { const dt = Math.min(0.1, Math.max(0.0001, (now - this.last) / 1000)); this.last = now; try { this.tick(dt); this.game.frame(dt); } finally { requestAnimationFrame(this.loop); } };
  private music(m: 'menu' | 'run' | 'dawn' | 'fail' | 'off'): void { this.musicMode = m; } private musicMode: 'menu' | 'run' | 'dawn' | 'fail' | 'off' = 'menu';
  /** Runs `f` while the screen is black. */
  private cut(f: () => void): void { if (this.busy) return; this.busy = true; const g = this.game; g.fadeTo = 0; window.setTimeout(() => { g.fade = 0; f(); g.fadeTo = 1; this.busy = false; }, 320); }
  private tick(dt: number): void {
    const g = this.game, S = g.sim, I = g.input; if (g.audio.music) g.audio.music.mode = this.musicMode; this.debug?.update(dt);
    if (this.phase === 'run') {
      if (I.hit('pause')) { this.pause(); return; } if (I.hit('camera')) g.toggleCamera(); if (I.hit('flare') && !S.throwFlare() && S.flares <= 0) g.audio.ui('deny'); if (I.hit('horn')) S.horn(); if (I.hit('recover') && S.car.canRecover) S.car.recover(); this.hud.update(dt);
      if (S.state === 'won') this.finish(); else if (S.state === 'failed') this.failed();
    } else if (this.phase === 'paused') { if (I.hit('pause')) this.resume(); }
    else if (this.phase === 'title') { const z = S.level.zones[1]!; if (-S.car.cur.z > z.u1 - 60 || S.state !== 'run' || g.ap.recoveries > 1) this.attract(); }
    else if (this.phase === 'intro' || this.phase === 'ending') { this.lineT -= dt; if (this.lineT <= 0) this.nextLine(); }
    else if (this.phase === 'failed' && this.failT > 0) { this.failT -= dt; if (this.failT <= 0) this.menus.fail(S.failCause, this.tip()); }
  }
  private attract(): void { const g = this.game, S = g.sim; g.ap.recoveries = 0; S.jump(1); S.state = 'run'; S.car.meters.reset(); S.car.meters.god = true; g.resetViews(); const u = -S.car.cur.z; S.car.vz = -14; S.rex.spawn(S.level.centerX(u - 15), -(u - 15), S.level.routeYaw(u - 15), 'chase'); S.rex.roared = true; S.rex.speed = 14; S.rex.cool = 9; g.setShot('title'); g.running = true; g.fade = 0; }
  title(): void { this.cutTo(() => { this.phase = 'title'; this.music('menu'); this.hud.show(false); if (this.game.sim.opt.mode !== 'story') this.game.load({ seed: STORY_SEED, mode: 'story', difficulty: 'ranger' }); this.attract(); this.menus.title(); }); }
  private cutTo(f: () => void): void { if (this.phase === 'boot') f(); else this.cut(f); }
  garage(): void { this.cut(() => { const g = this.game, D = this.save.data; this.phase = 'garage'; this.music('menu'); this.hud.show(false); g.load({ seed: STORY_SEED, mode: 'story', difficulty: D.settings.difficulty, upgrades: D.upgrades }); g.car.setPaint(D.paint, D.light); g.running = false; g.setShot('garage'); this.menus.garage(); }); }
  /** Starts a run. Story opens with the skippable intro. */
  play(mode: GameMode, difficulty: DifficultyId = this.save.data.settings.difficulty): void {
    this.cut(() => { const g = this.game, D = this.save.data; this.mode = mode; D.settings.difficulty = difficulty; D.totals.runs++; this.save.write(); this.boxSeen = 0; this.banked = false; g.load({ seed: mode === 'story' ? STORY_SEED : mode === 'daily' ? dailySeed() : (Math.random() * 4294967296) >>> 0, mode, difficulty, upgrades: { ...D.upgrades } }); g.car.setPaint(D.paint, D.light); g.running = false; this.menus.close(); this.hud.show(false);
      if (mode === 'story') { this.phase = 'intro'; this.music('off'); g.setShot('intro'); this.say(INTRO, () => this.begin()); } else this.begin(true); });
  }
  private begin(now = false): void { const f = () => { const g = this.game; this.menus.close(); this.phase = 'run'; this.music('run'); g.setShot('play'); g.running = true; g.input.clearHits(); this.hud.begin(this.mode === 'story' && !this.save.data.taught); this.hud.show(true); const z = this.game.sim.level.zones[0]!; if (this.mode !== 'endless') this.game.sim.director.onZone(z); }; if (now) f(); else this.cut(f); }
  private say(l: string[], done: () => void): void { this.lines = l; this.lineI = -1; this.lineDone = done; this.nextLine(); }
  private nextLine(): void { this.lineI++; const t = this.lines[this.lineI]; if (t === undefined) { this.skip(); return; } this.lineT = 2 + t.length * 0.047; this.menus.cinema(t); }
  skip = (): void => { const d = this.lineDone; this.lineDone = null; this.lineT = 99; if (d) d(); };
  pause(): void { if (this.phase !== 'run') return; this.phase = 'paused'; this.game.running = false; this.game.input.release(); this.game.input.clearHits(); this.game.audio.suspend(true); this.hud.show(false); this.menus.pause(); }
  resume(): void { this.phase = 'run'; this.menus.close(); this.game.running = true; this.game.input.clearHits(); this.game.audio.suspend(false); this.hud.show(true); }
  private tip(): string { const S = this.game.sim, l = S.failCause === 'timer' ? TIPS.timer! : TIPS[S.failHint] ?? TIPS.crash!; return l[S.stats.retries % l.length]!; }
  private failed(): void { const g = this.game; this.phase = 'failed'; g.running = false; this.hud.show(false); this.music('fail'); if (g.sim.endless) { this.failT = 0; this.cut(() => this.results(false)); return; } if (g.sim.failCause === 'timer') { this.cut(() => { this.placeAtDock(); g.setShot('missed'); }); this.failT = 5.5; } else { g.fadeTo = 0.14; this.failT = 0.9; } }
  private placeAtDock(): void { const g = this.game, L = g.sim.level, c = g.sim.car.cur; g.sim.clearLife(); g.sim.pickups.length = 0; c.x = g.sim.car.prev.x = L.ferry.x + 60; c.z = g.sim.car.prev.z = L.ferry.z + 60; L.ensure(L.ferry.x, L.ferry.z + 50, 90); g.sim.zone = L.zones[L.zones.length - 1]!; g.fill(); }
  retry(): void { this.cut(() => { const t = performance.now(), g = this.game; this.hud.begin(this.hud.teach); g.setShot('play'); g.sim.retry(); g.resetViews(); this.phase = 'run'; this.music('run'); this.menus.close(); g.setShot('play'); g.running = true; g.input.clearHits(); this.hud.show(true); this.lastRetryMs = performance.now() - t; }); }
  /** Leaves the current run, keeping any Scrap already collected. */
  quit(to: 'garage' | 'title'): void { this.bank(false); this.game.audio.suspend(false); if (to === 'garage') this.garage(); else this.title(); }
  private bank(won: boolean): void {
    if (this.banked) return; this.banked = true; const S = this.game.sim, D = this.save.data, T = D.totals, total = S.score.total, rank = rankFor(total); const bonus = won && !S.endless ? CONFIG.scoring.rankScrap[rank] : 0, r: RunSummary = { mode: this.mode, difficulty: S.opt.difficulty, won, rank, score: S.score, stats: S.stats, distance: S.score.distance, timer: S.timer, scrap: S.scrap }; this.summary = r; D.scrap += S.scrap + bonus; T.scrap += S.scrap + bonus; T.distance += S.score.distance; T.nearMiss += S.score.counts.nearMiss; T.lunges += S.score.counts.lunge; T.under += S.score.counts.under; T.bait += S.score.counts.bait; T.raptors += S.score.counts.raptor; if (won) T.wins++; if (won && this.mode === 'story') D.finished = true;
    if (won || S.endless) { const rec = { score: total, rank: S.endless ? '' : rank, time: S.stats.time, date: dayKey(), difficulty: S.opt.difficulty, mode: this.mode, seed: S.opt.seed }, k = `${this.mode}-${S.opt.difficulty}`; if (!D.best[k] || D.best[k]!.score < total) D.best[k] = rec; if (this.mode === 'daily') D.daily[dayKey()] = Math.max(D.daily[dayKey()] ?? 0, total); D.history.unshift(rec); D.history.length = Math.min(D.history.length, 10); } this.fresh = award(r, D); this.save.write();
  }
  private finish(): void { const g = this.game; g.running = false; this.bank(true); this.hud.show(false); if (g.sim.endless) { this.cut(() => this.results(true)); return; } this.phase = 'ending'; this.lineT = 99; this.cut(() => { g.sim.clearLife(); g.sim.pickups.length = 0; const L = g.sim.level, r = g.sim.rex; g.setShot('depart'); this.music('dawn'); r.spawn(L.ferry.x + 0.5, L.ferry.z + 50, 0, 'roar'); r.pose.jaw = 0.25; r.pose.headDrop = -0.1; const all = this.save.data.boxes.length >= 12; this.say(this.mode === 'daily' ? ENDINGS.daily : all ? [...ENDINGS.escape, ...ENDINGS.extended] : [...ENDINGS.escape, ENDINGS.missing.replace('%', String(this.save.data.boxes.length))], () => this.results(true)); }); }
  private results(won: boolean): void { if (!this.summary || !this.banked) this.bank(won); this.phase = 'results'; this.game.running = false; if (!won) this.music('menu'); this.menus.results(this.summary!, this.fresh, this.boxSeen); }
}
