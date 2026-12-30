// node scripts/bake-forest.mjs <cacheDir> - rebuilds public/assets/forest from CC0 scans on polyhaven.com.
// Every layer becomes NAME.webp (colour) and NAME.d.webp (three grey panels: normal x, normal y, height or leaf opacity).
import { chromium } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
const cache = process.argv[2]; if (!cache) { console.error('usage: node scripts/bake-forest.mjs <cacheDir>'); process.exit(1); }
const OUT = 'public/assets/forest'; mkdirSync(OUT, { recursive: true });
const TILES = { litter: 'forest_leaves_03', moss: 'forrest_ground_01', trail: 'stony_dirt_path', mud: 'brown_mud_03', rock: 'lichen_rock', barkA: 'bark_brown_02', barkB: 'jolcham_oak_bark_01', steel: 'container_side', plate: 'blue_metal_plate', planks: 'worn_planks', concrete: 'concrete_floor_02' };
// Man-made surfaces are baked to a neutral mean so vertex colours keep the palette: [mean brightness, contrast, colour kept].
const NEUTRAL = { steel: [205, 1.5, 0], plate: [205, 1.3, 0], planks: [178, 1.0, 0.45], concrete: [195, 1.1, 0.35] };
const PLANTS = { fern: ['fern_02', 'Diffuse', 'nor_gl', 'Alpha'], broad: ['anthurium_botany_01', 'Diffuse', 'nor_gl', 'Alpha'], round: ['calathea_orbifolia_01', 'Diffuse', 'nor_gl', 'Alpha'], palmate: ['pachira_aquatica_01', 'leaves_diff', 'leaves_nor_gl', 'leaves_alpha'] };
const get = async (url) => { const r = await fetch(url, { headers: { 'User-Agent': 'asset-fetch/1.0' } }); if (!r.ok) throw new Error(`${r.status} ${url}`); return Buffer.from(await r.arrayBuffer()); };
async function map(id, key, fmt) {
  const f = join(cache, id, `${key}.${fmt}`); if (!existsSync(f)) { const info = JSON.parse(await get(`https://api.polyhaven.com/files/${id}`)); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, await get(info[key]['1k'][fmt].url)); }
  return `data:image/${fmt === 'jpg' ? 'jpeg' : 'png'};base64,${readFileSync(f).toString('base64')}`;
}
const src = {};
await Promise.all([...Object.entries(TILES).map(async ([n, id]) => { src[n] = await Promise.all([map(id, 'Diffuse', 'jpg'), map(id, 'nor_gl', 'jpg'), map(id, 'Displacement', 'jpg')]); }), ...Object.entries(PLANTS).map(async ([n, [id, d, r, a]]) => { src[n] = await Promise.all([map(id, d, 'jpg'), map(id, r, 'jpg'), map(id, a, 'png')]); })]);
const b = await chromium.launch(), p = await b.newPage(); p.on('console', (m) => console.log(m.text()));
const out = await p.evaluate(async ({ src, tiles, neutral }) => {
  const N = 1024;
  const px = async (url) => { const i = new Image(); i.src = url; await i.decode(); const c = new OffscreenCanvas(N, N), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0, N, N); return g.getImageData(0, 0, N, N).data; };
  const S = {}; for (const [k, v] of Object.entries(src)) { const [c, n, h] = await Promise.all(v.map(px)); S[k] = { c, n, h }; }
  const enc = async (c, q) => { const u = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: q })).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const save = async (L) => { // L: {c,n,h}, all RGBA N*N
    const a = new OffscreenCanvas(N, N), im = new ImageData(N, N), d = new OffscreenCanvas(N * 3, N), dm = new ImageData(N * 3, N);
    for (let i = 0; i < N * N; i++) { const x = i % N, y = (i / N) | 0; for (let k = 0; k < 3; k++) { im.data[i * 4 + k] = L.c[i * 4 + k]; const o = (y * N * 3 + x + k * N) * 4, v = k < 2 ? L.n[i * 4 + k] : L.h[i * 4]; dm.data[o] = dm.data[o + 1] = dm.data[o + 2] = v; dm.data[o + 3] = 255; } im.data[i * 4 + 3] = 255; }
    a.getContext('2d').putImageData(im, 0, 0); d.getContext('2d').putImageData(dm, 0, 0); return [await enc(a, 0.82), await enc(d, 0.8)]; };
  // ---- leaf stamping: each leaf is an axis (base -> tip) with a half width, so any leaf can be laid along any other axis with its normals turned to match.
  const M = 2048, blank = (bg) => { const c = new Float32Array(M * M * 3), n = new Float32Array(M * M * 2), a = new Float32Array(M * M); for (let i = 0; i < M * M; i++) { c[i * 3] = bg[0]; c[i * 3 + 1] = bg[1]; c[i * 3 + 2] = bg[2]; } return { c, n, a }; };
  const stamp = (D, s, from, to, shade = 1, tilt = [0, 0], tint = [1, 1, 1], clip = null) => {
    const [sx, sy, ex, ey, sw] = from.map((v) => v * N), [dx, dy, fx, fy, dw] = to.map((v) => v * M), sl = Math.hypot(ex - sx, ey - sy), dl = Math.hypot(fx - dx, fy - dy), ux = (fx - dx) / dl, uy = (fy - dy) / dl, vx = (ex - sx) / sl, vy = (ey - sy) / sl;
    const cs = ux * vx + uy * vy, sn = ux * -vy + uy * vx, R = dl + Math.abs(dw), x0 = Math.max(clip ? clip[0] * M : 0, Math.floor(Math.min(dx, fx) - R)), x1 = Math.min(clip ? clip[2] * M : M, Math.ceil(Math.max(dx, fx) + R)), y0 = Math.max(clip ? clip[1] * M : 0, Math.floor(Math.min(dy, fy) - R)), y1 = Math.min(clip ? clip[3] * M : M, Math.ceil(Math.max(dy, fy) + R));
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const t = ((x - dx) * ux + (y - dy) * uy) / dl, q = ((x - dx) * -uy + (y - dy) * ux) / dw; if (t < 0 || t > 1 || q < -1 || q > 1) continue;
      const u = Math.min(N - 1, Math.max(0, Math.round(sx + vx * t * sl - vy * q * sw))), w = Math.min(N - 1, Math.max(0, Math.round(sy + vy * t * sl + vx * q * sw))), i = (w * N + u) * 4; if (s.h[i] < 150) continue;
      const o = y * M + x, nx = s.n[i] / 127.5 - 1, ny = -(s.n[i + 1] / 127.5 - 1); D.a[o] = 255; const g = s.c[i + 1]; D.c[o * 3] = Math.min(255, Math.min(s.c[i], g * 0.92) * shade * tint[0]); D.c[o * 3 + 1] = Math.min(255, g * shade * tint[1]); D.c[o * 3 + 2] = Math.min(255, Math.max(s.c[i + 2], g * 0.42) * shade * tint[2]);
      D.n[o * 2] = nx * cs - ny * sn + tilt[0]; D.n[o * 2 + 1] = -(nx * sn + ny * cs) + tilt[1];
    } };
  const done = (D) => { const c = new Uint8ClampedArray(N * N * 4), n = new Uint8ClampedArray(N * N * 4), h = new Uint8ClampedArray(N * N * 4);
    // Bleed leaf colour outwards so mip levels do not pick up the backdrop.
    const f = new Uint8Array(M * M); let edge = []; for (let i = 0; i < M * M; i++) if (D.a[i]) { f[i] = 1; edge.push(i); } for (let r = 0; r < 24; r++) { const nx = []; for (const i of edge) for (const j of [i - 1, i + 1, i - M, i + M]) if (j >= 0 && j < M * M && !f[j]) { f[j] = 1; for (let k = 0; k < 3; k++) D.c[j * 3 + k] = D.c[i * 3 + k]; nx.push(j); } edge = nx; }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, q = [0, 1, M, M + 1].map((k) => y * 2 * M + x * 2 + k); for (let k = 0; k < 3; k++) c[o + k] = q.reduce((s, i) => s + D.c[i * 3 + k], 0) / 4; for (let k = 0; k < 2; k++) n[o + k] = 127.5 + 127.5 * Math.max(-1, Math.min(1, q.reduce((s, i) => s + D.n[i * 2 + k], 0) / 4)); h[o] = q.reduce((s, i) => s + D.a[i], 0) / 4; } return { c, n, h }; };
  let seed = 77; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rr = (a, b) => a + (b - a) * rnd();
  const res = {}; for (const t of tiles) {
    const k = neutral[t]; if (k) { const c = S[t].c, m = [0, 0, 0]; for (let i = 0; i < N * N * 4; i++) if (i % 4 < 3) m[i % 4] += c[i] / (N * N); const mg = (m[0] + m[1] + m[2]) / 3; for (let i = 0; i < N * N; i++) { const g = (c[i * 4] + c[i * 4 + 1] + c[i * 4 + 2]) / 3; for (let j = 0; j < 3; j++) c[i * 4 + j] = k[0] + (g - mg) * k[1] * (k[0] / mg) ** 0.5 + (c[i * 4 + j] - g) * k[2]; } }
    res[t] = await save(S[t]);
  }
  // fronds: four upright fern fronds, one per quarter-width column, base at the bottom.
  const F = blank([44, 62, 26]), FR = [[0.15, 0.92, 0.18, 0.10, 0.08], [0.394, 0.76, 0.374, 0.02, 0.06], [0.786, 0.87, 0.776, 0.10, 0.07], [0.606, 0.48, 0.6, 0.02, 0.055]];
  FR.forEach((s, i) => stamp(F, S.fern, s, [(i + 0.5) / 4, 0.995, (i + 0.5) / 4, 0.005, 0.12], 1.5, [0, 0], [1, 1, 1], [i / 4, 0, (i + 1) / 4, 1])); res.fronds = await save(done(F));
  // leaves: 2 x 2 upright broad leaves.
  const B = blank([36, 56, 24]), LV = [['broad', [0.10, 0.885, 0.735, 0.868, 0.105]], ['broad', [0.70, 0.555, 0.065, 0.612, 0.085]], ['broad', [0.46, 0.165, 0.985, 0.148, 0.095]], ['round', [0.234, 0.93, 0.232, 0.51, 0.2]]];
  LV.forEach(([k, s], i) => { const x = i % 2 / 2, y = (i >> 1) / 2; stamp(B, S[k], s, [x + 0.25, y + 0.496, x + 0.25, y + 0.004, 0.235], k === 'broad' ? 1.9 : 1.25, [0, 0], [1, 1, 1], [x, y, x + 0.5, y + 0.5]); }); res.leaves = await save(done(B));
  // canopy: three leafy branch clumps and one slender bamboo spray, 2 x 2.
  const C = blank([34, 50, 22]), RO = [[0.26, 0.545, 0.26, 0.02, 0.235], [0.69, 0.455, 0.69, 0.02, 0.2], [0.24, 0.98, 0.24, 0.455, 0.235], [0.71, 0.9, 0.71, 0.44, 0.195]];
  const twig = (cx, cy, a, L, clip) => { const n = 260; for (let i = 0; i < n; i++) { const t = i / n, x = Math.round((cx + Math.cos(a + t * 0.5) * L * t) * M), y = Math.round((cy + Math.sin(a + t * 0.5) * L * t) * M), w = Math.round(4 * (1 - t) + 1); for (let j = -w; j <= w; j++) for (let k = -w; k <= w; k++) { const X = x + j, Y = y + k; if (X < clip[0] * M || X >= clip[2] * M || Y < clip[1] * M || Y >= clip[3] * M) continue; const o = Y * M + X; D_(C, o); } } }, D_ = (D, o) => { D.a[o] = 255; D.c[o * 3] = 52; D.c[o * 3 + 1] = 42; D.c[o * 3 + 2] = 30; };
  for (let q = 0; q < 3; q++) { const X = q % 2 / 2, Y = (q >> 1) / 2, clip = [X + 0.004, Y + 0.004, X + 0.496, Y + 0.496], cx = X + 0.25, cy = Y + 0.25, n = [150, 105, 190][q]; for (let i = 0; i < 7; i++) twig(cx, cy, i * 0.9 + rnd(), rr(0.12, 0.2), clip);
    for (let i = 0; i < n; i++) { const z = i / n, a = rr(0, 6.283), r = Math.sqrt(rnd()) * 0.2 * (0.78 + 0.22 * Math.sin(a * 3 + q * 2)), px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r, L = rr(0.075, 0.115) * [1, 1.2, 0.8][q], th = a + rr(-0.9, 0.9), sq = rr(0.35, 1), g = rr(0.85, 1.15); stamp(C, S.palmate, RO[(rnd() * 4) | 0], [px - Math.cos(th) * L * 0.5, py - Math.sin(th) * L * 0.5, px + Math.cos(th) * L * 0.5, py + Math.sin(th) * L * 0.5, L * 0.44 * sq], (0.55 + 1.05 * z) * g, [Math.cos(a) * 0.35 + rr(-0.35, 0.35), -Math.sin(a) * 0.35 + rr(-0.35, 0.35)], [rr(0.92, 1.18), 1, rr(0.8, 1)], clip); } }
  { const clip = [0.504, 0.504, 0.996, 0.996]; for (let i = 0; i < 5; i++) twig(0.75, 0.52, 0.5 + i * 0.52, 0.36, clip); for (let i = 0; i < 130; i++) { const z = i / 130, a = 0.35 + rr(0, 2.44), r = Math.sqrt(rnd()) * 0.34, px = 0.75 + Math.cos(a) * r * 0.6, py = 0.52 + Math.sin(a) * r, L = rr(0.09, 0.15), th = 1.571 + (a - 1.571) * 0.7 + rr(-0.45, 0.45); stamp(C, S.broad, LV[(rnd() * 3) | 0][1], [px, py, px + Math.cos(th) * L, py + Math.sin(th) * L, L * 0.1], (1.1 + 1.3 * z) * rr(0.85, 1.15), [rr(-0.4, 0.4), rr(-0.4, 0.4)], [1.25, 1.1, 0.85], clip); } }
  res.canopy = await save(done(C)); return res;
}, { src, tiles: Object.keys(TILES), neutral: NEUTRAL });
await b.close(); let sum = 0;
for (const [n, [c, d]] of Object.entries(out)) for (const [e, s] of [['', c], ['.d', d]]) { const u = Buffer.from(s, 'base64'); sum += u.length; writeFileSync(`${OUT}/${n}${e}.webp`, u); }
writeFileSync(`${OUT}/CREDITS.md`, `# Forest textures\n\nAll source scans are from Poly Haven (https://polyhaven.com) and are published under CC0 1.0 (public domain, https://polyhaven.com/license). No attribution is required; the sources are listed for the record. \`scripts/bake-forest.mjs\` turns them into the files in this folder.\n\n${[...Object.entries(TILES).map(([n, id]) => `- \`${n}\`: https://polyhaven.com/a/${id}`), '- `fronds`: https://polyhaven.com/a/fern_02', '- `leaves`: https://polyhaven.com/a/anthurium_botany_01 and https://polyhaven.com/a/calathea_orbifolia_01', '- `canopy`: https://polyhaven.com/a/pachira_aquatica_01 and https://polyhaven.com/a/anthurium_botany_01'].join('\n')}\n`);
console.log(`wrote ${Object.keys(out).length} layers, ${(sum / 1048576).toFixed(1)} MB`);
