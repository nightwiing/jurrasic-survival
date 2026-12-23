import * as THREE from 'three';
import { P, type Part } from '../sdf';
import type { RigDef } from '../rig';
import { cone, eyes, legPair, mixc, tint } from './common';
/** Nine-metre span, bone-white belly, coral crest: readable against storm cloud. */
const leg = legPair({ tag: 'h', root: 'pelvis', hip: [0.16, -0.08, 0.7], knee: [0.24, -0.34, 0.6], ankle: [0.24, -0.62, 0.85], toe: [0.24, -0.85, 0.8], tip: 0.16, r: [0.1, 0.05, 0.035, 0.03], pole: -1, out: 0.2, toes: 3, hipIn: 0.8, k: 0.06 });
const arm = (s: number) => { const S = s < 0 ? 'L' : 'R'; return [P('wing' + S + '1', [s * 0.2, 0.08, -0.35], [s * 1.75, 0.12, -0.6], 0.12, 0.07, 0.1), P('wing' + S + '2', [s * 1.75, 0.12, -0.6], [s * 4.5, 0.05, 0.35], 0.065, 0.022, 0.05)]; };
const tri = (bone: string, p: number[], color: number): Part => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return { bone, geo: g, color }; };
export const PTERA: RigDef = {
  id: 'ptera', cell: 0.065, soft: 0.2, bump: 1.6, eye: 1.5, gloss: 0.7,
  bones: [['pelvis', null, [0, 0, 0.4]], ['chest', 'pelvis', [0, 0.02, -0.1]], ['neck1', 'chest', [0, 0.1, -0.6]], ['head', 'neck1', [0, 0.3, -1.05]], ['jaw', 'head', [0, 0.24, -1.15]], ['wingL1', 'chest', [-0.2, 0.08, -0.35]], ['wingL2', 'wingL1', [-1.75, 0.12, -0.6]], ['wingR1', 'chest', [0.2, 0.08, -0.35]], ['wingR2', 'wingR1', [1.75, 0.12, -0.6]], ['tail1', 'pelvis', [0, 0, 0.9]], ...leg.bones],
  prims: [P('pelvis', [0, 0, 0.6], [0, 0, 0], 0.15, 0.24, 0.12), P('chest', [0, 0, 0], [0, 0.04, -0.5], 0.25, 0.22, 0.12), P('neck1', [0, 0.08, -0.5], [0, 0.3, -1.05], 0.15, 0.11, 0.1), P('head', [0, 0.32, -1.05], [0, 0.32, -1.3], 0.14, 0.12, 0.08), P('head', [0, 0.32, -1.25], [0, 0.2, -2.5], 0.1, 0.02, 0.06, 0.6), P('head', [0, 0.38, -1.1], [0, 0.85, -0.35], 0.1, 0.025, 0.08, 0.5), P('jaw', [0, 0.2, -1.2], [0, -0.12, -2.25], 0.06, 0.018, 0.04, 0.6), P('tail1', [0, 0, 0.6], [0, 0.02, 1.2], 0.1, 0.03, 0.08), ...arm(-1), ...arm(1), ...leg.prims],
  parts: () => [...eyes('head', 0.04, [0.11, 0.38, -1.25], 0xffd24a, 1), ...[-1, 1].flatMap((s) => { const S = s < 0 ? 'L' : 'R'; return [tri('wing' + S + '1', [s * 0.18, 0.05, -0.35, s * 1.75, 0.1, -0.58, s * 1.62, -0.02, 0.72, s * 0.18, 0.05, -0.35, s * 1.62, -0.02, 0.72, s * 0.16, -0.05, 0.95, s * 0.18, 0.05, -0.35, s * 0.9, 0.09, -0.62, s * 1.75, 0.1, -0.58], 0x7d5a4c), tri('wing' + S + '2', [s * 1.75, 0.1, -0.58, s * 3.1, 0.07, -0.13, s * 2.6, -0.02, 0.78, s * 1.75, 0.1, -0.58, s * 2.6, -0.02, 0.78, s * 1.6, -0.02, 0.74, s * 3.1, 0.07, -0.13, s * 4.5, 0.04, 0.36, s * 2.6, -0.02, 0.78], 0x8d6a58), cone('wing' + S + '1', 0.03, 0.16, [s * 1.75, 0.08, -0.66], [0, -0.3, -1], 0x111111)]; })],
  color: (x, y, z, n, c) => { mixc(c, 0x5d5f63, 0xd8cfba, -n[1] * 0.6 + 0.3); if (z < -1 && y > 0.4) tint(c, 0xe0553a, 0.9); if (z < -1.5) tint(c, 0xd9a24a, 0.7); if (Math.abs(x) > 0.5) tint(c, 0x4c3a36, 0.6); },
  legs: leg.legs, gait: { legs: [{ x: -0.24, z: 0.8, phase: 0 }, { x: 0.24, z: 0.8, phase: 0.5 }], stride: 1, strideK: 0.1, dutyWalk: 0.6, dutyRun: 0.4, runSpeed: 8, lift: 0.2, reach: 0.6 },
  neck: ['neck1'], head: 'head', jaw: 'jaw', jawRest: 0.24, tail: ['tail1'], spine: ['chest'], bob: 0.05, sway: 0.03,
};
