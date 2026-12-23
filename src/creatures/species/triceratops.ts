import * as THREE from 'three';
import { P } from '../sdf';
import type { RigDef } from '../rig';
import { cone, eyes, legPair, mixc, tint, wob } from './common';
/** A low battering ram: huge shoulders, scalloped frill with ember eyespots, one chipped brow horn. */
const hind = legPair({ tag: 'h', root: 'pelvis', hip: [0.62, 1.95, 1.0], knee: [0.72, 1.18, 0.62], ankle: [0.7, 0.5, 1.05], toe: [0.7, 0.2, 0.88], tip: 0.22, r: [0.62, 0.34, 0.23, 0.25], pole: -1, out: 0.2, toes: 3, hipIn: 0.8 });
const fore = legPair({ tag: 'f', root: 'chest', hip: [0.6, 1.62, -1.2], knee: [0.74, 1.0, -0.98], ankle: [0.7, 0.42, -1.2], toe: [0.7, 0.19, -1.28], tip: 0.18, r: [0.46, 0.27, 0.2, 0.23], pole: 1, out: 0.35, toes: 3, hipIn: 0.8 });
const frill: ReturnType<typeof P>[] = []; for (let i = 0; i <= 10; i++) { const a = -1.75 + i / 10 * 3.5, r = 1.02 + 0.12 * Math.cos(a); frill.push(P('head', [Math.sin(a) * 0.35, 2.0 + Math.cos(a) * 0.3, -2.45], [Math.sin(a) * r, 2.05 + Math.cos(a) * r * 1.02, -1.92 + 0.1 * Math.cos(a)], 0.15, 0.085, 0.22)); }
export const TRIKE: RigDef = {
  id: 'trike', cell: 0.098, soft: 0.45, bump: 1.2, eye: 0.8, gloss: 0.62,
  bones: [['pelvis', null, [0, 2.0, 0.9]], ['chest', 'pelvis', [0, 1.95, -0.6]], ['neck1', 'chest', [0, 1.85, -1.75]], ['head', 'neck1', [0, 1.85, -2.35]], ['jaw', 'head', [0, 1.5, -2.6]], ['tail1', 'pelvis', [0, 1.95, 1.8]], ['tail2', 'tail1', [0, 1.7, 2.7]], ['tail3', 'tail2', [0, 1.45, 3.5]], ...hind.bones, ...fore.bones],
  prims: [P('pelvis', [0, 2.05, 1.2], [0, 2.1, 0.1], 0.82, 1.02, 0.5, 0.92), P('chest', [0, 1.95, 0.1], [0, 1.9, -1.2], 1.04, 0.88, 0.5, 0.94), P('chest', [0, 1.9, -1.2], [0, 1.85, -1.8], 0.8, 0.62, 0.4), P('neck1', [0, 1.85, -1.7], [0, 1.85, -2.4], 0.6, 0.52, 0.3), P('head', [0, 1.85, -2.35], [0, 1.72, -3.0], 0.5, 0.4, 0.25, 0.9), P('head', [0, 1.7, -2.95], [0, 1.45, -3.65], 0.36, 0.17, 0.2, 0.72), P('head', [0, 1.45, -3.6], [0, 1.24, -3.78], 0.15, 0.06, 0.1, 0.6), P('jaw', [0, 1.42, -2.7], [0, 1.2, -3.5], 0.24, 0.12, 0.14, 0.8), ...frill,
    P('tail1', [0, 2.0, 1.5], [0, 1.72, 2.6], 0.7, 0.4, 0.4), P('tail2', [0, 1.72, 2.6], [0, 1.45, 3.5], 0.4, 0.22, 0.25), P('tail3', [0, 1.45, 3.5], [0, 1.3, 4.3], 0.22, 0.06, 0.2), ...hind.prims, ...fore.prims],
  parts: () => { const l = [cone('head', 0.15, 1.35, [0.33, 2.2, -2.72], [0.16, 0.5, -0.86], 0xcabf9d, 9), cone('head', 0.15, 0.95, [-0.33, 2.2, -2.72], [-0.16, 0.5, -0.86], 0xcabf9d, 9), cone('head', 0.13, 0.45, [0, 1.86, -3.3], [0, 0.8, -0.5], 0xb8ad8c, 8), ...eyes('head', 0.065, [0.43, 1.92, -2.72], 0xffb347, 1)]; for (let i = 0; i <= 12; i++) { const a = -1.8 + i / 12 * 3.6, r = 1.1 + 0.12 * Math.cos(a); l.push(cone('head', 0.09, 0.22, [Math.sin(a) * r, 2.05 + Math.cos(a) * r, -1.9], [Math.sin(a), Math.cos(a), 0.15], 0xb8ad8c, 5)); } return l; },
  color: (x, y, z, n, c) => { mixc(c, 0x6b5a44, 0x3d372e, n[1] * 0.5 + 0.4 + wob(x, y, z) * 0.2); tint(c, 0x9a8a6b, (-n[1] - 0.3) * 0.7); if (z < -1.7 && y > 1.7) { tint(c, 0x4a2a22, 0.5); for (const s of [-1, 1]) { const d = Math.hypot(x - s * 0.55, y - 2.65); if (d < 0.3 && n[2] < 0.2) tint(c, d < 0.13 ? 0x1a1210 : 0xd96a2c, 0.85); } const e = Math.hypot(x, y - 2.05); if (e > 0.98) tint(c, 0xd96a2c, 0.5); } if (y < 0.4) tint(c, 0x2b2620, 0.6); if (Math.sin(z * 3.4 + y) > 0.55 && y > 1.7 && z > -1.4) tint(c, 0x2b2620, 0.5); },
  legs: [...hind.legs, ...fore.legs], gait: { legs: [{ x: -0.7, z: 0.95, phase: 0 }, { x: 0.7, z: 0.95, phase: 0.5 }, { x: -0.7, z: -1.22, phase: 0.3 }, { x: 0.7, z: -1.22, phase: 0.8 }], stride: 1.9, strideK: 0.19, dutyWalk: 0.7, dutyRun: 0.42, runSpeed: 16, lift: 0.35, reach: 1.35 },
  neck: ['neck1'], head: 'head', jaw: 'jaw', jawRest: 0.18, tail: ['tail1', 'tail2', 'tail3'], spine: ['chest'], bob: 0.09, sway: 0.09,
};
void THREE;
