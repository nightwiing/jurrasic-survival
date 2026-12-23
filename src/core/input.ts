import type { DriveInput } from '../vehicle/tumbler';
import { clamp, moveTo } from './math';
export type Action = 'forward' | 'back' | 'left' | 'right' | 'boost' | 'handbrake' | 'flare' | 'horn' | 'behind' | 'camera' | 'pause' | 'recover';
export type Device = 'keyboard' | 'gamepad' | 'touch';
export const ACTIONS: { id: Action; label: string; pad: string; touch: string }[] = [
  { id: 'forward', label: 'Drive', pad: 'RT', touch: 'Stick up' }, { id: 'back', label: 'Brake / reverse', pad: 'LT', touch: 'Stick down' }, { id: 'left', label: 'Steer left', pad: 'Left stick', touch: 'Stick' }, { id: 'right', label: 'Steer right', pad: 'Left stick', touch: 'Stick' },
  { id: 'boost', label: 'Boost', pad: 'A', touch: 'BOOST' }, { id: 'handbrake', label: 'Handbrake', pad: 'B', touch: 'BRAKE' }, { id: 'flare', label: 'Flare', pad: 'X', touch: 'FLARE' }, { id: 'horn', label: 'Horn', pad: 'Y', touch: 'HORN' },
  { id: 'behind', label: 'Look behind', pad: 'RS click', touch: 'LOOK' }, { id: 'camera', label: 'Camera', pad: 'Back', touch: 'CAM' }, { id: 'pause', label: 'Pause', pad: 'Start', touch: 'II' }, { id: 'recover', label: 'Recover', pad: 'D-pad up', touch: 'RECOVER' },
];
export const DEFAULT_KEYS: Record<Action, string[]> = { forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], boost: ['ShiftLeft', 'ShiftRight'], handbrake: ['Space'], flare: ['KeyF'], horn: ['KeyH'], behind: ['KeyQ'], camera: ['KeyC'], pause: ['Escape'], recover: ['KeyR'] };
export const keyName = (c: string): string => c.replace(/^Key|^Digit/, '').replace(/^Arrow/, '').replace('ShiftLeft', 'Shift').replace('ShiftRight', 'R-Shift').replace('Escape', 'Esc').replace('ControlLeft', 'Ctrl');
const PAD: Partial<Record<Action, number>> = { boost: 0, handbrake: 1, flare: 2, horn: 3, camera: 8, pause: 9, behind: 11, recover: 12 };

/** Merges keyboard, gamepad and touch into one drive input plus edge-triggered actions. */
export class Input {
  readonly drive: DriveInput = { throttle: 0, steer: 0, boost: false, handbrake: false }; device: Device = 'keyboard'; keys: Record<Action, string[]> = structuredClone(DEFAULT_KEYS);
  private down = new Set<string>(); private pressed = new Set<Action>(); private padPrev: boolean[] = []; private axisPrev = 0; private axisPrevX = 0; private ks = 0; private kt = 0;
  readonly touch = { on: false, x: 0, y: 0, held: new Set<Action>() };
  onDevice: ((d: Device) => void) | null = null; onAny: (() => void) | null = null; onNav: ((n: 'up' | 'down' | 'left' | 'right' | 'ok' | 'back') => void) | null = null; capture: ((code: string) => void) | null = null;
  constructor() {
    addEventListener('keydown', (e) => {
      if (this.capture) { e.preventDefault(); const c = this.capture; this.capture = null; c(e.code); return; }
      if (e.metaKey || e.ctrlKey && e.code !== 'ControlLeft') return; this.use('keyboard'); this.onAny?.(); const typing = e.target instanceof HTMLInputElement && e.target.type === 'text'; if (typing) return;
      if (!e.repeat) for (const a in this.keys) if (this.keys[a as Action].includes(e.code)) this.pressed.add(a as Action);
      this.down.add(e.code); const nav = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Enter: 'ok', Space: 'ok', Escape: 'back', Backspace: 'back' } as const)[e.code as 'Enter'];
      if (nav && this.onNav) this.onNav(nav); if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Enter'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => this.release()); addEventListener('pointerdown', (e) => { this.onAny?.(); if (e.pointerType === 'touch') this.use('touch'); });
  }
  release(): void { this.down.clear(); this.touch.held.clear(); this.touch.x = this.touch.y = 0; this.touch.on = false; }
  private use(d: Device): void { if (this.device !== d) { this.device = d; this.onDevice?.(d); } }
  held(a: Action): boolean { for (const k of this.keys[a]) if (this.down.has(k)) return true; if (this.touch.held.has(a)) return true; const b = PAD[a]; return b !== undefined && !!this.padPrev[b]; }
  /** True once per press. */
  hit(a: Action): boolean { const h = this.pressed.has(a); this.pressed.delete(a); return h; }
  press(a: Action): void { this.pressed.add(a); }
  clearHits(): void { this.pressed.clear(); }
  poll(dt: number): void {
    const D = this.drive; let thr = (this.held('forward') ? 1 : 0) - (this.held('back') ? 1 : 0), st = (this.held('left') ? 1 : 0) - (this.held('right') ? 1 : 0), analog = false;
    const gp = navigator.getGamepads?.().find((g) => g && g.connected && g.mapping === 'standard') ?? navigator.getGamepads?.().find((g) => g?.connected);
    if (gp) {
      const now = gp.buttons.map((b) => b.pressed || b.value > 0.5); for (const a in PAD) { const i = PAD[a as Action]!; if (now[i] && !this.padPrev[i]) this.pressed.add(a as Action); }
      const x = gp.axes[0] ?? 0, y = gp.axes[1] ?? 0, rt = gp.buttons[7]?.value ?? 0, lt = gp.buttons[6]?.value ?? 0; if (now.some((b, i) => b && !this.padPrev[i]) || Math.abs(x) > 0.4 || rt > 0.3) { this.use('gamepad'); this.onAny?.(); }
      if (this.onNav) { const e = (i: number) => now[i] && !this.padPrev[i], dy = Math.abs(y) > 0.6 ? Math.sign(y) : 0, dx = Math.abs(x) > 0.6 ? Math.sign(x) : 0; if (e(12) || dy < 0 && this.axisPrev >= 0) this.onNav('up'); if (e(13) || dy > 0 && this.axisPrev <= 0) this.onNav('down'); if (e(14) || dx < 0 && this.axisPrevX >= 0) this.onNav('left'); if (e(15) || dx > 0 && this.axisPrevX <= 0) this.onNav('right'); if (e(0)) this.onNav('ok'); if (e(1)) this.onNav('back'); this.axisPrev = dy; this.axisPrevX = dx; }
      if (rt > 0.05 || lt > 0.05) thr = rt - lt; if (Math.abs(x) > 0.12) { st = -Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.35; analog = true; } this.padPrev = now;
    } else this.padPrev.length = 0;
    if (this.touch.on) { if (Math.abs(this.touch.x) > 0.08) st = -Math.sign(this.touch.x) * Math.abs(this.touch.x) ** 1.3; thr = this.touch.y < -0.45 ? -1 : 1; analog = true; }
    this.ks = analog ? st : moveTo(this.ks, st, dt * (st === 0 || Math.sign(st) !== Math.sign(this.ks) ? 9 : 5)); this.kt = moveTo(this.kt, thr, dt * 7); D.steer = clamp(this.ks, -1, 1); D.throttle = clamp(this.kt, -1, 1); D.boost = this.held('boost'); D.handbrake = this.held('handbrake');
  }
}
