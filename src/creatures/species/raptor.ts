import { P } from '../sdf';
import type { RigDef } from '../rig';
import type { Part } from '../sdf';
import { claws, cone, eyes, feather, legPair, mixc, teeth, tint, wob } from './common';
/** Low, long and feathered; rust and soot with a teal crest that flares when it calls. */
const leg = legPair({ tag: 'h', root: 'pelvis', hip: [0.17, 1.02, 0.1], knee: [0.2, 0.72, -0.24], ankle: [0.18, 0.36, 0.16], toe: [0.18, 0.06, -0.02], tip: 0.2, r: [0.2, 0.105, 0.05, 0.045], pole: -1, out: 0.15, toes: 3, hipIn: 0.7, k: 0.08, calf: 0.085 });
const arms = (s: number) => [P(s < 0 ? 'armL' : 'armR', [s * 0.15, 0.98, -0.52], [s * 0.26, 0.76, -0.4], 0.07, 0.045, 0.07), P(s < 0 ? 'armL' : 'armR', [s * 0.26, 0.76, -0.4], [s * 0.24, 0.72, -0.72], 0.04, 0.025, 0.04)];
export const RAPTOR: RigDef = {
  id: 'raptor', cell: 0.041, soft: 0.13, bump: 3, eye: 5, gloss: 0.8,
  bones: [['pelvis', null, [0, 1.05, 0.12]], ['chest', 'pelvis', [0, 1.08, -0.3]], ['neck1', 'chest', [0, 1.14, -0.62]], ['neck2', 'neck1', [0, 1.33, -0.8]], ['head', 'neck2', [0, 1.5, -0.95]], ['jaw', 'head', [0, 1.45, -1]], ['armL', 'chest', [-0.15, 0.98, -0.52]], ['armR', 'chest', [0.15, 0.98, -0.52]], ['tail1', 'pelvis', [0, 1.06, 0.4]], ['tail2', 'tail1', [0, 1.06, 0.85]], ['tail3', 'tail2', [0, 1.07, 1.3]], ['tail4', 'tail3', [0, 1.08, 1.7]], ...leg.bones],
  prims: [P('pelvis', [0, 1.05, 0.25], [0, 1.06, -0.15], 0.19, 0.22, 0.12, 0.85), P('chest', [0, 1.0, -0.2], [0, 1.04, -0.55], 0.23, 0.21, 0.12, 0.85), P('neck1', [0, 1.1, -0.58], [0, 1.33, -0.8], 0.17, 0.115, 0.1), P('neck2', [0, 1.33, -0.8], [0, 1.5, -0.96], 0.115, 0.1, 0.08), P('head', [0, 1.52, -0.97], [0, 1.52, -1.1], 0.105, 0.095, 0.06, 0.9), P('head', [0, 1.52, -1.08], [0, 1.47, -1.42], 0.085, 0.045, 0.05, 0.75), P('jaw', [0, 1.43, -1], [0, 1.31, -1.36], 0.05, 0.028, 0.03, 1),
    P('tail1', [0, 1.05, 0.25], [0, 1.06, 0.75], 0.17, 0.095, 0.1), P('tail2', [0, 1.06, 0.75], [0, 1.06, 1.2], 0.095, 0.06, 0.06), P('tail3', [0, 1.06, 1.2], [0, 1.08, 1.65], 0.06, 0.04, 0.05), P('tail4', [0, 1.08, 1.65], [0, 1.1, 2.0], 0.04, 0.02, 0.04), ...arms(-1), ...arms(1), ...leg.prims],
  parts: () => {
    const l: Part[] = [...teeth('head', 6, -1.12, -1.4, 0.055, 0.03, 1.44, 1.43, 0.045, false), ...eyes('head', 0.028, [0.078, 1.545, -1.1], 0xe8ff5a, 1), ...claws({ tag: 'h', toe: [0.18, 0.06, -0.02], tip: 0.2, toes: 3, size: 0.085, color: 0x111111 })];
    for (const s of [-1, 1]) { const S = s < 0 ? 'L' : 'R', a = 'arm' + S; l.push(cone('hft' + S, 0.022, 0.15, [s * 0.12, 0.1, -0.08], [0, 0.7, -0.7], 0x111111)); for (let i = 0; i < 9; i++) { const t = i / 8; l.push(feather(a, [s * 0.255, 0.75 - t * 0.03, -0.38 - t * 0.33], [s * (0.35 + 0.1 * t), -0.25, 0.9], 0.42 - t * 0.1, 0.05, i % 2 ? 0x2a2326 : 0x74402a, [s, 0.6, 0])); } }
    for (let i = 0; i < 9; i++) l.push(feather(i < 5 ? 'neck2' : 'neck1', [0, 1.6 - i * 0.055, -0.93 + i * 0.045], [0, 0.55, 0.85], 0.2, 0.035, i % 2 ? 0x1f8f84 : 0x18323a, [1, 0, 0]));
    for (let i = 0; i < 16; i++) { const t = i / 15, s = i % 2 ? 1 : -1; l.push(feather(t < 0.4 ? 'tail3' : 'tail4', [0, 1.08, 1.35 + t * 0.62], [s * (0.55 - t * 0.35), 0.08, 1], 0.44, 0.055, i % 4 < 2 ? 0x74402a : 0x221d20, [0, 1, 0])); }
    for (let i = 0; i < 26; i++) { const t = i / 26, s = i % 2 ? 1 : -1; l.push(feather(t < 0.5 ? 'chest' : 'pelvis', [s * 0.13, 1.17 - (i % 3) * 0.05, -0.55 + t * 0.85], [s * 0.35, 0.12, 1], 0.2, 0.045, i % 3 ? 0x5f3524 : 0x30262a, [0, 1, 0.2])); }
    return l;
  },
  color: (x, y, z, n, c) => { mixc(c, 0x7a432b, 0x35282b, n[1] * 0.5 + 0.35 + wob(x * 3, y * 3, z * 3) * 0.2); tint(c, 0xb39a74, (-n[1] - 0.2) * 0.8); if (Math.sin(z * 15) > 0.3 && n[1] > 0) tint(c, 0x1f1a1d, 0.6); if (z < -0.95 && y > 1.4) tint(c, 0x1c2a2e, 0.65); if (y < 0.5) tint(c, 0x2a2a26, 0.7); },
  legs: leg.legs, gait: { legs: [{ x: -0.18, z: 0, phase: 0 }, { x: 0.18, z: 0, phase: 0.5 }], stride: 1.3, strideK: 0.14, dutyWalk: 0.58, dutyRun: 0.3, runSpeed: 16, lift: 0.3, reach: 0.85 },
  neck: ['neck1', 'neck2'], head: 'head', jaw: 'jaw', jawRest: 0.26, tail: ['tail1', 'tail2', 'tail3', 'tail4'], spine: ['chest'], bob: 0.06, sway: 0.07,
};
