import { P, cut } from '../sdf';
import type { RigDef } from '../rig';
import { claws, eyes, legPair, mixc, teeth, tint, wob } from './common';
/** The hunter: 12 m, slate hide, pale scars down the left flank, a torn right nostril. */
const leg = legPair({ tag: 'h', root: 'pelvis', hip: [0.62, 3.1, 0.4], knee: [0.74, 2.02, -0.52], ankle: [0.7, 0.98, 0.52], toe: [0.7, 0.19, 0], tip: 0.72, r: [0.72, 0.36, 0.18, 0.18], pole: -1, out: 0.18, toes: 3, hipIn: 0.72, calf: 0.3 });
const sym = (f: (s: number) => ReturnType<typeof P>[]) => [...f(-1), ...f(1)];
export const REX: RigDef = {
  id: 'rex', cell: 0.064, soft: 0.5, bump: 1, eye: 0.9, gloss: 0.5,
  bones: [['pelvis', null, [0, 3.2, 0.5]], ['chest', 'pelvis', [0, 3.3, -0.9]], ['neck1', 'chest', [0, 3.65, -2.05]], ['neck2', 'neck1', [0, 4.15, -2.7]], ['head', 'neck2', [0, 4.55, -3.25]], ['jaw', 'head', [0, 4.4, -3.4]], ['tail1', 'pelvis', [0, 3.2, 1.5]], ['tail2', 'tail1', [0, 3.15, 2.7]], ['tail3', 'tail2', [0, 3.1, 3.9]], ['tail4', 'tail3', [0, 3.1, 5]], ['tail5', 'tail4', [0, 3.15, 6]], ...leg.bones],
  prims: [
    P('pelvis', [0, 3.22, 1.0], [0, 3.3, -0.4], 0.74, 0.9, 0.4, 0.8), P('pelvis', [0, 3.75, 0.7], [0, 3.85, -0.5], 0.34, 0.36, 0.5, 0.6), P('chest', [0, 2.95, -0.3], [0, 3.05, -1.6], 0.94, 0.86, 0.5, 0.86), P('chest', [0, 3.75, -0.5], [0, 3.9, -1.7], 0.42, 0.42, 0.5, 0.65), P('chest', [0, 3.3, -1.5], [0, 3.62, -2.2], 0.84, 0.62, 0.4, 0.88),
    P('neck1', [0, 3.68, -2.05], [0, 4.2, -2.75], 0.62, 0.52, 0.4, 0.86), P('neck2', [0, 4.2, -2.7], [0, 4.58, -3.35], 0.54, 0.46, 0.35, 0.88), P('head', [0, 4.7, -3.42], [0, 4.74, -3.92], 0.47, 0.41, 0.22, 1), P('head', [0, 4.66, -3.88], [0, 4.56, -4.92], 0.39, 0.27, 0.16, 0.78), P('head', [0, 4.93, -4.12], [0, 4.74, -4.98], 0.12, 0.09, 0.1),
    P('head', [-0.09, 4.42, -5.05], [0.09, 4.42, -5.05], 0.1, 0.1, 0.08), P('neck2', [0, 3.92, -3.0], [0, 4.1, -3.55], 0.3, 0.17, 0.25, 0.7), P('chest', [0, 2.72, -0.1], [0, 2.8, -1.1], 0.72, 0.72, 0.5, 0.86),
    ...sym((s) => [P('head', [s * 0.27, 4.42, -3.72], [s * 0.14, 4.39, -4.96], 0.115, 0.09, 0.07), P('head', [s * 0.36, 5.0, -3.8], [s * 0.27, 4.93, -4.3], 0.125, 0.07, 0.13), P('head', [s * 0.41, 4.88, -3.54], [s * 0.41, 4.8, -3.66], 0.13, 0.1, 0.07), P('head', [s * 0.35, 4.58, -3.5], [s * 0.26, 4.48, -4.02], 0.2, 0.13, 0.1), P('head', [s * 0.33, 4.5, -3.35], [s * 0.3, 4.34, -3.46], 0.25, 0.2, 0.18),
      P('jaw', [s * 0.24, 4.28, -3.4], [s * 0.11, 3.94, -4.74], 0.16, 0.11, 0.1), P('neck1', [s * 0.3, 3.95, -2.1], [s * 0.27, 4.5, -2.95], 0.3, 0.24, 0.2),
      P('chest', [s * 0.62, 2.85, -1.85], [s * 0.72, 2.5, -1.95], 0.17, 0.11, 0.15), P('chest', [s * 0.72, 2.5, -1.95], [s * 0.66, 2.42, -2.28], 0.1, 0.065, 0.08), P('chest', [s * 0.66, 2.42, -2.28], [s * 0.6, 2.32, -2.42], 0.05, 0.03, 0.04), P('chest', [s * 0.66, 2.42, -2.28], [s * 0.72, 2.3, -2.4], 0.05, 0.03, 0.04)]),
    P('jaw', [0, 4.2, -3.45], [0, 3.88, -4.78], 0.24, 0.15, 0.12, 0.95), P('jaw', [0, 3.82, -4.72], [0, 3.84, -4.8], 0.12, 0.11, 0.1),
    P('tail1', [0, 3.22, 0.9], [0, 3.17, 2.4], 0.74, 0.56, 0.4, 0.8), P('tail2', [0, 3.17, 2.4], [0, 3.1, 3.6], 0.56, 0.42, 0.3, 0.84), P('tail3', [0, 3.1, 3.6], [0, 3.1, 4.8], 0.42, 0.28, 0.25), P('tail4', [0, 3.1, 4.8], [0, 3.13, 5.8], 0.28, 0.17, 0.2), P('tail5', [0, 3.13, 5.8], [0, 3.2, 6.9], 0.17, 0.05, 0.15),
    ...[-3, -2, -1, 0, 1, 2, 3, 4, 5].map((i) => P(i < 0 ? 'chest' : i < 2 ? 'pelvis' : 'tail1', [0, 4.2 - Math.abs(i + 1) * 0.055 - (i > 1 ? (i - 1) * 0.1 : 0), i * 0.5], [0, 4.26 - Math.abs(i + 1) * 0.055 - (i > 1 ? (i - 1) * 0.1 : 0), i * 0.5 + 0.18], 0.1, 0.05, 0.16, 0.7)),
    ...leg.prims, cut([0.225, 4.68, -5.0], 0.115, 0.04), cut([-0.23, 4.68, -5.0], 0.085, 0.04), cut([0.38, 4.7, -4.45], 0.19, 0.1), cut([-0.38, 4.7, -4.45], 0.19, 0.1), cut([0.42, 4.78, -4.06], 0.09), cut([-0.42, 4.78, -4.06], 0.09),
  ],
  parts: () => [...teeth('head', 13, -3.86, -5.06, 0.265, 0.11, 4.34, 4.33, 0.2, false, 0xb9a988), ...teeth('jaw', 12, -3.85, -4.82, 0.24, 0.1, 4.43, 4.05, 0.2, true, 0xb0a080), ...eyes('head', 0.06, [0.345, 4.79, -4.03], 0x9a5a12, 1), ...claws({ tag: 'h', toe: [0.7, 0.19, 0], tip: 0.72, toes: 3, size: 0.26, color: 0x14120f })],
  color: (x, y, z, n, c) => {
    mixc(c, 0x504a3e, 0x2d2a24, n[1] * 0.6 + 0.35 + wob(x, y, z) * 0.18); tint(c, 0x827660, (-n[1] - 0.25) * 0.9 * (y > 1.4 ? 1 : 0.3));
    if (z < -3.3) tint(c, 0x5a4132, 0.25 + 0.25 * Math.max(0, n[1])); if (y < 0.6 && z < 1.2) tint(c, 0x24221e, 0.5);
    if (x > 0.02 && Math.hypot(x - 0.17, y - 4.62, z + 5.05) < 0.2) tint(c, 0x6b1f1a, 0.75);
    // Mouth lining.
    if (z < -3.5 && z > -5 && y < 4.42 && ((y > 4.05 && n[1] < -0.6) || (n[1] > 0.6 && y < 4.35))) tint(c, 0x6e2a2a, 0.8);
  },
  // Broken stripes over the back, then the scars: four raking the left flank and one across the muzzle.
  paint: `{ float mouth=smoothstep(2.2,3.2,vColor.r/max(vColor.g,0.001))*step(vRest.z,-3.4); diffuseColor.rgb=mix(diffuseColor.rgb,vColor.rgb*vec3(0.62,0.5,0.5)*(0.6+0.6*lump.b),mouth); skG*=1.0-0.85*mouth; skH=mix(skH,1.0,mouth);
    float back=smoothstep(2.7,3.7,vRest.y)*smoothstep(-3.6,-2.6,vRest.z), st=sin(vRest.z*2.6+sin(vRest.y*2.0)*0.7+(lump.b-0.5)*5.0); diffuseColor.rgb*=1.0-0.52*back*smoothstep(0.15,0.75,st)*smoothstep(0.3,0.6,fold.b+0.15);
    if(vRest.x<-0.25&&vRest.z>-1.9&&vRest.z<1.3) for(int i=0;i<4;i++){ float f=float(i),l=abs((vRest.y-3.75)+(vRest.z+1.7-f*0.34)*0.72+(lump.b-0.5)*0.16),e=clamp(min((vRest.y-2.45-f*0.12)*3.0,(3.95-f*0.1-vRest.y)*3.0),0.0,1.0),k=e*(1.0-smoothstep(0.012,0.045,l)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.27,0.20,0.165),k*0.75); skG*=1.0-0.7*k; }
    if(vRest.z<-4.1&&vRest.y>4.5){ float k=1.0-smoothstep(0.01,0.035,abs(vRest.x-0.05+(vRest.z+4.5)*0.35)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.30,0.22,0.18),k*0.7); skG*=1.0-0.7*k; } }`,
  legs: leg.legs, gait: { legs: [{ x: -0.7, z: 0.2, phase: 0 }, { x: 0.7, z: 0.2, phase: 0.5 }], stride: 3.4, strideK: 0.26, dutyWalk: 0.64, dutyRun: 0.4, runSpeed: 16, lift: 0.75, reach: 2.3 },
  neck: ['neck1', 'neck2'], head: 'head', jaw: 'jaw', jawRest: 0.27, tail: ['tail1', 'tail2', 'tail3', 'tail4', 'tail5'], spine: ['chest'], bob: 0.21, sway: 0.1,
};
