import * as THREE from 'three';

/**
 * The Jeep's paintwork: one canvas atlas projected on the body.
 * Rows: left side, right side (both z along, y up), then a top view. The last strip holds plain body and stripe colour.
 */
const PX = 512, SIZE = 2048, Y0 = 0.35, Y1 = 1.25, SIDE = (Y1 - Y0) * PX, TOP = SIDE * 2, XM = 0.95, PLAIN = 1960;
const NARROW = '"Arial Narrow","Helvetica Neue Condensed","Roboto Condensed",Impact,sans-serif';
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
type P2 = [number, number];

/** Gives a non-indexed geometry (metres, nose at -Z) its place in the atlas. `side` forces the side view, for wheel flares. */
export function project(g: THREE.BufferGeometry, mode: 'auto' | 'side' | 'stripe' = 'auto'): THREE.BufferGeometry {
  const p = g.attributes.position!, uv = new Float32Array(p.count * 2), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); n.crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
    const left = a.x + b.x + c.x < 0;
    [a, b, c].forEach((v, k) => {
      let x: number, y: number;
      if (mode === 'stripe') { x = 1500; y = PLAIN + 40; }
      else if (mode === 'side' || Math.abs(n.x) > 0.6) { x = (left ? v.z + 2 : 2 - v.z) * PX; y = (left ? 0 : SIDE) + THREE.MathUtils.clamp(Y1 - v.y, 0.01, Y1 - Y0 - 0.01) * PX; }
      else if (n.y > 0.5) { x = (v.z + 2) * PX; y = TOP + (XM - v.x) * PX; }
      else { x = 500; y = PLAIN + 40; }
      uv[(i + k) * 2] = x / SIZE; uv[(i + k) * 2 + 1] = 1 - y / SIZE;
    });
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}

