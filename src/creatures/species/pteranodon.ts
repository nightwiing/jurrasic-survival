import * as THREE from 'three';
import { P, cut, type Part } from '../sdf';
import type { RigDef } from '../rig';
import { eyes, horn, legPair, mixc, tint, type V } from './common';
/** Nine-metre span, pale belly, a long rust crest: readable against storm cloud. */
const leg = legPair({ tag: 'h', root: 'pelvis', hip: [0.16, -0.08, 0.7], knee: [0.24, -0.34, 0.6], ankle: [0.24, -0.62, 0.85], toe: [0.24, -0.85, 0.8], tip: 0.16, r: [0.1, 0.05, 0.035, 0.03], pole: -1, out: 0.2, toes: 3, hipIn: 0.8, k: 0.06 });
const arm = (s: number) => { const S = s < 0 ? 'L' : 'R'; return [P('wing' + S + '1', [s * 0.2, 0.08, -0.35], [s * 1.75, 0.12, -0.6], 0.12, 0.07, 0.1), P('wing' + S + '2', [s * 1.75, 0.12, -0.6], [s * 4.5, 0.05, 0.35], 0.065, 0.034, 0.05)]; };
/** One wing panel: a cambered sheet between a leading and a trailing edge, with a scooped back edge. `k0`, `k1` fade the camber at either end so panels meet. */
const sheet = (bone: string, a: V, b: V, c: V, d: V, scoop: number, k0: number, k1: number, color: number): Part => {
  const N = 9, M = 6, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) { const u = i / N, v = j / M, q = (n: 0 | 1 | 2) => (a[n] + (b[n] - a[n]) * u) * (1 - v) + (c[n] + (d[n] - c[n]) * u) * v; pos.push(q(0), q(1) + Math.sin(v * Math.PI) * 0.13 * (k0 + (k1 - k0) * u), q(2) - scoop * Math.sin(u * Math.PI) * v * v); }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const p = i * (M + 1) + j, r = p + M + 1; idx.push(p, r, p + 1, r, r + 1, p + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return { bone, geo: g, color, glow: -3 };
};
export const PTERA: RigDef = {
  id: 'ptera', cell: 0.046, soft: 0.2, bump: 2.2, eye: 0.5, gloss: 0.7,
  bones: [['pelvis', null, [0, 0, 0.4]], ['chest', 'pelvis', [0, 0.02, -0.1]], ['neck1', 'chest', [0, 0.1, -0.6]], ['head', 'neck1', [0, 0.3, -1.05]], ['jaw', 'head', [0, 0.24, -1.15]], ['wingL1', 'chest', [-0.2, 0.08, -0.35]], ['wingL2', 'wingL1', [-1.75, 0.12, -0.6]], ['wingR1', 'chest', [0.2, 0.08, -0.35]], ['wingR2', 'wingR1', [1.75, 0.12, -0.6]], ['tail1', 'pelvis', [0, 0, 0.9]], ...leg.bones],
  prims: [P('pelvis', [0, 0, 0.6], [0, 0, 0], 0.15, 0.24, 0.12), P('chest', [0, 0, 0], [0, 0.04, -0.5], 0.25, 0.22, 0.12), P('neck1', [0, 0.08, -0.5], [0, 0.3, -1.05], 0.15, 0.11, 0.1), P('head', [0, 0.32, -1.05], [0, 0.32, -1.3], 0.14, 0.12, 0.08), P('head', [0, 0.33, -1.25], [0, 0.31, -1.5], 0.105, 0.07, 0.06, 0.72), P('jaw', [0, 0.215, -1.12], [0, 0.16, -1.35], 0.062, 0.045, 0.04, 0.8), ...[-1, 1].flatMap((s) => [P('head', [s * 0.09, 0.425, -1.16], [s * 0.07, 0.4, -1.34], 0.035, 0.025, 0.03), cut([s * 0.155, 0.36, -1.26], 0.055, 0.04)]), P('tail1', [0, 0, 0.6], [0, 0.02, 1.2], 0.1, 0.03, 0.08), ...arm(-1), ...arm(1), ...leg.prims],
  parts: () => [...eyes('head', 0.034, [0.092, 0.363, -1.255], 0xa8761c, 1, true), horn('head', [[0, 0.33, -1.24], [0, 0.27, -1.85], [0, 0.17, -2.5]], [0.095, 0.052, 0.006], 0x8a7c62, 0.62), horn('jaw', [[0, 0.215, -1.16], [0, 0.05, -1.7], [0, -0.11, -2.25]], [0.06, 0.034, 0.005], 0x7d705a, 0.7), horn('head', [[0, 0.38, -1.16], [0, 0.6, -0.82], [0, 0.74, -0.42], [0, 0.84, -0.05]], [0.115, 0.095, 0.055, 0.008], 0x6e3a2a, 0.34),
    ...[-1, 1].flatMap((s) => { const S = s < 0 ? 'L' : 'R'; return [sheet('wing' + S + '1', [s * 0.18, 0.05, -0.35], [s * 1.75, 0.1, -0.58], [s * 0.16, -0.05, 0.95], [s * 1.62, -0.02, 0.72], 0.16, 0.3, 1, 0x5e4a40), sheet('wing' + S + '2', [s * 1.75, 0.1, -0.58], [s * 4.5, 0.04, 0.36], [s * 1.62, -0.02, 0.72], [s * 4.46, 0.04, 0.42], 0.22, 1, 0.1, 0x5e4a40), ...[0, 1, 2].map((q) => horn('wing' + S + '1', [[s * (1.7 + q * 0.05), 0.1, -0.62], [s * (1.69 + q * 0.06), 0.08, -0.74], [s * (1.69 + q * 0.06), 0.02, -0.79]], [0.02, 0.015, 0.002], 0x17130f, 1, 6))]; })],
  color: (x, y, z, n, c) => { mixc(c, 0x4c4a48, 0xa79c88, -n[1] * 0.6 + 0.3); if (z < -1 && y > 0.42) tint(c, 0x6e3a2a, 0.6); if (z < -1.4) tint(c, 0x80735c, 0.6); if (Math.abs(x) > 0.5) tint(c, 0x43352f, 0.65); },
  legs: leg.legs, gait: { legs: [{ x: -0.24, z: 0.8, phase: 0 }, { x: 0.24, z: 0.8, phase: 0.5 }], stride: 1, strideK: 0.1, dutyWalk: 0.6, dutyRun: 0.4, runSpeed: 8, lift: 0.2, reach: 0.6 },
  neck: ['neck1'], head: 'head', jaw: 'jaw', jawRest: 0.24, tail: ['tail1'], spine: ['chest'], bob: 0.05, sway: 0.03,
};
