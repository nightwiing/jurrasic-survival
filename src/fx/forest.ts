import * as THREE from 'three';
/** Scanned surfaces shared by the ground, bark, rocks and leaves. Files come from scripts/bake-forest.mjs; sources are in public/assets/forest/CREDITS.md. */
const NAMES = ['litter', 'moss', 'trail', 'mud', 'rock', 'barkA', 'barkB', 'steel', 'plate', 'planks', 'concrete', 'fronds', 'leaves', 'canopy'] as const;
/** Layer ids as stored on vertices. 0 means untextured, so ids start at 1. The last three are cut-out leaves. */
export const LAYER = Object.fromEntries(NAMES.map((n, i) => [n, i + 1])) as Record<(typeof NAMES)[number], number>;
export const FIRST_LEAF = LAYER.fronds;
const blank = (f: THREE.PixelFormat, n: number) => { const t = new THREE.DataArrayTexture(new Uint8Array(NAMES.length * n).fill(128), 1, 1, NAMES.length); t.format = f; t.needsUpdate = true; return t; };
/** uCol: rgb = colour, a = height or leaf opacity. uNor: tangent-space normal xy. */
export const FOREST = { uCol: { value: blank(THREE.RGBAFormat, 4) }, uNor: { value: blank(THREE.RGFormat, 2) } };
async function pixels(url: string, w: number, h: number): Promise<Uint8ClampedArray> {
  const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`);
  const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }), c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, w, h); b.close(); return g.getImageData(0, 0, w, h).data;
}
/** Loads every layer. `size` is the edge length kept on the GPU. */
export async function loadForest(size: number, progress: (k: number) => void): Promise<void> {
  const n = size * size, col = new Uint8Array(n * 4 * NAMES.length), nor = new Uint8Array(n * 2 * NAMES.length); let done = 0;
  await Promise.all(NAMES.map(async (name, l) => {
    const base = `${import.meta.env.BASE_URL}assets/forest/${name}`, [c, d] = await Promise.all([pixels(`${base}.webp`, size, size), pixels(`${base}.d.webp`, size * 3, size)]);
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) { const o = (l * n + i) * 4, q = (y * size * 3 + x) * 4; col[o] = c[i * 4]!; col[o + 1] = c[i * 4 + 1]!; col[o + 2] = c[i * 4 + 2]!; col[o + 3] = d[q + size * 8]!; nor[(l * n + i) * 2] = d[q]!; nor[(l * n + i) * 2 + 1] = d[q + size * 4]!; }
    progress(++done / NAMES.length);
  }));
  const mk = (a: Uint8Array<ArrayBuffer>, f: THREE.PixelFormat) => { const t = new THREE.DataArrayTexture(a, size, size, NAMES.length); t.format = f; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
  FOREST.uCol.value = mk(col, THREE.RGBAFormat); FOREST.uCol.value.colorSpace = THREE.SRGBColorSpace; FOREST.uNor.value = mk(nor, THREE.RGFormat);
}
/** Bends a view-space normal by a tangent-space offset, using screen derivatives for the tangent frame. */
export const GLSL_BUMP = `vec3 bumpBy( vec3 n, vec3 vp, vec2 uv, vec2 b ) { vec3 q0 = dFdx( vp ), q1 = dFdy( vp ); vec2 s0 = dFdx( uv ), s1 = dFdy( uv ); vec3 a = cross( q1, n ), c = cross( n, q0 ); vec3 T = a * s0.x + c * s1.x, B = a * s0.y + c * s1.y; float d = max( dot( T, T ), dot( B, B ) ); return d < 1e-12 ? n : normalize( n + ( T * b.x + B * b.y ) * inversesqrt( d ) ); }`;
