import { P } from '../sdf';
import type { RigDef } from '../rig';
import { claws, eyes, legPair, mixc, tint, wob } from './common';
/** Small, striped and nervous. When these go quiet, look behind you. */
const leg = legPair({ tag: 'h', root: 'pelvis', hip: [0.13, 0.78, 0.08], knee: [0.16, 0.56, -0.16], ankle: [0.14, 0.27, 0.13], toe: [0.14, 0.05, 0], tip: 0.13, r: [0.16, 0.085, 0.042, 0.038], pole: -1, out: 0.15, toes: 3, hipIn: 0.7, k: 0.07, calf: 0.07 });
export const ORNITHOPOD: RigDef = {
  id: 'ornithopod', cell: 0.05, soft: 0.11, bump: 3, eye: 1.4, gloss: 0.7,
  bones: [['pelvis', null, [0, 0.8, 0.1]], ['chest', 'pelvis', [0, 0.8, -0.2]], ['neck1', 'chest', [0, 0.86, -0.42]], ['head', 'neck1', [0, 1.1, -0.6]], ['jaw', 'head', [0, 1.06, -0.64]], ['tail1', 'pelvis', [0, 0.79, 0.32]], ['tail2', 'tail1', [0, 0.77, 0.7]], ['tail3', 'tail2', [0, 0.75, 1.05]], ...leg.bones],
  prims: [P('pelvis', [0, 0.79, 0.2], [0, 0.78, -0.1], 0.16, 0.19, 0.1), P('chest', [0, 0.77, -0.1], [0, 0.8, -0.38], 0.19, 0.14, 0.1), P('neck1', [0, 0.84, -0.38], [0, 1.1, -0.6], 0.1, 0.065, 0.08), P('head', [0, 1.13, -0.6], [0, 1.12, -0.7], 0.082, 0.07, 0.05), P('head', [0, 1.11, -0.7], [0, 1.06, -0.88], 0.055, 0.032, 0.04), P('jaw', [0, 1.05, -0.66], [0, 1.01, -0.82], 0.03, 0.02, 0.03),
    P('tail1', [0, 0.79, 0.2], [0, 0.77, 0.65], 0.14, 0.075, 0.08), P('tail2', [0, 0.77, 0.65], [0, 0.75, 1.05], 0.075, 0.042, 0.05), P('tail3', [0, 0.75, 1.05], [0, 0.76, 1.5], 0.042, 0.012, 0.04), ...[-1, 1].map((s) => P('chest', [s * 0.12, 0.7, -0.35], [s * 0.13, 0.54, -0.46], 0.045, 0.025, 0.04)), ...leg.prims],
  parts: () => [...eyes('head', 0.024, [0.066, 1.145, -0.68], 0xffd9a0, 1), ...claws({ tag: 'h', toe: [0.14, 0.05, 0], tip: 0.13, toes: 3, size: 0.045, color: 0x222222 })],
  color: (x, y, z, n, c) => { mixc(c, 0x5d7a48, 0x34492f, n[1] * 0.5 + 0.4 + wob(x * 4, y * 4, z * 4) * 0.2); tint(c, 0xe0d5a8, (-n[1] - 0.05) * 1.1); if (Math.sin(z * 19) > 0.35 && n[1] > -0.2) tint(c, 0xe2c26a, 0.6); if (z < -0.62 && y > 1.12) tint(c, 0xd97b3a, 0.6); },
  legs: leg.legs, gait: { legs: [{ x: -0.14, z: 0, phase: 0 }, { x: 0.14, z: 0, phase: 0.5 }], stride: 0.9, strideK: 0.14, dutyWalk: 0.56, dutyRun: 0.32, runSpeed: 11, lift: 0.24, reach: 0.65 },
  neck: ['neck1'], head: 'head', jaw: 'jaw', jawRest: 0.14, tail: ['tail1', 'tail2', 'tail3'], spine: ['chest'], bob: 0.05, sway: 0.08,
};
