import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../core/rng';
import type { PropType } from './props';

/** All prop meshes are built here from code. Vertex colours carry the palette; normals are smooth. */
type G = THREE.BufferGeometry;
const V3 = THREE.Vector3, C = (h: number) => new THREE.Color(h);
export function paint(g: G, a: THREE.ColorRepresentation, b?: THREE.ColorRepresentation, noise = 0.12): G {
  const n = g.index ? g : g, p = n.attributes.position!, ca = new THREE.Color(a), cb = new THREE.Color(b ?? a), o = new Float32Array(p.count * 3), t = new THREE.Color();
  n.computeBoundingBox(); const y0 = n.boundingBox!.min.y, dy = Math.max(1e-3, n.boundingBox!.max.y - y0);
  for (let i = 0; i < p.count; i++) { t.copy(ca).lerp(cb, (p.getY(i) - y0) / dy); const k = 1 + noise * Math.sin(p.getX(i) * 7.1 + p.getY(i) * 3.3 + p.getZ(i) * 9.7); o[i * 3] = t.r * k; o[i * 3 + 1] = t.g * k; o[i * 3 + 2] = t.b * k; }
  n.setAttribute('color', new THREE.BufferAttribute(o, 3)); n.deleteAttribute('uv'); return n;
}
export const merge = (l: G[]): G => {
  const anyNon = l.some((g) => !g.index); const r = mergeGeometries(anyNon ? l.map((g) => (g.index ? g.toNonIndexed() : g)) : l, false);
  if (!r) throw new Error('geometry merge failed'); return r;
};
/** Tube along points with per-point radius. */
export function tube(pts: THREE.Vector3[], radii: number[], sides = 7, cap = true): G {
  const pos: number[] = [], idx: number[] = [], up = new V3(), t = new V3(), n = new V3(), b = new V3();
  for (let i = 0; i < pts.length; i++) {
    t.subVectors(pts[Math.min(i + 1, pts.length - 1)]!, pts[Math.max(0, i - 1)]!).normalize();
    up.set(Math.abs(t.x) < 0.8 ? 1 : 0, 0, Math.abs(t.x) < 0.8 ? 0 : 1); b.crossVectors(t, up).normalize(); n.crossVectors(b, t);
    for (let s = 0; s < sides; s++) { const a = s / sides * Math.PI * 2, r = radii[i]!; pos.push(pts[i]!.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r, pts[i]!.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r, pts[i]!.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r); }
  }
  for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < sides; s++) { const a = i * sides + s, c = i * sides + (s + 1) % sides, d = a + sides, e = c + sides; idx.push(a, c, d, c, e, d); }
  if (cap) { const o = pos.length / 3, l = pts.length - 1; pos.push(pts[0]!.x, pts[0]!.y, pts[0]!.z, pts[l]!.x, pts[l]!.y, pts[l]!.z); for (let s = 0; s < sides; s++) { idx.push(o, (s + 1) % sides, s); idx.push(o + 1, l * sides + s, l * sides + (s + 1) % sides); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function blob(r: number, detail: number, sx: number, sy: number, sz: number, rough: number, rng: Rng): G {
  const g0 = new THREE.IcosahedronGeometry(r, detail); g0.deleteAttribute('uv'); g0.deleteAttribute('normal');
  const p = g0.attributes.position!, s1 = rng.range(0, 9), v = new V3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const q = v.clone().normalize(), k = 1 + rough * (Math.sin(q.x * 5.1 + s1) * Math.cos(q.y * 4.3 + s1 * 2) + 0.6 * Math.sin(q.z * 8.7 + q.x * 6 + s1)); p.setXYZ(i, v.x * k * sx, v.y * k * sy, v.z * k * sz); }
  // Weld for smooth normals.
  const map = new Map<string, number>(), pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < p.count; i++) { const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; let j = map.get(key); if (j === undefined) { j = pos.length / 3; map.set(key, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); } idx.push(j); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const at = (g: G, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0): G => { g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); return g; };
const box = (w: number, h: number, d: number): G => new THREE.BoxGeometry(w, h, d);
const cyl = (a: number, b: number, h: number, n = 8): G => new THREE.CylinderGeometry(a, b, h, n);

function trunk(h: number, r: number, sides: number, segs: number, butt: number, rng: Rng): G {
  const pts: THREE.Vector3[] = [], rad: number[] = []; let x = 0, z = 0;
  for (let i = 0; i <= segs; i++) { const t = i / segs; pts.push(new V3(x, -0.6 + t * h, z)); x += rng.range(-0.35, 0.35) * h / 30; z += rng.range(-0.35, 0.35) * h / 30; rad.push(r * (1 - 0.55 * t) * (1 + butt * Math.exp(-t * h * 0.62))); }
  const g = tube(pts, rad, sides, false), p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)), f = 1 + (0.09 + butt * 0.34 * Math.exp(-Math.max(0, y) * 0.55)) * Math.sin(a * 5 + y * 0.12); p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f); }
  g.computeVertexNormals(); return g;
}
function giant(seed: number, far: boolean, buttress: number): G {
  const r = new Rng(seed), l: G[] = [paint(trunk(31, buttress > 1 ? 1.2 : 0.98, far ? 6 : 11, far ? 3 : 9, buttress, r), 0x3a3026, 0x2c3a35)];
  const n = far ? 4 : 9;
  for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r.range(-0.4, 0.4), d = r.range(1.6, 5.2), y = r.range(17, 31); l.push(at(paint(blob(r.range(3.2, 4.8), 1, 1.15, 0.5, 1.15, 0.13, r), 0x0e2a25, 0x24503f), Math.cos(a) * d, y, Math.sin(a) * d)); }
  if (!far) {
    for (let i = 0; i < 4; i++) { const a = r.range(0, 6.28), y = r.range(11, 20), len = r.range(3, 5); l.push(paint(tube([new V3(0, y, 0), new V3(Math.cos(a) * len * 0.6, y + 1.2, Math.sin(a) * len * 0.6), new V3(Math.cos(a) * len, y + 2.8, Math.sin(a) * len)], [0.32, 0.2, 0.1], 5), 0x352c24, 0x2b352e)); }
    for (let i = 0; i < 6; i++) { const a = r.range(0, 6.28), d = r.range(1, 4), y = r.range(16, 22), L = r.range(5, 11); l.push(paint(tube([new V3(Math.cos(a) * d, y, Math.sin(a) * d), new V3(Math.cos(a) * d * 1.05, y - L * 0.5, Math.sin(a) * d * 1.05 + 0.3), new V3(Math.cos(a) * d, y - L, Math.sin(a) * d)], [0.07, 0.055, 0.03], 3, false), 0x2c4a34, 0x243a2c)); }
    for (let i = 0; i < 5; i++) { const a = r.range(0, 6.28), y = r.range(1, 7); l.push(at(paint(blob(0.5, 1, 1.2, 0.35, 1.2, 0.1, r), 0x3c5d33, 0x547a3e), Math.cos(a) * 1.08, y, Math.sin(a) * 1.08)); }
  }
  return merge(l);
}
function tree(seed: number, far: boolean): G {
  const r = new Rng(seed), l: G[] = [paint(trunk(8, 0.34, far ? 4 : 7, far ? 2 : 5, 0.9, r), 0x46382a, 0x3a4436)], n = far ? 3 : 6;
  for (let i = 0; i < n; i++) { const a = i / n * 6.28, d = i === 0 ? 0 : r.range(0.9, 2.1); l.push(at(paint(blob(r.range(1.3, 2), 1, 1.1, 0.7, 1.1, 0.15, r), 0x17382c, 0x3b6a45), Math.cos(a) * d, r.range(6, 9.3), Math.sin(a) * d)); }
  return merge(l);
}
/** A curved leaf blade: strip bending outward and down, double sided. */
function frond(len: number, w: number, lift: number, droop: number, segs: number, ang: number, a: number, b: number, leaflets = false): G {
  const pos: number[] = [], idx: number[] = [], ca = Math.cos(ang), sa = Math.sin(ang), norm: number[] = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, d = len * (t - 0.1 * t * t), y = lift * Math.sin(t * 1.9) - droop * t * t, ww = w * Math.sin(Math.min(1, t * 1.15 + 0.1) * Math.PI) * (leaflets && i % 2 ? 0.55 : 1) + 0.01;
    for (const s of [-1, 0, 1]) { const px = d, pz = s * ww, py = y - Math.abs(s) * ww * 0.35; pos.push(px * ca - pz * sa, py, px * sa + pz * ca); norm.push(-0.25 * ca - s * 0.3 * sa, 0.9, -0.25 * sa + s * 0.3 * ca); }
  }
  for (let i = 0; i < segs; i++) for (let s = 0; s < 2; s++) { const q = i * 3 + s; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3)); g.setIndex(idx); return paint(g, a, b, 0.05);
}
function rock(seed: number, detail: number, sy: number, spiky = 0.2): G { const r = new Rng(seed); const g = blob(1, detail, 1.08, sy, 1, spiky, r); g.translate(0, sy * 0.5, 0); return paint(g, 0x2e3a3c, 0x6d7a74, 0.1); }
function build(): Record<PropType, { near: G; far: G | null }> {
  const R = new Rng(4242), one = (g: G, far: G | null = null) => ({ near: g, far });
  const fern: G[] = []; for (let i = 0; i < 8; i++) fern.push(frond(R.range(0.95, 1.3), 0.17, 0.62, 0.42, 4, i / 8 * 6.28 + R.range(-0.2, 0.2), 0x1f4a30, 0x4f8a4c, true));
  const grass: G[] = []; for (let i = 0; i < 7; i++) grass.push(at(frond(0.62, 0.045, 0.75, 0.3, 3, i / 7 * 6.28 + R.range(-0.3, 0.3), 0x2b4a2c, 0x70945a), R.range(-0.2, 0.2), 0, R.range(-0.2, 0.2)));
  const cycad: G[] = [paint(at(cyl(0.2, 0.28, 0.7, 7), 0, 0.3, 0), 0x3a2e22, 0x4d3f2c)]; for (let i = 0; i < 11; i++) cycad.push(at(frond(1.7, 0.24, 0.95, 0.85, 6, i / 11 * 6.28, 0x1c4634, 0x4d8b55, true), 0, 0.6, 0));
  const reed: G[] = []; for (let i = 0; i < 6; i++) { const x = R.range(-0.4, 0.4), z = R.range(-0.4, 0.4), h = R.range(1.2, 2); reed.push(paint(tube([new V3(x, -0.4, z), new V3(x * 1.2, h * 0.6, z), new V3(x * 1.6, h, z * 1.3)], [0.03, 0.022, 0.008], 3, false), 0x31502f, 0x86985a)); if (i % 2) reed.push(at(paint(cyl(0.05, 0.05, 0.28, 5), 0x4b3320), x * 1.6, h, z * 1.3)); }
  const shroom: G[] = []; for (let i = 0; i < 4; i++) { const x = R.range(-0.3, 0.3), z = R.range(-0.3, 0.3), h = R.range(0.12, 0.3); shroom.push(at(paint(cyl(0.02, 0.03, h, 4), 0x9fd9c0), x, h / 2, z), at(paint(new THREE.SphereGeometry(h * 0.45, 7, 4, 0, 6.3, 0, 1.6), 0x46c4a8, 0x8ff5d8), x, h, z)); }
  const bam = (far: boolean, seed: number): G => { const r = new Rng(seed), l: G[] = []; const n = far ? 3 : 5;
    for (let i = 0; i < n; i++) { const x = r.range(-0.42, 0.42), z = r.range(-0.42, 0.42), h = r.range(9.5, 14), lx = r.range(-1.5, 1.5), lz = r.range(-1.5, 1.5), pts: THREE.Vector3[] = [], rad: number[] = [], S = far ? 2 : 7;
      for (let k = 0; k <= S; k++) { const t = k / S; pts.push(new V3(x + lx * t * t, -0.3 + h * t, z + lz * t * t)); rad.push(0.085 * (1 - 0.5 * t)); }
      l.push(paint(tube(pts, rad, far ? 3 : 5, false), 0x3d5a33, 0x7d9a55, 0.05));
      if (!far) for (let k = 1; k < 5; k++) { const p = pts[k]!; l.push(at(paint(cyl(0.1, 0.1, 0.05, 5), 0x9fae72), p.x, p.y, p.z)); }
      for (let k = 0; k < (far ? 2 : 6); k++) { const t = r.range(0.45, 1), p = pts[Math.round(t * S)]!; l.push(at(frond(r.range(1.2, 2), far ? 0.42 : 0.2, 0.3, 0.9, 3, r.range(0, 6.28), 0x274f33, 0x5f8a4b), p.x, p.y, p.z)); }
    } return merge(l); };
  const shoots: G[] = []; for (let i = 0; i < 5; i++) { const x = R.range(-0.5, 0.5), z = R.range(-0.5, 0.5), h = R.range(1.1, 2.3); shoots.push(paint(tube([new V3(x, -0.1, z), new V3(x * 1.2, h, z * 1.2)], [0.04, 0.02], 4, false), 0x4a6a3a, 0x86a35c)); for (let k = 0; k < 3; k++) shoots.push(at(frond(0.8, 0.09, 0.2, 0.4, 3, R.range(0, 6.28), 0x2b5636, 0x6b9850), x, h * R.range(0.5, 1), z)); }
  const dead = (seed: number): G => { const r = new Rng(seed), l: G[] = [paint(trunk(10.5, 0.42, 7, 6, 0.8, r), 0x3e3a37, 0x8a8478)]; for (let i = 0; i < 7; i++) { const a = r.range(0, 6.28), y = r.range(4, 10), L = r.range(1.4, 3.4); l.push(paint(tube([new V3(0, y, 0), new V3(Math.cos(a) * L * 0.6, y + L * 0.35, Math.sin(a) * L * 0.6), new V3(Math.cos(a) * L, y + L * 0.95, Math.sin(a) * L)], [0.16, 0.09, 0.03], 5), 0x55504a, 0x8d877b)); } return merge(l); };
  const palm: G[] = [paint(tube([new V3(0, -0.5, 0), new V3(0.4, 3, 0), new V3(1.1, 6, 0.2), new V3(2, 8.4, 0.3)], [0.34, 0.24, 0.19, 0.16], 7), 0x4a3c2b, 0x6b5a40)]; for (let i = 0; i < 11; i++) palm.push(at(frond(3.3, 0.42, 1.1, 2.3, 6, i / 11 * 6.28, 0x1f4a33, 0x5d9553, true), 2, 8.4, 0.3));
  const log = (): G => { const r = new Rng(8), g = tube([new V3(-3.5, 0.62, 0), new V3(-1.2, 0.68, 0.06), new V3(1.2, 0.64, -0.06), new V3(3.5, 0.58, 0.02)], [0.66, 0.62, 0.58, 0.5], 10), l = [paint(g, 0x35291f, 0x5d5138)]; for (let i = 0; i < 6; i++) l.push(at(paint(blob(0.42, 1, 1.5, 0.3, 1, 0.1, r), 0x466a34, 0x6d9148), r.range(-3, 3), 1.16, r.range(-0.2, 0.2))); l.push(at(paint(cyl(0.08, 0.14, 0.9, 5), 0x4a3c2b), 1.4, 1.2, 0.3, 0, 0.6)); return merge(l); };
  const stump = merge([paint(trunk(1.7, 0.72, 9, 3, 0.6, new Rng(5)), 0x3a2e22, 0x5d4c35), at(paint(cyl(0.5, 0.52, 0.06, 9), 0xa58a5b), 0, 1.06, 0)]);
  const roots: G[] = []; for (let i = 0; i < 4; i++) { const a = R.range(0, 6.28), L = R.range(1.6, 3); roots.push(paint(tube([new V3(0, -0.1, 0), new V3(Math.cos(a) * L * 0.4, 0.3, Math.sin(a) * L * 0.4), new V3(Math.cos(a + 0.3) * L * 0.8, 0.14, Math.sin(a + 0.3) * L * 0.8), new V3(Math.cos(a + 0.3) * L, -0.2, Math.sin(a + 0.3) * L)], [0.22, 0.16, 0.11, 0.05], 5), 0x3a2f25, 0x544734)); }
  const crate = merge([paint(at(box(1.5, 1.4, 1.5), 0, 0.72, 0), 0x5b4a30, 0x7d6844), ...[-0.7, 0.7].flatMap((y) => [-0.7, 0.7].map((x) => at(paint(box(1.62, 0.16, 0.16), 0x3a2f20), 0, 0.72 + y, x))), ...[-0.7, 0.7].flatMap((y) => [-0.7, 0.7].map((x) => at(paint(box(0.16, 1.56, 0.16), 0x3a2f20), y, 0.74, x)))]);
  const barrel = merge([paint(at(cyl(0.44, 0.44, 1.2, 12), 0, 0.62, 0), 0x7a3520, 0xa14a28), ...[0.25, 0.65, 1.05].map((y) => at(paint(cyl(0.47, 0.47, 0.07, 12), 0x4a2417), 0, y, 0)), at(paint(cyl(0.36, 0.36, 0.05, 10), 0xd8c89a), 0, 1.23, 0)]);
  const wheel = (x: number, z: number) => at(paint(cyl(0.46, 0.46, 0.34, 12), 0x14181a), x, 0.42, z, 0, 0, Math.PI / 2);
  const truck = merge([paint(at(box(2, 0.7, 4.9), 0, 0.85, 0), 0x3c4d46, 0x5a6e62), paint(at(new THREE.CylinderGeometry(0.98, 1.36, 0.95, 4, 1), 0, 1.66, 0.5, Math.PI / 4), 0x2c3a38, 0x6b8074), at(paint(box(1.9, 0.12, 1.5), 0x2a3230), 0, 1.22, -1.6), ...[-1, 1].flatMap((s) => [wheel(s * 0.92, 1.5), wheel(s * 0.92, -1.5)]), at(paint(box(1.96, 0.2, 0.14), 0x1b2220), 0, 0.72, -2.52), ...[-0.65, 0.65].map((x) => at(paint(box(0.3, 0.2, 0.08), 0xb8c0a8), x, 0.98, -2.48)), at(paint(cyl(0.02, 0.02, 1.4, 4), 0x222222), 0.7, 2.6, 1)]);
  const bench = merge([paint(at(box(3.3, 0.12, 1.1), 0, 0.95, 0), 0x6b5836, 0x7a6640), ...[-1.45, 1.45].flatMap((x) => [-0.4, 0.4].map((z) => at(paint(box(0.12, 0.95, 0.12), 0x2f3a38), x, 0.47, z))), at(paint(box(0.7, 0.45, 0.5), 0x9c3b22), -0.9, 1.24, 0), at(paint(cyl(0.12, 0.12, 0.5, 8), 0xc9992e), 0.6, 1.26, 0.1), at(paint(box(0.5, 0.2, 0.3), 0x44524e), 1.1, 1.1, -0.2)]);
  const column = merge([paint(at(box(0.42, 9, 0.42), 0, 4.5, 0), 0x35423f, 0x465450), paint(at(box(0.6, 0.5, 0.6), 0, 0.25, 0), 0xc58d22), paint(at(box(0.44, 1.2, 0.44), 0, 1.1, 0), 0xb88424)]);
  const cont = (h: number, a: number, b: number): G => { const l: G[] = [paint(at(box(2.5, 2.75, 6.7), 0, 1.4 + h, 0), a, b, 0.04)]; for (let i = -7; i <= 7; i++) for (const s of [-1, 1]) l.push(at(paint(box(0.08, 2.5, 0.16), b), s * 1.28, 1.4 + h, i * 0.44)); for (const s of [-1, 1]) for (const z of [-1, 1]) l.push(at(paint(box(0.18, 2.86, 0.18), 0x222b2a), s * 1.24, 1.42 + h, z * 3.33)); return merge(l); };
  const lampG = merge([paint(at(cyl(0.07, 0.12, 4.2, 6), 0, 2.1, 0), 0x2c3533), at(paint(box(1.2, 0.08, 0.08), 0x2c3533), -0.5, 4.15, 0), at(paint(box(0.5, 0.14, 0.26), 0xffc070), -1, 4.06, 0)]);
  const lantern = merge([paint(at(cyl(0.05, 0.08, 2.4, 6), 0, 1.2, 0), 0x3a3026, 0x5a4a34), at(paint(box(0.5, 0.06, 0.06), 0x3a3026), 0.18, 2.35, 0)]);
  const fence = merge([...[-2.9, 0, 2.9].map((x) => paint(at(box(0.16, 3.6, 0.16), x, 1.8, 0), 0x4b5754, 0x68746f)), ...[0.6, 1.2, 1.8, 2.4, 3, 3.5].map((y) => at(paint(cyl(0.018, 0.018, 6, 3), 0x9aa39c), 0, y, 0, 0, 0, Math.PI / 2))]);
  const pipe = paint(at(new THREE.CylinderGeometry(0.75, 0.75, 6.4, 14, 1, true), 0, 0.75, 0, 0, 0, Math.PI / 2), 0x5e6a66, 0x8b9790);
  const boll = merge([paint(at(cyl(0.2, 0.26, 1, 8), 0, 0.5, 0), 0x2b3432), at(paint(cyl(0.3, 0.3, 0.14, 8), 0xd06a28), 0, 1, 0)]);
  const shack = merge([paint(at(box(8.2, 4.4, 6.6), 0, 2.2, 0), 0x33403d, 0x4c5a54), paint(at(new THREE.CylinderGeometry(0.1, 5.4, 1.7, 4, 1), 0, 5.2, 0, Math.PI / 4), 0x4a2a20, 0x5e3426), ...[-2.4, 0, 2.4].flatMap((x) => [-1, 1].map((s) => at(paint(box(1.1, 1.1, 0.1), 0x141c1c), x, 2.9, s * 3.32)))]);
  const pylon = merge([...[0, 1, 2].map((i) => { const a = i / 3 * 6.28; return paint(tube([new V3(Math.cos(a) * 1.0, -0.3, Math.sin(a) * 1.0), new V3(Math.cos(a) * 0.22, 9, Math.sin(a) * 0.22)], [0.09, 0.06], 5), 0x3b4643, 0xc46a2c); }), ...[2, 4, 6].map((y) => at(paint(new THREE.TorusGeometry(1.0 - y * 0.085, 0.035, 4, 3), 0x55625e), 0, y, 0, 0, Math.PI / 2)), at(paint(box(0.7, 0.9, 0.7), 0xd9a02c), 0, 9.2, 0), at(paint(cyl(0.05, 0.05, 2.4, 4), 0x99a29b), 0, 10.6, 0), at(paint(box(1.1, 0.7, 0.08), 0xd9a02c, 0xe8d9ae), 0, 2.6, 0.75)]);
  const pebble = merge([0, 1, 2].map((i) => at(rock(i + 60, 1, 0.6), i * 0.4 - 0.4, 0, (i % 2) * 0.3).scale(0.24, 0.2, 0.24)));
  const boulder = rock(12, 3, 0.85, 0.16); boulder.scale(1.9, 1.95, 1.9); const crag = rock(29, 3, 1.35, 0.24); crag.scale(3.2, 4.2, 3.2);
  const bf = rock(12, 1, 0.85, 0.16); bf.scale(1.9, 1.95, 1.9); const cf = rock(29, 1, 1.35, 0.24); cf.scale(3.2, 4.2, 3.2);
  const sap: G[] = [paint(tube([new V3(0, -0.2, 0), new V3(0.1, 2.6, 0), new V3(0, 5.4, 0.1)], [0.11, 0.08, 0.03], 5), 0x4a4030, 0x56664a)]; for (let i = 0; i < 14; i++) sap.push(at(frond(R.range(1, 1.7), 0.32, 0.4, 0.6, 3, i * 2.4, 0x23503a, 0x66985a), 0, 1.7 + i * 0.27, 0));
  void C;
  return {
    giantA: one(giant(11, false, 1), giant(11, true, 1)), giantB: one(giant(23, false, 1.7), giant(23, true, 1.7)), tree: one(tree(5, false), tree(5, true)), sapling: one(merge(sap)), dead: one(dead(3)), palm: one(merge(palm)),
    fern: one(merge(fern)), grass: one(merge(grass)), cycad: one(merge(cycad)), reed: one(merge(reed)), shroom: one(merge(shroom)), pebble: one(pebble), bamboo: one(bam(false, 9), bam(true, 9)), shoots: one(merge(shoots)),
    rock: one(rock(3, 2, 0.95), rock(3, 1, 0.95)), boulder: one(boulder, bf), crag: one(crag, cf), log: one(log()), stump: one(stump), root: one(merge(roots)), crate: one(crate), barrel: one(barrel), truck: one(truck), bench: one(bench), column: one(column),
    container: one(cont(0, 0x23474a, 0x3a6a68)), containerHigh: one(merge([cont(0, 0x6a3524, 0x8f4a30), cont(2.86, 0x4a5540, 0x6d7a58)])), lamp: one(lampG), lantern: one(lantern), fence: one(fence), pipe: one(pipe), bollard: one(boll), shack: one(shack), pylon: one(pylon),
  };
}
let cache: ReturnType<typeof build> | null = null;
export const propGeometry = () => (cache ??= build());
