import * as THREE from 'three';
import { assemble, buildHull, P, type Prim } from '../creatures/sdf';
/** Wren, the night-shift mechanic, sculpted like the animals: one smooth skin over simple volumes. Metres; body X is centred on the seat, the head's origin is the base of the neck. */
export const NECK = [0, 1.3, 0.33] as const;
const both = (f: (s: number) => Prim[]): Prim[] => [...f(-1), ...f(1)], B = 'b';
export function driverGeometry(): { body: THREE.BufferGeometry; head: THREE.BufferGeometry } {
  const SKIN = 0xa8745a, HAIR = 0x2c1d13, CAP = 0x7c2f22, JACKET = 0x474c38, GLOVE = 0x2b2119, JEANS = 0x27303c;
  const body = buildHull([
    P(B, [0, 0.84, 0.35], [0, 1.0, 0.37], 0.135, 0.135, 0.08), P(B, [0, 1.04, 0.365], [0, 1.15, 0.36], 0.14, 0.13, 0.08), P(B, [0, 1.2, 0.35], [0, 1.31, 0.33], 0.052, 0.047, 0.04), P(B, [-0.035, 1.235, 0.345], [0.035, 1.235, 0.345], 0.062, 0.062, 0.03),
    ...both((s) => [P(B, [s * 0.05, 1.19, 0.36], [s * 0.165, 1.175, 0.35], 0.07, 0.064, 0.06), P(B, [s * 0.18, 1.165, 0.34], [s * 0.245, 0.98, 0.2], 0.056, 0.047, 0.04), P(B, [s * 0.245, 0.98, 0.2], [s * 0.165, 1.075, 0.035], 0.046, 0.033, 0.03), P(B, [s * 0.162, 1.08, 0.025], [s * 0.15, 1.115, -0.03], 0.034, 0.03, 0.02), P(B, [s * 0.075, 0.84, 0.3], [s * 0.11, 0.87, -0.08], 0.085, 0.064, 0.05)]),
  ], [B], 0.0145, 0.1);
  const head = buildHull([
    P(B, [0, 0.135, 0.0], [0, 0.15, 0.03], 0.079, 0.083, 0.03), P(B, [0, 0.055, -0.052], [0, 0.1, -0.02], 0.036, 0.062, 0.04), P(B, [0, -0.05, 0.0], [0, 0.07, 0.01], 0.045, 0.043, 0.03), P(B, [0, 0.092, -0.098], [0, 0.125, -0.08], 0.011, 0.008, 0.014), P(B, [-0.014, 0.062, -0.084], [0.014, 0.062, -0.084], 0.009, 0.009, 0.012),
    P(B, [0, 0.17, 0.0], [0, 0.178, 0.022], 0.09, 0.093, 0.012), P(B, [-0.03, 0.165, -0.085], [0.03, 0.165, -0.085], 0.022, 0.022, 0.02), P(B, [0, 0.115, 0.1], [0, 0.0, 0.125], 0.03, 0.016, 0.02),
    ...both((s) => [P(B, [s * 0.034, 0.095, -0.058], [s * 0.045, 0.1, -0.04], 0.024, 0.026, 0.02), P(B, [s * 0.082, 0.1, 0.006], [s * 0.084, 0.125, 0.012], 0.013, 0.016, 0.01), P(B, [s * 0.016, 0.14, -0.078], [s * 0.045, 0.142, -0.068], 0.009, 0.008, 0.012)]),
  ], [B], 0.0085, 0.1);
  const eye = (s: number) => ({ bone: B, geo: new THREE.SphereGeometry(0.0085, 8, 6).translate(s * 0.03, 0.119, -0.0755), color: 0x140d09 });
  // Brim: a thin curved half disc at the front of the cap.
  const brim = new THREE.CylinderGeometry(0.088, 0.088, 0.007, 20, 1, false, Math.PI / 2, Math.PI).scale(0.95, 1, 0.95).rotateX(0.14).translate(0, 0.164, -0.05);
  return {
    body: assemble(body, [], [B], (x, y, z, n, c) => { const v = 1 + 0.12 * Math.sin(x * 41 + y * 23) * Math.sin(z * 37 - y * 31); if (y > 1.275 && Math.abs(x) < 0.07) c.set(SKIN); else if (z < 0.05 && y > 1.0) c.set(GLOVE); else if (y < 0.95 && z < 0.27) c.set(JEANS); else { c.set(JACKET); if ((Math.abs(x) < 0.006 && z < 0.3) || (y > 1.265 && n[1] > 0)) c.multiplyScalar(0.5); if (y > 1.04 && y < 1.07 && Math.abs(x) < 0.15) c.set(0x9a9c86); } c.multiplyScalar(v * (0.8 + 0.2 * n[1])); }),
    head: assemble(head, [eye(-1), eye(1), { bone: B, geo: brim, color: 0x5e2319 }], [B], (x, y, z, n, c) => {
      if (y > 0.158 + z * 0.12) { c.set(CAP); if (Math.abs(x) < 0.004) c.multiplyScalar(0.7); } else if (z > 0.028 || (z > 0.0 && y > 0.12)) c.set(HAIR).multiplyScalar(0.8 + 0.4 * Math.abs(Math.sin(x * 260))); else { c.set(SKIN); if (y > 0.133 && y < 0.15 && z < -0.05 && Math.abs(x) > 0.012) c.lerp(_h.set(HAIR), 0.75); if (y > 0.055 && y < 0.069 && z < -0.075) c.lerp(_h.set(0x7c3f35), 0.7); if (Math.abs(x) > 0.02 && y < 0.1) c.lerp(_h.set(0x9c5c48), 0.25); }
      c.multiplyScalar(0.86 + 0.14 * n[1]); }),
  };
}
const _h = new THREE.Color();
