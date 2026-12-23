import { P } from '../sdf';
import type { RigDef } from '../rig';
import { eyes, legPair, mixc, tint, wob } from './common';
/** Twenty-five metres of slow weather. Legs like piers, a neck that disappears into the rain. */
const hind = legPair({ tag: 'h', root: 'pelvis', hip: [1.35, 5.3, 2.3], knee: [1.5, 3.0, 1.75], ankle: [1.5, 1.05, 2.3], toe: [1.5, 0.42, 2.15], tip: 0.35, r: [1.25, 0.72, 0.58, 0.64], pole: -1, out: 0.1, toes: 3, hipIn: 0.8, k: 0.5 });
const fore = legPair({ tag: 'f', root: 'chest', hip: [1.35, 5.6, -2.5], knee: [1.5, 3.2, -2.2], ankle: [1.5, 1.1, -2.5], toe: [1.5, 0.42, -2.6], tip: 0.3, r: [1.0, 0.62, 0.5, 0.58], pole: 1, out: 0.1, toes: 3, hipIn: 0.8, k: 0.5 });
export const SAUROPOD: RigDef = {
  id: 'sauropod', cell: 0.24, soft: 1.3, bump: 0.45, eye: 0.6, gloss: 0.6,
  bones: [['pelvis', null, [0, 5.6, 2]], ['chest', 'pelvis', [0, 5.9, -1.2]], ['neck1', 'chest', [0, 6.6, -3.6]], ['neck2', 'neck1', [0, 7.9, -5.6]], ['neck3', 'neck2', [0, 9.3, -7.4]], ['neck4', 'neck3', [0, 10.5, -9.2]], ['head', 'neck4', [0, 11.2, -10.8]], ['jaw', 'head', [0, 10.95, -10.95]], ['tail1', 'pelvis', [0, 5.5, 3.6]], ['tail2', 'tail1', [0, 4.9, 6]], ['tail3', 'tail2', [0, 4.2, 8.4]], ['tail4', 'tail3', [0, 3.7, 10.8]], ['tail5', 'tail4', [0, 3.4, 13]], ...hind.bones, ...fore.bones],
  prims: [P('pelvis', [0, 5.5, 2.8], [0, 5.5, 0], 1.75, 2.15, 0.9, 0.9), P('chest', [0, 5.5, 0], [0, 5.8, -2.6], 2.15, 1.75, 0.9, 0.9), P('chest', [0, 5.9, -2.6], [0, 6.6, -3.9], 1.6, 1.15, 0.8), P('neck1', [0, 6.6, -3.7], [0, 7.9, -5.6], 1.15, 0.85, 0.6), P('neck2', [0, 7.9, -5.6], [0, 9.3, -7.4], 0.85, 0.68, 0.5), P('neck3', [0, 9.3, -7.4], [0, 10.5, -9.2], 0.68, 0.55, 0.4), P('neck4', [0, 10.5, -9.2], [0, 11.2, -10.8], 0.55, 0.48, 0.35), P('head', [0, 11.25, -10.8], [0, 11.2, -11.5], 0.55, 0.42, 0.3, 0.9), P('head', [0, 11.15, -11.4], [0, 10.95, -12.3], 0.4, 0.3, 0.25), P('jaw', [0, 10.8, -11], [0, 10.55, -12], 0.26, 0.2, 0.15),
    P('tail1', [0, 5.5, 3.2], [0, 4.9, 6], 1.5, 0.95, 0.8), P('tail2', [0, 4.9, 6], [0, 4.2, 8.4], 0.95, 0.62, 0.5), P('tail3', [0, 4.2, 8.4], [0, 3.7, 10.8], 0.62, 0.36, 0.35), P('tail4', [0, 3.7, 10.8], [0, 3.4, 13], 0.36, 0.2, 0.3), P('tail5', [0, 3.4, 13], [0, 3.3, 15.4], 0.24, 0.13, 0.25), ...hind.prims, ...fore.prims],
  parts: () => [...eyes('head', 0.1, [0.43, 11.35, -11.3], 0xffc070, 1)],
  color: (x, y, z, n, c) => { mixc(c, 0x56675c, 0x37453f, n[1] * 0.5 + 0.4 + wob(x * 0.5, y * 0.5, z * 0.5) * 0.22); tint(c, 0x93917a, (-n[1] - 0.2) * 0.8); if (Math.sin(z * 0.9 + Math.sin(y * 0.8) * 1.2) > 0.45 && n[1] > -0.1 && y > 3.6) tint(c, 0x26302d, 0.5); if (y < 1.1) tint(c, 0x2a2b25, 0.55); },
  legs: [...hind.legs, ...fore.legs], gait: { legs: [{ x: -1.5, z: 2.2, phase: 0 }, { x: 1.5, z: 2.2, phase: 0.5 }, { x: -1.5, z: -2.55, phase: 0.27 }, { x: 1.5, z: -2.55, phase: 0.77 }], stride: 4.2, strideK: 0.35, dutyWalk: 0.74, dutyRun: 0.56, runSpeed: 10, lift: 0.9, reach: 3 },
  neck: ['neck1', 'neck2', 'neck3', 'neck4'], head: 'head', jaw: 'jaw', jawRest: 0.2, tail: ['tail1', 'tail2', 'tail3', 'tail4', 'tail5'], spine: ['chest'], bob: 0.16, sway: 0.11,
};