function poly(g: CanvasRenderingContext2D, pts: P2[], fill: string): void { g.fillStyle = fill; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); }
/** Text squeezed or stretched to an exact box, so it looks the same whichever font the system has. */
function fitText(g: CanvasRenderingContext2D, t: string, x: number, y: number, w: number, h: number, fill: string, stroke?: string, lw = 0, font = NARROW, weight = 900): void {
  g.save(); g.font = `${weight} 200px ${font}`; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; const m = g.measureText(t), mw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, mh = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  g.translate(x - w / 2, y - h / 2); g.scale(w / mw, h / mh); g.translate(m.actualBoundingBoxLeft, m.actualBoundingBoxAscent); g.lineJoin = 'round';
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw * mh / h; g.strokeText(t, 0, 0); } if (fill) { g.fillStyle = fill; g.fillText(t, 0, 0); } g.restore();
}
/** Round park badge: disc, skeleton silhouette and name plate. `r` is the disc radius in pixels. */
export function badge(g: CanvasRenderingContext2D, x: number, y: number, r: number, disc = '#d3141b'): void {
  g.save(); g.translate(x, y); g.scale(r, r);
  const circle = (q: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(0, 0, q, 0, 7); g.fill(); };
  const plate = (e: number, c: string) => { g.fillStyle = c; g.fillRect(-1.3 - e, 0.2 - e, 2.6 + e * 2, 0.56 + e * 2); };
  circle(1.13, '#f0b51e'); plate(0.12, '#f0b51e'); circle(1.06, '#120d0c'); circle(0.95, disc);
  g.save(); g.beginPath(); g.arc(0, 0, 0.95, 0, 7); g.clip();
  // Skeleton: skull and open jaw facing right, arched neck, ribs and forearm.
  const K = '#120d0c';
  poly(g, [[-0.95, 0.3], [-0.86, 0.02], [-0.66, -0.16], [-0.44, -0.26], [-0.3, -0.42], [-0.2, -0.6], [-0.06, -0.74], [0.1, -0.8], [0.2, -0.76], [0.34, -0.78], [0.44, -0.7], [0.62, -0.6], [0.76, -0.46], [0.78, -0.34], [0.7, -0.3], [0.66, -0.36], [0.6, -0.29], [0.55, -0.37], [0.48, -0.31], [0.43, -0.39], [0.35, -0.35], [0.28, -0.41], [0.2, -0.34], [0.26, -0.24], [0.36, -0.2], [0.42, -0.26], [0.48, -0.17], [0.56, -0.2], [0.62, -0.12], [0.56, -0.04], [0.4, -0.06], [0.22, -0.12], [0.1, -0.2], [0.04, -0.1], [0.1, 0.02], [0.24, 0.06], [0.34, 0.02], [0.4, 0.06], [0.33, 0.1], [0.38, 0.17], [0.28, 0.15], [0.12, 0.14], [0.06, 0.3]], K);
  poly(g, [[0.3, -0.62], [0.42, -0.6], [0.4, -0.5], [0.3, -0.52]], disc); poly(g, [[0.1, -0.62], [0.2, -0.64], [0.2, -0.5], [0.12, -0.48]], disc);
  g.strokeStyle = disc; g.lineWidth = 0.035; g.lineCap = 'round';
  for (let i = 0; i < 6; i++) { const u = i / 5; g.beginPath(); g.moveTo(-0.7 + u * 0.56, -0.04 - u * 0.2); g.quadraticCurveTo(-0.62 + u * 0.56, 0.06 - u * 0.1, -0.68 + u * 0.58, 0.18); g.stroke(); }
  for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(-0.26 + i * 0.07, -0.36 - i * 0.09); g.lineTo(-0.15 + i * 0.07, -0.3 - i * 0.08); g.stroke(); }
  // Undergrowth along the plate.
  for (let i = 0; i < 26; i++) { const a = -0.9 + i * 0.072, h = 0.1 + 0.09 * Math.abs(Math.sin(i * 2.3)); poly(g, [[a - 0.04, 0.24], [a + 0.03 * Math.sin(i), 0.22 - h], [a + 0.05, 0.24]], K); }
  g.restore();
  plate(0.05, K); plate(0, '#c3121a'); g.restore();
  const word = (t: string, cx: number, cy: number, w: number, h: number) => { fitText(g, t, x + cx * r, y + cy * r, w * r, h * r, '', '#120d0c', 0.13 * r); fitText(g, t, x + cx * r, y + cy * r, w * r, h * r, '#ffffff', '#ffffff', 0.012 * r); };
  word('J', -1.12, 0.48, 0.2, 0.46); word('URASSIC', -0.4, 0.45, 1.12, 0.32); word('P', 0.42, 0.48, 0.24, 0.46); word('ARK', 0.9, 0.45, 0.6, 0.32);
}
export class Livery {
  readonly tex: THREE.CanvasTexture; readonly plate: THREE.CanvasTexture; private cv = document.createElement('canvas'); private last = '';
  constructor() {
    this.cv.width = this.cv.height = SIZE; this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const p = document.createElement('canvas'); p.width = 512; p.height = 256; const g = p.getContext('2d')!; g.fillStyle = '#f4f3ee'; g.fillRect(0, 0, 512, 256); g.fillStyle = '#f2c62c'; g.fillRect(330, 0, 182, 256); g.strokeStyle = '#1a1a1a'; g.lineWidth = 8; g.strokeRect(4, 4, 504, 248);
    badge(g, 168, 122, 84, '#f0b51e'); fitText(g, '18', 421, 108, 100, 110, '#17130f'); fitText(g, 'WEB', 421, 208, 84, 30, '#17130f'); this.plate = new THREE.CanvasTexture(p); this.plate.colorSpace = THREE.SRGBColorSpace; this.plate.anisotropy = 8;
  }
  draw(body: number, stripe: number): void {
    const key = `${body},${stripe}`; if (key === this.last) return; this.last = key; const g = this.cv.getContext('2d')!, A = hex(body), B = hex(stripe); g.fillStyle = A; g.fillRect(0, 0, SIZE, SIZE); g.fillStyle = B; g.fillRect(1024, PLAIN, 1024, SIZE - PLAIN);
    for (const left of [true, false]) {
      const m = (z: number, y: number): P2 => [(left ? z + 2 : 2 - z) * PX, (left ? 0 : SIDE) + (Y1 - y) * PX], shape = (l: P2[], c: string) => poly(g, l.map(([z, y]) => m(z, y)), c), row = left ? 0 : SIDE;
      g.save(); g.beginPath(); g.rect(0, row, SIZE, SIDE); g.clip();
      shape([[-1.04, 1.25], [-0.42, 1.25], [-0.42, 0.87], [-0.54, 0.86], [-0.585, 0.53], [-0.52, 0.35], [-0.98, 0.35], [-0.93, 0.56], [-0.96, 0.84], [-1.0, 0.95]], B);
      shape([[0.63, 1.25], [0.93, 1.25], [0.96, 0.96], [1.03, 0.8], [1.03, 0.35], [0.42, 0.35], [0.5, 0.66], [0.59, 0.9]], B);
      const [nx, ny] = m(-0.71, 0.69); fitText(g, '18', nx, ny, 0.19 * PX, 0.33 * PX, A, undefined, 0, NARROW, 700); const [jx, jy] = m(-0.475, 0.6); fitText(g, 'Jeep', jx, jy, 0.095 * PX, 0.05 * PX, '#c8742a', undefined, 0, 'Helvetica,Arial,sans-serif', 500);
      const [bx, by] = m(0.03, 0.82); badge(g, bx, by, 0.205 * PX); g.strokeStyle = '#00000040'; g.lineWidth = 3; const [hx, hy] = m(0.36, 0.95); g.strokeRect(hx - 28, hy - 12, 56, 24); g.restore();
    }
    const t = (x: number, z: number): P2 => [(z + 2) * PX, TOP + (XM - x) * PX];
    poly(g, [t(0.95, -1.04), t(0.6, -1.0), t(0.42, -0.74), t(-0.42, -0.74), t(-0.6, -1.0), t(-0.95, -1.04), t(-0.95, -0.4), t(0.95, -0.4)], B);
    poly(g, [t(0.34, -0.6), t(0.3, -0.52), t(-0.3, -0.52), t(-0.34, -0.6)], '#15100f');
    const [hx, hy] = t(0, -0.94); g.save(); g.translate(hx, hy); g.rotate(Math.PI / 2); g.fillStyle = B; g.fillRect(0.02 * PX, -0.085 * PX, 0.25 * PX, 0.17 * PX); fitText(g, 'J-P', -0.13 * PX, 0, 0.26 * PX, 0.13 * PX, B); fitText(g, '18', 0.145 * PX, 0, 0.18 * PX, 0.13 * PX, A); g.restore();
    this.tex.needsUpdate = true;
  }
}
