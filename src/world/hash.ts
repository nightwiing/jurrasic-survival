/** Spatial hash of static colliders. Circles and oriented boxes on the ground plane with a vertical span. */
export interface Collider {
  id: number; x: number; z: number; r: number; y0: number; y1: number;
  /** Oriented box half extents; hx = 0 means circle of radius r. For boxes r is the bounding radius. */
  hx: number; hz: number; rot: number; cos: number; sin: number;
  kind: string;
  /** The rex can push this over. */ soft: boolean;
  /** Near-miss already scored. */ missed: boolean;
  dead: boolean; ref: unknown; stamp: number;
}
const CELL = 10;
const key = (cx: number, cz: number) => (cx + 4096) * 65536 + (cz + 32768);
export class SpatialHash {
  private cells = new Map<number, Collider[]>();
  private stamp = 0;
  private nextId = 1;
  count = 0;
  circle(x: number, z: number, r: number, y0: number, y1: number, kind: string, soft = false, ref: unknown = null): Collider {
    return this.insert({ id: this.nextId++, x, z, r, y0, y1, hx: 0, hz: 0, rot: 0, cos: 1, sin: 0, kind, soft, missed: false, dead: false, ref, stamp: 0 });
  }
  box(x: number, z: number, hx: number, hz: number, rot: number, y0: number, y1: number, kind: string, soft = false, ref: unknown = null): Collider {
    return this.insert({ id: this.nextId++, x, z, r: Math.hypot(hx, hz), y0, y1, hx, hz, rot, cos: Math.cos(rot), sin: Math.sin(rot), kind, soft, missed: false, dead: false, ref, stamp: 0 });
  }
  private each(c: Collider, f: (k: number) => void): void {
    const x0 = Math.floor((c.x - c.r) / CELL), x1 = Math.floor((c.x + c.r) / CELL);
    const z0 = Math.floor((c.z - c.r) / CELL), z1 = Math.floor((c.z + c.r) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) f(key(i, j));
  }
  private insert(c: Collider): Collider {
    this.each(c, (k) => { const l = this.cells.get(k); if (l) l.push(c); else this.cells.set(k, [c]); });
    this.count++;
    return c;
  }
  remove(c: Collider): void {
    if (c.dead) return;
    c.dead = true; this.count--;
    this.each(c, (k) => { const l = this.cells.get(k); if (!l) return; const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); if (!l.length) this.cells.delete(k); });
  }
  /** Fills `out` with colliders whose bounds may overlap the circle. Returns the count; allocation free. */
  query(x: number, z: number, r: number, out: Collider[]): number {
    const st = ++this.stamp; let n = 0;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const l = this.cells.get(key(i, j)); if (!l) continue;
      for (let q = 0; q < l.length; q++) {
        const c = l[q]!; if (c.stamp === st || c.dead) continue; c.stamp = st;
        const dx = c.x - x, dz = c.z - z, rr = r + c.r;
        if (dx * dx + dz * dz <= rr * rr) out[n++] = c;
      }
    }
    return n;
  }
}
/** Signed gap between a circle and a collider; writes the outward normal (from collider to circle). */
export const contact = { gap: 0, nx: 0, nz: 0 };
export function measure(c: Collider, x: number, z: number, r: number): number {
  let dx = x - c.x, dz = z - c.z;
  if (c.hx === 0) {
    const d = Math.hypot(dx, dz) || 1e-4;
    contact.nx = dx / d; contact.nz = dz / d; contact.gap = d - r - c.r;
    return contact.gap;
  }
  // Rotation about Y by `rot`: local x axis = (cos, -sin), local z axis = (sin, cos).
  const lx = dx * c.cos - dz * c.sin, lz = dx * c.sin + dz * c.cos;
  const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qz = Math.max(-c.hz, Math.min(c.hz, lz));
  let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez), nx: number, nz: number, gap: number;
  if (d > 1e-5) { nx = ex / d; nz = ez / d; gap = d - r; }
  else {
    const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz);
    if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; gap = -px - r; } else { nx = 0; nz = Math.sign(lz) || 1; gap = -pz - r; }
  }
  contact.nx = nx * c.cos + nz * c.sin; contact.nz = -nx * c.sin + nz * c.cos; contact.gap = gap;
  return gap;
}
