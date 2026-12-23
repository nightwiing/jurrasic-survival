/** Typed game events. Simulation emits; audio, fx and UI listen. */
export interface GameEvents {
  damage: { amount: number; kind: string; x: number; y: number; z: number; angle: number; side: number; speed: number };
  shieldBreak: { x: number; y: number; z: number };
  land: { speed: number };
  footstep: { species: string; x: number; y: number; z: number; weight: number };
  call: { species: string; kind: string; x: number; y: number; z: number };
  stunt: { name: string; points: number };
  pickup: { type: string; wasted: boolean; x: number; y: number; z: number };
  flare: { x: number; y: number; z: number };
  horn: Record<string, never>;
  treeBreak: { x: number; y: number; z: number; h: number };
  splash: { x: number; z: number; size: number };
  spark: { x: number; y: number; z: number };
  wood: { x: number; y: number; z: number };
  lightning: { dist: number; x: number; z: number; strike: boolean };
  radio: { text: string; who?: string };
  caption: { text: string };
  checkpoint: { index: number };
  slowmo: Record<string, never>;
  recovered: Record<string, never>;
  lampOut: { x: number; y: number; z: number };
}
type Fn<T> = (e: T) => void;
export class Bus {
  private m = new Map<string, Fn<never>[]>();
  /** Optional downstream bus: a run's private bus forwards to the long-lived presentation bus. */
  to: Bus | null = null;
  on<K extends keyof GameEvents>(k: K, f: Fn<GameEvents[K]>): void {
    const l = this.m.get(k); if (l) l.push(f as Fn<never>); else this.m.set(k, [f as Fn<never>]);
  }
  emit<K extends keyof GameEvents>(k: K, e: GameEvents[K]): void {
    const l = this.m.get(k); if (l) for (const f of l) (f as Fn<GameEvents[K]>)(e);
    this.to?.emit(k, e);
  }
}
