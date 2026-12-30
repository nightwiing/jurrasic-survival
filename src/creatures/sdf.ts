import * as THREE from 'three';
/** Builds one continuous skinned mesh from overlapping round cones: smooth-union SDF, surface nets, automatic weights. */
export interface Prim { bone: string; a: [number, number, number]; b: [number, number, number]; ra: number; rb: number; k: number; sx: number; sub: boolean }
export const P = (bone: string, a: [number, number, number], b: [number, number, number], ra: number, rb: number, k = 0.25, sx = 1): Prim => ({ bone, a, b, ra, rb, k, sx, sub: false });
export const cut = (a: [number, number, number], r: number, k = 0.06): Prim => ({ bone: '', a, b: a, ra: r, rb: r, k, sx: 1, sub: true });
interface Pre extends Prim { bx: number; by: number; bz: number; l2: number; rr: number; a2: number; il2: number; mx: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
function pre(p: Prim): Pre {
  const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2], l2 = bx * bx + by * by + bz * bz || 1e-6, rr = p.ra - p.rb, m = Math.max(p.ra, p.rb);
  return { ...p, bx, by, bz, l2, rr, a2: Math.max(1e-6, l2 - rr * rr), il2: 1 / l2, mx: (p.a[0] + p.b[0]) / 2, x0: Math.min(p.a[0], p.b[0]) - m, y0: Math.min(p.a[1], p.b[1]) - m, z0: Math.min(p.a[2], p.b[2]) - m, x1: Math.max(p.a[0], p.b[0]) + m, y1: Math.max(p.a[1], p.b[1]) + m, z1: Math.max(p.a[2], p.b[2]) + m };
}
/** Exact distance to a round cone (after Inigo Quilez's derivation). */
function dist(p: Pre, x: number, y: number, z: number): number {
  if (p.sx !== 1) x = p.mx + (x - p.mx) / p.sx;
  const ax = x - p.a[0], ay = y - p.a[1], az = z - p.a[2], ya = ax * p.bx + ay * p.by + az * p.bz, zz = ya - p.l2;
  const qx = ax * p.l2 - p.bx * ya, qy = ay * p.l2 - p.by * ya, qz = az * p.l2 - p.bz * ya, x2 = qx * qx + qy * qy + qz * qz, y2 = ya * ya * p.l2, z2 = zz * zz * p.l2, k = Math.sign(p.rr) * p.rr * p.rr * x2;
  let d: number;
  if (Math.sign(zz) * p.a2 * z2 > k) d = Math.sqrt(x2 + z2) * p.il2 - p.rb; else if (Math.sign(ya) * p.a2 * y2 < k) d = Math.sqrt(x2 + y2) * p.il2 - p.ra; else d = (Math.sqrt(x2 * p.a2 * p.il2) + ya * p.rr) * p.il2 - p.ra;
  return p.sx < 1 ? d * p.sx : d;
}
export interface Hull { pos: Float32Array; nrm: Float32Array; idx: number[]; weights: { i: number[]; w: number[] }[]; count: number }
export function buildHull(prims: Prim[], bones: string[], cell: number, soft: number): Hull {
  const ps = prims.map(pre), add = ps.filter((p) => !p.sub), sub = ps.filter((p) => p.sub), bi = add.map((p) => bones.indexOf(p.bone));
  if (bi.includes(-1)) throw new Error('unknown bone ' + add[bi.indexOf(-1)]!.bone);
  let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9; for (const p of add) { x0 = Math.min(x0, p.x0); y0 = Math.min(y0, p.y0); z0 = Math.min(z0, p.z0); x1 = Math.max(x1, p.x1); y1 = Math.max(y1, p.y1); z1 = Math.max(z1, p.z1); }
  const m = cell * 2.5; x0 -= m; y0 -= m; z0 -= m; const B = 4, NX = Math.ceil((x1 + m - x0) / cell / B) * B + 1, NY = Math.ceil((y1 + m - y0) / cell / B) * B + 1, NZ = Math.ceil((z1 + m - z0) / cell / B) * B + 1;
  const act: Pre[] = [];
  const evalAt = (x: number, y: number, z: number, list: Pre[]): number => { let d = 1e3; for (let i = 0; i < list.length; i++) { const p = list[i]!, e = dist(p, x, y, z), k = p.k; const h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; } for (const p of sub) { const e = -dist(p, x, y, z), k = p.k, h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.max(d, e) + h * h * k * 0.25; } return d; };
  const F = new Float32Array(NX * NY * NZ).fill(9), at = (i: number, j: number, k: number) => i + NX * (j + NY * k), R = cell * B * 0.87;
  for (let bz = 0; bz < NZ - 1; bz += B) for (let by = 0; by < NY - 1; by += B) for (let bx = 0; bx < NX - 1; bx += B) {
    const cx = x0 + (bx + B / 2) * cell, cy = y0 + (by + B / 2) * cell, cz = z0 + (bz + B / 2) * cell; act.length = 0; let lo = 1e9; for (const p of add) { const d = dist(p, cx, cy, cz); if (d < lo) lo = d; } if (lo > R + 0.35) continue;
    for (const p of add) if (dist(p, cx, cy, cz) < R + p.k + 0.1) act.push(p);
    for (let k = bz; k <= bz + B; k++) for (let j = by; j <= by + B; j++) for (let i = bx; i <= bx + B; i++) { const q = at(i, j, k); if (F[q] === 9) F[q] = evalAt(x0 + i * cell, y0 + j * cell, z0 + k * cell, act); }
  }
  // Surface nets.
  const vid = new Int32Array(NX * NY * NZ).fill(-1), pos: number[] = [], idx: number[] = [];
  for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
    let mask = 0, sx = 0, sy = 0, sz = 0, n = 0; const c: number[] = _c8; for (let q = 0; q < 8; q++) { const v = c[q] = F[at(i + (q & 1), j + ((q >> 1) & 1), k + (q >> 2))]!; if (v < 0) mask |= 1 << q; } if (mask === 0 || mask === 255) continue;
    for (let e = 0; e < 12; e++) { const a = _ea[e]!, b = _eb[e]!, fa = c[a]!, fb = c[b]!; if (fa < 0 === fb < 0) continue; const t = fa / (fa - fb); sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    vid[at(i, j, k)] = pos.length / 3; pos.push(x0 + (i + sx / n) * cell, y0 + (j + sy / n) * cell, z0 + (k + sz / n) * cell);
  }
  const quad = (a: number, b: number, c: number, d: number, f: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (f) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
  for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
    const f = F[at(i, j, k)]! < 0;
    if (f !== F[at(i + 1, j, k)]! < 0) quad(vid[at(i, j - 1, k - 1)]!, vid[at(i, j, k - 1)]!, vid[at(i, j, k)]!, vid[at(i, j - 1, k)]!, f);
    if (f !== F[at(i, j + 1, k)]! < 0) quad(vid[at(i - 1, j, k - 1)]!, vid[at(i - 1, j, k)]!, vid[at(i, j, k)]!, vid[at(i, j, k - 1)]!, f);
    if (f !== F[at(i, j, k + 1)]! < 0) quad(vid[at(i - 1, j - 1, k)]!, vid[at(i, j - 1, k)]!, vid[at(i, j, k)]!, vid[at(i - 1, j, k)]!, f);
  }
  const N = pos.length / 3, nrm = new Float32Array(N * 3), weights: Hull['weights'] = [], e = cell * 0.35;
  for (let v = 0; v < N; v++) {
    const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!; act.length = 0; const ds: number[] = []; let lo = 1e9; for (const p of add) { const d = dist(p, x, y, z); ds.push(d); if (d < lo) lo = d; if (d < p.k + 0.1) act.push(p); } if (!act.length) act.push(...add);
    let nx = evalAt(x + e, y, z, act) - evalAt(x - e, y, z, act), ny = evalAt(x, y + e, z, act) - evalAt(x, y - e, z, act), nz = evalAt(x, y, z + e, act) - evalAt(x, y, z - e, act); const l = Math.hypot(nx, ny, nz) || 1; nrm[v * 3] = nx / l; nrm[v * 3 + 1] = ny / l; nrm[v * 3 + 2] = nz / l;
    const bw = new Map<number, number>(); for (let i = 0; i < add.length; i++) { const w = Math.exp(-(ds[i]! - lo) / soft * 4); if (w > 0.02) bw.set(bi[i]!, Math.max(bw.get(bi[i]!) ?? 0, w)); }
    const top = [...bw].sort((a, b) => b[1] - a[1]).slice(0, 4), s = top.reduce((a, t) => a + t[1], 0); weights.push({ i: top.map((t) => t[0]), w: top.map((t) => t[1] / s) });
  }
  return { pos: new Float32Array(pos), nrm, idx, weights, count: N };
}
const _c8 = new Array<number>(8).fill(0), _ea = [0, 2, 4, 6, 0, 1, 4, 5, 0, 1, 2, 3], _eb = [1, 3, 5, 7, 2, 3, 6, 7, 4, 5, 6, 7];
/** Extra hard parts (teeth, claws, horns, eyes) rigidly bound to a bone. `glow` marks reflective eyes; other parts get -1, so the shader keeps scales off them. */
export interface Part { bone: string; geo: THREE.BufferGeometry; color: number; glow?: number }
export function assemble(h: Hull, parts: Part[], bones: string[], color: (x: number, y: number, z: number, n: [number, number, number], out: THREE.Color) => void): THREE.BufferGeometry {
  let N = h.count, I = h.idx.length; const pg = parts.map((p) => { const g = p.geo; if (!g.attributes.normal) g.computeVertexNormals(); const c = g.attributes.position!.count; N += c; I += g.index ? g.index.count : c; return g; });
  const pos = new Float32Array(N * 3), nrm = new Float32Array(N * 3), col = new Float32Array(N * 3), glow = new Float32Array(N), si = new Uint16Array(N * 4), sw = new Float32Array(N * 4), idx = new Uint32Array(I), c = new THREE.Color();
  pos.set(h.pos); nrm.set(h.nrm); idx.set(h.idx);
  for (let v = 0; v < h.count; v++) { color(h.pos[v * 3]!, h.pos[v * 3 + 1]!, h.pos[v * 3 + 2]!, [h.nrm[v * 3]!, h.nrm[v * 3 + 1]!, h.nrm[v * 3 + 2]!], c); col.set([c.r, c.g, c.b], v * 3); const w = h.weights[v]!; for (let k = 0; k < w.i.length; k++) { si[v * 4 + k] = w.i[k]!; sw[v * 4 + k] = w.w[k]!; } }
  let v = h.count, q = h.idx.length;
  parts.forEach((p, n) => { const g = pg[n]!, a = g.attributes.position!, b = g.attributes.normal!, o = v, bn = bones.indexOf(p.bone); if (bn < 0) throw new Error('unknown bone ' + p.bone); c.set(p.color); for (let i = 0; i < a.count; i++, v++) { pos.set([a.getX(i), a.getY(i), a.getZ(i)], v * 3); nrm.set([b.getX(i), b.getY(i), b.getZ(i)], v * 3); col.set([c.r, c.g, c.b], v * 3); glow[v] = p.glow || -1; si[v * 4] = bn; sw[v * 4] = 1; } if (g.index) for (let i = 0; i < g.index.count; i++) idx[q++] = o + g.index.getX(i); else for (let i = 0; i < a.count; i++) idx[q++] = o + i; g.dispose(); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('glow', new THREE.BufferAttribute(glow, 1)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
