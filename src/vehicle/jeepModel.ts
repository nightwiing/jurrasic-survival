import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { merge, paint, tube } from '../world/propGeometry';
import { project } from './livery';

/** Shape of the park Jeep, in real metres: nose at -Z, ground at y = 0. JeepView scales it to game size. */
type G = THREE.BufferGeometry; type P2 = [number, number];
export const JEEP = { wheelR: 0.38, wheelX: 0.71, frontZ: -1.31, rearZ: 1.1, eye: [-0.34, 1.41, 0.28] as const };
const BLACK = 0x17191a, TRIM = 0x24282a, TAN = 0xa8672c, TW = 0.73;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const box = (w: number, h: number, d: number, x: number, y: number, z: number): G => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const flat = (c: number, g: G): G => paint(g, c, undefined, 0.015);
const soup = (pos: number[], crease = 0.6): G => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return toCreasedNormals(g, crease); };
/** Square bar between two points. */
function bar(a: THREE.Vector3, b: THREE.Vector3, w: number, h = w): G { const m = new THREE.Matrix4().lookAt(a, b, Math.abs(b.y - a.y) > a.distanceTo(b) * 0.9 ? v3(0, 0, 1) : v3(0, 1, 0)).setPosition(a.clone().add(b).multiplyScalar(0.5)); return new THREE.BoxGeometry(w, h, a.distanceTo(b) + w * 0.6).applyMatrix4(m); }
/** Extrudes an outline, then moves every point through `f`. `flip` keeps faces outward when `f` mirrors. */
function plate(s: THREE.Shape, depth: number, f: (a: number, b: number, c: number) => THREE.Vector3, flip: boolean, bevel = 0.012): G {
  const e = new THREE.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, bevel), q = e.index ? e.toNonIndexed() : e, p = q.attributes.position!, o: number[] = [];
  for (let i = 0; i < p.count; i += 3) for (const k of flip ? [0, 2, 1] : [0, 1, 2]) { const v = f(p.getX(i + k), p.getY(i + k), p.getZ(i + k)); o.push(v.x, v.y, v.z); }
  return soup(o);
}
const outline = (l: P2[]): THREE.Shape => new THREE.Shape(l.map(([a, b]) => new THREE.Vector2(a, b)));
/** Body-side plate drawn in (z, y). */
const sidePlate = (s: THREE.Shape, side: number, out = TW, th = 0.05): G => plate(s, th, (a, b, c) => v3(side * (out - th + c), b, a), side > 0);
/** Skins a row of cross-sections, with end caps. */
function loft(rows: THREE.Vector3[][], crease: number): G {
  const o: number[] = [], tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => { o.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); }, n = rows[0]!.length;
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n; j++) { const a = rows[i]![j]!, b = rows[i]![(j + 1) % n]!, c = rows[i + 1]![(j + 1) % n]!, d = rows[i + 1]![j]!; tri(a, b, c); tri(a, c, d); }
  for (let j = 1; j < n - 1; j++) { const a = rows[0]!, b = rows[rows.length - 1]!; tri(a[0]!, a[j + 1]!, a[j]!); tri(b[0]!, b[j]!, b[j + 1]!); }
  // Mirrored parts come out inside-out: a negative volume says so.
  let vol = 0; for (let i = 0; i < o.length; i += 9) vol += o[i]! * (o[i + 4]! * o[i + 8]! - o[i + 5]! * o[i + 7]!) - o[i + 1]! * (o[i + 3]! * o[i + 8]! - o[i + 5]! * o[i + 6]!) + o[i + 2]! * (o[i + 3]! * o[i + 7]! - o[i + 4]! * o[i + 6]!);
  if (vol < 0) for (let i = 0; i < o.length; i += 9) for (let k = 3; k < 6; k++) { const t = o[i + k]!; o[i + k] = o[i + k + 3]!; o[i + k + 3] = t; }
  return soup(o, crease);
}
/** Wheel flare: a rounded, down-turned lip swept along an arch given in (z, y). */
function flare(path: P2[], side: number, inner: number): G {
  const c = new THREE.CatmullRomCurve3(path.map(([z, y]) => v3(0, y, z)), false, 'catmullrom', 0.25), rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= 30; i++) { const p = c.getPoint(i / 30), t = c.getTangent(i / 30), nz = -t.y, ny = t.z, at = (x: number, d: number) => v3(side * x, p.y - ny * d, p.z - nz * d); rows.push([at(inner, 0), at(0.79, 0), at(0.825, 0.01), at(0.845, 0.04), at(0.845, 0.095), at(0.82, 0.095), at(inner, 0.05)]); }
  return loft(rows, 0.9);
}
function hood(): G {
  const sec = (z: number, w: number, t: number, b = 0.74): THREE.Vector3[] => [v3(-w, b, z), v3(-w, t - 0.07, z), v3(-w + 0.02, t - 0.025, z), v3(-w + 0.065, t, z), v3(0, t + 0.018, z), v3(w - 0.065, t, z), v3(w - 0.02, t - 0.025, z), v3(w, t - 0.07, z), v3(w, b, z)];
  return loft([sec(-1.8, 0.5, 0.95), sec(-1.785, 0.505, 0.985), sec(-1.74, 0.51, 1.01), sec(-1.3, 0.56, 1.05), sec(-1.1, 0.595, 1.07), sec(-0.99, 0.665, 1.08), sec(-0.92, TW, 1.088), sec(-0.43, TW, 1.115)], 0.75);
}
const doorOutline = (): THREE.Shape => { const s = new THREE.Shape(); s.moveTo(-0.4, 1.12); s.lineTo(-0.27, 1.12); s.quadraticCurveTo(-0.23, 1.12, -0.2, 1.08); s.quadraticCurveTo(-0.17, 1.045, -0.12, 1.045); s.lineTo(0.48, 1.07); s.lineTo(0.48, 0.66); s.quadraticCurveTo(0.47, 0.56, 0.36, 0.55); s.lineTo(-0.3, 0.55); s.quadraticCurveTo(-0.4, 0.56, -0.4, 0.66); s.closePath(); return s; };
function tubSide(side: number): G {
  const s = new THREE.Shape(); s.moveTo(-0.91, 0.46); s.lineTo(-0.91, 1.02); s.lineTo(-0.41, 1.06); s.lineTo(-0.41, 0.655); s.quadraticCurveTo(-0.405, 0.55, -0.3, 0.54); s.lineTo(0.36, 0.54); s.quadraticCurveTo(0.48, 0.55, 0.49, 0.655); s.lineTo(0.49, 1.07); s.lineTo(1.72, 1.115); s.lineTo(1.74, 0.56); s.lineTo(1.6, 0.52); s.lineTo(1.52, 0.72); s.lineTo(1.4, 0.86); s.lineTo(0.82, 0.86); s.lineTo(0.68, 0.72); s.lineTo(0.6, 0.46); s.closePath(); return sidePlate(s, side);
}
const RAKE = { y: 1.1, z: -0.46, dy: 0.95, dz: 0.31 };
/** Windscreen plane: x across, `h` up the glass, `d` forward out of it. */
const ws = (x: number, h: number, d = 0): THREE.Vector3 => v3(x, RAKE.y + h * RAKE.dy + d * RAKE.dz, RAKE.z + h * RAKE.dz - d * RAKE.dy);
function roundRect(b: number, t: number, wb: number, wt: number, r: number, T: typeof THREE.Shape | typeof THREE.Path): THREE.Path { const s = new T(); s.moveTo(-wb + r, b); s.lineTo(wb - r, b); s.quadraticCurveTo(wb, b, wb, b + r); s.lineTo(wt, t - r); s.quadraticCurveTo(wt, t, wt - r, t); s.lineTo(-wt + r, t); s.quadraticCurveTo(-wt, t, -wt, t - r); s.lineTo(-wb, b + r); s.quadraticCurveTo(-wb, b, -wb + r, b); return s; }
function windscreen(): { frame: G; glass: G } {
  const s = roundRect(0, 0.61, 0.725, 0.665, 0.05, THREE.Shape) as THREE.Shape; s.holes.push(roundRect(0.13, 0.55, 0.65, 0.605, 0.06, THREE.Path));
  const frame = plate(s, 0.06, (a, b, c) => ws(a, b, c - 0.02), true), gl = new THREE.PlaneGeometry(1, 1, 4, 2), p = gl.attributes.position!, uv = gl.attributes.uv!;
  // Glass UVs sit where JeepView.crack() paints hits from the front: u follows azimuth, positive to the left.
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), h = p.getY(i) + 0.5, q = ws(a * 2 * (0.655 - h * 0.045), 0.125 + h * 0.43, 0.01); p.setXYZ(i, q.x, q.y, q.z); uv.setXY(i, 0.5 - a * 0.4, 0.42 + h * 0.3); }
  gl.computeVertexNormals(); return { frame, glass: gl };
}
const lathe = (pts: P2[], seg = 32): G => new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
/** Wheel about the X axis. Outer face is on +X; turn it round for the left side. */
export function wheel(): { tyre: G; rim: G; dark: G } {
  const R = JEEP.wheelR, w = 0.125, t = [flat(BLACK, lathe([[0.235, -w + 0.01], [0.27, -w - 0.004], [0.33, -w - 0.002], [R - 0.022, -w + 0.012], [R - 0.012, -w + 0.035], [R - 0.012, w - 0.035], [R - 0.022, w - 0.012], [0.33, w + 0.002], [0.27, w + 0.004], [0.235, w - 0.01]], 40))];
  for (let i = 0; i < 44; i++) for (const s of [-1, 0, 1]) t.push(flat(0x202324, new THREE.BoxGeometry(0.062, 0.02, 0.034).rotateY(s * 0.5 + 0.25).translate(s * 0.076, R - 0.01, 0).rotateX((i + (s ? 0 : 0.5)) / 44 * Math.PI * 2)));
  const rim = [lathe([[0.236, -w + 0.012], [0.225, 0], [0.225, 0.03], [0.232, w - 0.012]]), lathe([[0.245, w - 0.014], [0.244, w + 0.002], [0.23, w + 0.002], [0.215, w - 0.03], [0.205, 0.05], [0.15, 0.074], [0.09, 0.078], [0.065, 0.074], [0.05, 0.095], [0.001, 0.099]])];
  const dark: G[] = [flat(0x1c0807, lathe([[0.225, -0.02], [0.001, -0.02]])), flat(0x0d0e0e, lathe([[0.225, -0.021], [0.001, -0.021]].reverse() as P2[]))];
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; dark.push(flat(0x2a0606, new THREE.CylinderGeometry(0.026, 0.026, 0.012, 12).scale(1.5, 1, 1).rotateZ(-Math.PI / 2).rotateX(0).translate(0.066, 0.172, 0).rotateX(a))); rim.push(new THREE.CylinderGeometry(0.015, 0.017, 0.03, 6).rotateZ(-Math.PI / 2).translate(0.083, 0.093, 0).rotateX(a + 0.628)); }
  return { tyre: merge(t), rim: merge(rim.map((g) => { g.deleteAttribute('uv'); return g; })), dark: merge(dark) };
}
export interface JeepParts { body: G; doors: [G, G]; hood: G; tail: G; frame: G; top: G; trim: G; glass: G; heads: G; fogs: G; tails: G; spare: { tyre: G; at: THREE.Vector3 } }
export function jeepParts(): JeepParts {
  const W = windscreen(), body: G[] = [], trim: G[] = [], F = JEEP.frontZ, Rz = JEEP.rearZ;
  for (const s of [-1, 1]) {
    body.push(project(tubSide(s), 'side'), project(flare([[-1.83, 0.66], [-1.81, 0.8], [-1.72, 0.89], [-1.5, 0.915], [-1.1, 0.915], [-0.97, 0.86], [-0.89, 0.68], [-0.83, 0.52], [-0.74, 0.46]], s, 0.44), 'side'), project(flare([[0.5, 0.47], [0.59, 0.68], [0.68, 0.86], [0.8, 0.925], [1.1, 0.935], [1.4, 0.92], [1.54, 0.82], [1.64, 0.64], [1.7, 0.52]], s, 0.66), 'side'));
    body.push(project(sidePlate(outline([[-0.4, 0.485], [0.46, 0.485], [0.4, 0.525], [-0.34, 0.525]]), s, TW + 0.018, 0.04)));
    // Sill rails, dark wheel wells and front seats.
    trim.push(flat(BLACK, box(0.06, 0.06, 1.3, s * 0.66, 0.45, -0.12)), flat(0x101212, box(0.04, 0.34, 0.98, s * 0.44, 0.66, F + 0.03)), flat(0x101212, box(0.04, 0.4, 0.95, s * 0.62, 0.72, Rz)), flat(0x101212, box(0.22, 0.03, 0.82, s * 0.6, 0.845, Rz)));
    const x = s * 0.34; trim.push(flat(TRIM, new THREE.BoxGeometry(0.46, 0.14, 0.46).translate(x, 0.72, 0.18)));
    trim.push(flat(0x1b1e20, plate(outline([[-0.23, 0], [0.23, 0], [0.235, 0.34], [0.14, 0.58], [-0.14, 0.58], [-0.235, 0.34]]), 0.1, (a, b, c) => v3(x + a, 0.76 + b, 0.38 + c + b * 0.2), false, 0.025)));
  }
  // Nose, tub walls and floor.
  body.push(project(box(1.0, 0.42, 0.05, 0, 0.75, -1.775).toNonIndexed())); body.forEach((g) => g.deleteAttribute('color'));
  for (let i = 0; i < 8; i++) { const x = (i - 3.5) * 0.062; trim.push(flat(0x0c0d0d, box(0.03, 0.31, 0.012, x, 0.77, -1.802))); if (i < 7) trim.push(flat(0x9c968a, box(0.02, 0.3, 0.022, x + 0.031, 0.77, -1.808))); }
  for (const s of [-1, 1]) trim.push(flat(0x6f6d68, box(0.165, 0.135, 0.014, s * 0.365, 0.865, -1.803)), flat(0xc9c4b8, box(0.1, 0.075, 0.012, s * 0.345, 0.72, -1.803)));
  trim.push(flat(0x141617, box(1.36, 0.04, 2.6, 0, 0.5, 0.42)), flat(0x141617, box(0.98, 0.3, 1.2, 0, 0.6, -1.15)), flat(0x141617, box(1.36, 0.5, 0.04, 0, 0.77, -0.5)), flat(0x1e2122, box(1.0, 0.26, 0.4, 0, 0.72, 0.86)), flat(0x1e2122, box(1.0, 0.36, 0.1, 0, 1.0, 1.06)));
  trim.push(flat(0x3c4142, box(0.4, 0.2, 0.6, 0, 0.84, -1.15)), flat(0x22282a, new THREE.CylinderGeometry(0.15, 0.15, 0.07, 14).translate(0, 0.965, -1.15)));
  // Dash, steering column, underbody.
  trim.push(flat(0x1a1d1e, box(1.36, 0.17, 0.2, 0, 1.03, -0.35)), flat(0x1a1d1e, box(0.42, 0.1, 0.12, -0.34, 1.12, -0.31)), flat(BLACK, bar(v3(-0.34, 1.0, -0.26), v3(-0.34, 1.055, -0.03), 0.04)));
  trim.push(flat(BLACK, box(0.7, 0.14, 3.3, 0, 0.41, 0)), flat(BLACK, new THREE.CylinderGeometry(0.045, 0.045, 1.25, 8).rotateZ(Math.PI / 2).translate(0, 0.38, F)), flat(BLACK, new THREE.CylinderGeometry(0.045, 0.045, 1.25, 8).rotateZ(Math.PI / 2).translate(0, 0.38, Rz)), flat(0x54595a, new THREE.CylinderGeometry(0.03, 0.03, 0.5, 8).rotateX(Math.PI / 2).translate(0.45, 0.36, 1.68)));
  // Front bumper with winch, tow shackle, lamp housings; rear bumper.
  trim.push(flat(BLACK, box(1.62, 0.13, 0.13, 0, 0.51, -1.97)), flat(BLACK, box(0.5, 0.12, 0.2, 0, 0.47, -1.86)), flat(BLACK, box(1.5, 0.12, 0.12, 0, 0.49, 1.82)));
  for (let i = 0; i < 15; i++) trim.push(flat(i % 2 ? 0x25292a : BLACK, new THREE.CylinderGeometry(i % 2 ? 0.08 : 0.092, i % 2 ? 0.08 : 0.092, 0.027, 14).rotateZ(Math.PI / 2).translate((i - 7) * 0.026, 0.655, -1.94)));
  for (const s of [-1, 1]) trim.push(flat(BLACK, box(0.13, 0.17, 0.19, s * 0.26, 0.64, -1.94)), flat(BLACK, new THREE.CylinderGeometry(0.092, 0.07, 0.08, 20).rotateX(-Math.PI / 2).translate(s * 0.61, 0.665, -2.005)), flat(BLACK, box(0.03, 0.08, 0.03, s * 0.61, 0.58, -1.99)));
  trim.push(flat(BLACK, box(0.3, 0.05, 0.05, 0.02, 0.6, -2.04)), flat(BLACK, new THREE.TorusGeometry(0.04, 0.016, 6, 14).translate(-0.02, 0.5, -2.055)), flat(BLACK, box(0.33, 0.175, 0.012, 0.5, 0.52, -2.036)));
  // Tan roll bar.
  for (const s of [-1, 1]) { const c = new THREE.CatmullRomCurve3([v3(s * 0.66, 1.03, 0.575), v3(s * 0.645, 1.3, 0.575), v3(s * 0.625, 1.6, 0.585), v3(s * 0.615, 1.7, 0.66), v3(s * 0.61, 1.72, 0.8), v3(s * 0.61, 1.71, 1.0), v3(s * 0.615, 1.63, 1.13), v3(s * 0.64, 1.35, 1.25), v3(s * 0.665, 1.05, 1.35)]), q = c.getPoints(28); trim.push(paint(tube(q, q.map(() => 0.06), 10), TAN, 0xb87436, 0.02)); }
  { const q = [v3(-0.62, 1.7, 0.66), v3(0, 1.72, 0.66), v3(0.62, 1.7, 0.66)]; trim.push(paint(tube(q, q.map(() => 0.06), 10), TAN, 0xb87436, 0.02)); }
  const top: G[] = [], lid = (a: THREE.Vector3, b: THREE.Vector3, w: number, h = w) => top.push(flat(BLACK, bar(a, b, w, h)));
  for (const s of [-1, 1]) { lid(v3(s * 0.7, 1.1, -0.4), v3(s * 0.645, 1.68, -0.21), 0.07, 0.08); lid(v3(s * 0.645, 1.69, -0.24), v3(s * 0.635, 1.715, 0.5), 0.09, 0.07); lid(v3(s * 0.635, 1.71, 0.5), v3(s * 0.69, 1.06, 0.485), 0.07, 0.11); }
  lid(v3(-0.63, 1.695, -0.23), v3(0.63, 1.695, -0.23), 0.09, 0.06); lid(v3(-0.63, 1.715, 0.5), v3(0.63, 1.715, 0.5), 0.07, 0.06);
  const frame = [project(W.frame, 'stripe')];
  for (const x of [0.42, -0.2]) for (const g of [tube([ws(x, 0.07, 0.05), ws(x + 0.09, 0.17, 0.06), ws(x + 0.2, 0.25, 0.055)], [0.011, 0.009, 0.006], 5), tube([ws(x - 0.02, 0.2, 0.052), ws(x + 0.13, 0.215, 0.055), ws(x + 0.3, 0.27, 0.052)], [0.008, 0.01, 0.006], 5)]) frame.push(project(toCreasedNormals(g, 1.2), 'stripe'));
  const lens = (g: G): G => { g.deleteAttribute('uv'); return g; }, tail = project(plate(outline([[-0.72, 0.55], [0.72, 0.55], [0.72, 1.11], [-0.72, 1.11]]), 0.05, (a, b, c) => v3(a, b, 1.69 + c), false));
  return {
    body: merge(body), doors: [project(sidePlate(doorOutline(), -1, TW + 0.006)), project(sidePlate(doorOutline(), 1, TW + 0.006))], hood: merge([project(hood()), project(box(0.5, 0.05, 0.26, 0, 0, 0).rotateX(0.09).translate(0, 1.05, -1.3).toNonIndexed())]), tail, frame: merge(frame), top: merge(top), trim: merge(trim), glass: W.glass,
    heads: lens(merge([-1, 1].map((s) => box(0.135, 0.105, 0.014, s * 0.365, 0.865, -1.809)))), fogs: lens(merge([-1, 1].map((s) => new THREE.SphereGeometry(0.12, 20, 6, 0, 6.2832, 0, 0.76).translate(0, -0.087, 0).scale(1, 0.8, 1).rotateX(-Math.PI / 2).translate(s * 0.61, 0.665, -2.045)))),
    tails: lens(merge([-1, 1].map((s) => box(0.11, 0.15, 0.03, s * 0.63, 0.86, 1.75)))), spare: { tyre: wheel().tyre, at: v3(0.08, 0.98, 1.87) },
  };
}
