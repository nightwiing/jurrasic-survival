import * as THREE from 'three';
import { P, type Part, type Prim } from '../sdf';
import type { LegDef, RigDef } from '../rig';
export type V = [number, number, number];
/** Mirrors a leg description to both sides, adding bones, body volumes and IK definition. */
export function legPair(o: { tag: string; root: string; hip: V; knee: V; ankle: V; toe: V; tip: number; r: [number, number, number, number]; pole: 1 | -1; out: number; toes: number; hipIn: number; calf?: number; k?: number }): { bones: RigDef['bones']; prims: Prim[]; legs: LegDef[] } {
  const bones: RigDef['bones'] = [], prims: Prim[] = [], legs: LegDef[] = [], k = o.k ?? 0.2;
  for (const s of [-1, 1]) {
    const S = s < 0 ? 'L' : 'R', n = ['th', 'sh', 'me', 'ft'].map((b) => o.tag + b + S) as [string, string, string, string], m = (v: V): V => [v[0] * s, v[1], v[2]], [hip, knee, ank, toe] = [m(o.hip), m(o.knee), m(o.ankle), m(o.toe)];
    bones.push([n[0], o.root, hip], [n[1], n[0], knee], [n[2], n[1], ank], [n[3], n[2], toe]);
    prims.push(P(n[0], [hip[0] * o.hipIn, hip[1], hip[2]], knee, o.r[0], o.r[1], k * 1.6, 0.82), P(n[1], knee, ank, o.r[1], o.r[2], k), P(n[2], ank, toe, o.r[2], o.r[3], k));
    if (o.calf) prims.push(P(n[1], [knee[0], knee[1] * 0.86 + ank[1] * 0.14, knee[2] * 0.7 + ank[2] * 0.3], [knee[0], knee[1] * 0.5 + ank[1] * 0.5, knee[2] * 0.4 + ank[2] * 0.6], o.calf, o.calf * 0.75, k));
    const t = o.toe[1]; for (let i = 0; i < o.toes; i++) { const a = o.toes === 1 ? 0 : (i / (o.toes - 1) - 0.5) * 1.05, L = o.tip * (1 - Math.abs(a) * 0.32); prims.push(P(n[3], toe, [toe[0] + Math.sin(a) * L, t * 0.62, toe[2] - Math.cos(a) * L], o.r[3], o.r[3] * 0.52, k * 0.5)); }
    legs.push({ bones: n, root: o.root, hip, knee, ankle: ank, toe, pole: o.pole, out: o.out });
  }
  return { bones, prims, legs };
}
export function claws(o: { tag: string; toe: V; tip: number; toes: number; size: number; color: number }): Part[] {
  const l: Part[] = []; for (const s of [-1, 1]) for (let i = 0; i < o.toes; i++) { const a = o.toes === 1 ? 0 : (i / (o.toes - 1) - 0.5) * 1.05, L = o.tip * (1 - Math.abs(a) * 0.32) + o.size * 0.35, g = new THREE.ConeGeometry(o.size * 0.33, o.size, 6); g.rotateX(-Math.PI / 2 - 0.35); g.rotateY(-a); g.translate(o.toe[0] * s + Math.sin(a) * L, o.toe[1] * 0.55, o.toe[2] - Math.cos(a) * L); l.push({ bone: o.tag + 'ft' + (s < 0 ? 'L' : 'R'), geo: g, color: o.color }); } return l;
}
export const cone = (bone: string, r: number, h: number, at: V, dir: V, color: number, sides = 6): Part => { const g = new THREE.ConeGeometry(r, h, sides), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize()); g.translate(0, h * 0.42, 0); g.applyQuaternion(q); g.translate(...at); return { bone, geo: g, color }; };
export const ball = (bone: string, r: number, at: V, color: number, glow = 0): Part => ({ bone, geo: new THREE.SphereGeometry(r, 10, 7).translate(...at), color, glow });
/** Curved horn, beak or claw: a tapering tube through `pts`. `sx` squeezes it sideways. */
export const horn = (bone: string, pts: V[], radii: number[], color: number, sx = 1, sides = 10): Part => {
  const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), n = (pts.length - 1) * 5, pos: number[] = [], idx: number[] = [], t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0);
  for (let i = 0; i <= n; i++) { const u = i / n, k = u * (radii.length - 1), j = Math.min(radii.length - 2, k | 0), r = radii[j]! + (radii[j + 1]! - radii[j]!) * (k - j); c.getPoint(u, q); c.getTangent(u, t); b.crossVectors(t, X).normalize(); a.crossVectors(b, t).normalize(); for (let s = 0; s < sides; s++) { const w = s / sides * Math.PI * 2, x = Math.cos(w) * r * sx, y = Math.sin(w) * r; pos.push(q.x + a.x * x + b.x * y, q.y + a.y * x + b.y * y, q.z + a.z * x + b.z * y); } }
  for (let i = 0; i < n; i++) for (let s = 0; s < sides; s++) { const p = i * sides + s, e = i * sides + (s + 1) % sides; idx.push(p, e, p + sides, e, e + sides, p + sides); }
  const o = pos.length / 3; c.getPoint(1, q); pos.push(q.x, q.y, q.z); for (let s = 0; s < sides; s++) idx.push(n * sides + s, n * sides + (s + 1) % sides, o);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return { bone, geo: g, color };
};
export const eyes = (bone: string, r: number, at: V, iris: number, glow: number, round = false): Part[] => [-1, 1].flatMap((s) => { const p = new THREE.SphereGeometry(r * 0.5, 8, 6).scale(0.6, round ? 1.05 : 1.5, round ? 1.05 : 0.6).translate(at[0] * s + s * r * 0.72, at[1], at[2] - r * 0.42); return [ball(bone, r, [at[0] * s, at[1], at[2]], iris, glow), { bone, geo: p, color: 0x050505 }]; });
export const teeth = (bone: string, n: number, z0: number, z1: number, x0: number, x1: number, y0: number, y1: number, len: number, up: boolean, color = 0xd9d0b0): Part[] => { const l: Part[] = []; for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const t = i / (n - 1), L = len * (0.7 + 0.5 * Math.sin(i * 2.3) ** 2); l.push(cone(bone, L * 0.24, L, [s * (x0 + (x1 - x0) * t), y0 + (y1 - y0) * t, z0 + (z1 - z0) * t], [s * 0.12, up ? 1 : -1, up ? 0 : 0.18], color, 5)); } return l; };
/** A thin leaf-shaped feather lying along `dir`. */
export const feather = (bone: string, at: V, dir: V, len: number, w: number, color: number, side: V = [0, 1, 0]): Part => {
  const d = new THREE.Vector3(...dir).normalize(), b = new THREE.Vector3().crossVectors(d, new THREE.Vector3(...side)).normalize().multiplyScalar(w), a = new THREE.Vector3(...at), g = new THREE.BufferGeometry(), p = (t: number, s: number) => a.clone().addScaledVector(d, len * t).addScaledVector(b, s).toArray(); const q = [p(0, 0), p(0.45, 1), p(1, 0), p(0.45, -1)]; g.setAttribute('position', new THREE.Float32BufferAttribute([...q[0]!, ...q[1]!, ...q[2]!, ...q[0]!, ...q[2]!, ...q[3]!], 3)); return { bone, geo: g, color, glow: -2 };
};
export const mixc = (out: THREE.Color, a: number, b: number, t: number): THREE.Color => out.set(a).lerp(_t.set(b), Math.max(0, Math.min(1, t)));
const _t = new THREE.Color(); export const tint = (out: THREE.Color, b: number, t: number): THREE.Color => out.lerp(_t.set(b), Math.max(0, Math.min(1, t)));
export const wob = (x: number, y: number, z: number): number => Math.sin(x * 3.1 + z * 2.3) * Math.cos(y * 2.7 - z * 1.7) + 0.5 * Math.sin(z * 6.1 + y * 5.3);
