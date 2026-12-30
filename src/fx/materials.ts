import * as THREE from 'three';
import { LAYER, FIRST_LEAF, FOREST, GLSL_BUMP } from './forest';
/** Uniforms shared by every patched material. */
export const U = {
  uHide: { value: null as THREE.Texture | null },
  uTime: { value: 0 }, uWind: { value: 0.4 }, uWet: { value: 0.3 }, uCar: { value: new THREE.Vector3(0, -99, 0) }, uCarV: { value: 0 },
  uNoise: { value: null as THREE.Texture | null }, uSky: { value: new THREE.Color(0x1a3038) }, uFlash: { value: 0 }, uShake: { value: new THREE.Vector4(0, 0, 0, 0) },
};
/**
 * Global layered height fog. THREE.Fog's near/far uniforms are reused as (density, base height),
 * so every built-in material gets it without extra per-material uniforms.
 */
export function installFog(): void {
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.fog_pars_vertex = `#ifdef USE_FOG\n varying vec3 vFogW;\n#endif`;
  C.fog_vertex = `#ifdef USE_FOG\n vFogW = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG\n uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec3 vFogW;
  vec3 applyFog( vec3 c ) {
    float dist = length( vFogW ); vec3 rd = vFogW / max( dist, 0.001 ); float k = 0.052;
    float dy = vFogW.y; float a = abs( dy * k ) < 0.001 ? 1.0 : ( 1.0 - exp( - dy * k ) ) / ( dy * k );
    float amt = fogNear * exp( - k * ( cameraPosition.y - fogFar ) ) * a * dist + pow( dist / 235.0, 6.0 );
    float f = 1.0 - exp( - max( amt, 0.0 ) );
    float moon = pow( max( dot( rd, vec3( -0.42, 0.50, -0.757 ) ), 0.0 ), 5.0 );
    return mix( c, fogColor * ( 0.82 + 1.5 * moon + 0.35 * max( rd.y, 0.0 ) ), f );
  }\n#endif`;
  // Soft shoulder on lit surfaces: things right in the headlights keep their colour instead of clipping.
  C.opaque_fragment = `#if defined( LAMBERT ) || defined( STANDARD )\n { float lm = max( outgoingLight.r, max( outgoingLight.g, outgoingLight.b ) ), le = max( lm - 0.24, 0.0 ); outgoingLight *= lm > 0.24 ? ( 0.24 + le / ( 1.0 + le * 2.1 ) ) / lm : 1.0; }\n#endif\n` + C.opaque_fragment;
  C.fog_fragment = `#ifdef USE_FOG\n gl_FragColor.rgb = applyFog( gl_FragColor.rgb );\n#endif`;
}
/** Tileable noise: rg = gradient, b = height, a = fine detail. */
export function noiseTexture(): THREE.DataTexture {
  const N = 256, h = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
  const rnd = (x: number, y: number, s: number) => { let q = Math.imul(x, 374761393) + Math.imul(y, 668265263) + s * 982451653; q = Math.imul(q ^ (q >>> 13), 1274126177); return ((q ^ (q >>> 16)) >>> 0) / 4294967296; };
  for (let o = 0, p = 4, a = 0.5; o < 6; o++, p *= 2, a *= 0.55) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * p, v = y / N * p, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), i1 = (i + 1) % p, j1 = (j + 1) % p;
    h[y * N + x]! += a * ((rnd(i, j, o) * (1 - sx) + rnd(i1, j, o) * sx) * (1 - sy) + (rnd(i, j1, o) * (1 - sx) + rnd(i1, j1, o) * sx) * sy);
  }
  let lo = 9, hi = -9; for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const q = y * N + x, gx = h[y * N + ((x + 1) % N)]! - h[y * N + ((x + N - 1) % N)]!, gy = h[((y + 1) % N) * N + x]! - h[((y + N - 1) % N) * N + x]!;
    d[q * 4] = 128 + Math.max(-127, Math.min(127, gx * 900)); d[q * 4 + 1] = 128 + Math.max(-127, Math.min(127, gy * 900)); d[q * 4 + 2] = (h[q]! - lo) / (hi - lo) * 255; d[q * 4 + 3] = rnd(x, y, 77) * 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
/** Tileable reptile hide: irregular pebbled scales. rg = gradient, b = height (creases are low), a = a random value per scale. */
export function hideTexture(): THREE.DataTexture {
  const N = 512, G = 30, h = new Float32Array(N * N), id = new Float32Array(N * N), d = new Uint8Array(N * N * 4), rnd = (x: number, y: number, s: number) => { const q = Math.sin(((x + G) % G) * 127.1 + ((y + G) % G) * 311.7 + s * 74.7) * 43758.5453; return q - Math.floor(q); };
  const px = new Float32Array(G * G), py = new Float32Array(G * G), pw = new Float32Array(G * G); for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const q = j * G + i; px[q] = 0.12 + 0.76 * rnd(i, j, 1); py[q] = 0.12 + 0.76 * rnd(i, j, 2); pw[q] = rnd(i, j, 3) ** 3 * 0.35; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N * G, v = y / N * G, i = Math.floor(u), j = Math.floor(v); let a = 9, b = 9, c = 0;
    for (let k = -2; k <= 2; k++) for (let l = -2; l <= 2; l++) { const q = ((j + k + G) % G) * G + (i + l + G) % G, e = Math.hypot(i + l + px[q]! - u, j + k + py[q]! - v) - pw[q]!; if (e < a) { b = a; a = e; c = q; } else if (e < b) b = e; }
    const t = Math.min(1, (b - a) / 0.42); h[y * N + x] = Math.sqrt(1 - (1 - t) * (1 - t)) * (0.82 + 0.18 * rnd(c, 5, 4)); id[y * N + x] = rnd(c, 9, 6);
  }
  const H = (x: number, y: number) => h[((y + N) % N) * N + (x + N) % N]!, B = (v: number) => 128 + Math.max(-127, Math.min(127, v * 300));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = (y * N + x) * 4; d[q] = B(H(x + 1, y) - H(x - 1, y)); d[q + 1] = B(H(x, y + 1) - H(x, y - 1)); d[q + 2] = H(x, y) * 255; d[q + 3] = id[y * N + x]! * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };
/** Foliage and rocks: vertex colours, per-instance tint, wind sway, and bending around the Jeep. */
export function foliageMaterial(o: { wind: number; bend?: boolean; side?: THREE.Side; glow?: number; gloss?: boolean; plant?: boolean }): THREE.MeshStandardMaterial | THREE.MeshLambertMaterial {
  // Plants fill most of the frame and have next to no shine, so they use the cheaper lighting model.
  const base = { vertexColors: true, side: o.side ?? THREE.FrontSide, alphaToCoverage: true }, m = o.plant ? new THREE.MeshLambertMaterial(base) : new THREE.MeshStandardMaterial({ ...base, roughness: 0.85, metalness: 0 });
  const patch = (s: Shader) => {
    Object.assign(s.uniforms, { uTime: U.uTime, uWind: U.uWind, uCar: U.uCar, uShake: U.uShake, uWet: U.uWet, uNoise: U.uNoise, uCol: FOREST.uCol, uNor: FOREST.uNor });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime, uWind; uniform vec3 uCar; uniform vec4 uShake; varying float vTint; attribute float lay; varying vec2 vTx; varying vec3 vOp, vOn; flat varying float vLay;`)
      .replace('#include <project_vertex>', `
      vec4 wp = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz; wp = instanceMatrix * wp;
        float hs = fract( sin( dot( ip.xz, vec2( 12.99, 78.23 ) ) ) * 43758.5 );
      #else
        vec3 ip = vec3( modelMatrix[3] ); float hs = 0.5; wp = modelMatrix * wp;
      #endif
      vTint = hs; vTx = uv; vLay = lay; vOp = position * 0.42 + hs * 7.0; vOn = normal;
      float hh = max( wp.y - ip.y, 0.0 );
      float sw = ${o.wind.toFixed(3)} * ( 0.35 + uWind );
      wp.x += sw * hh * hh * 0.02 * sin( uTime * ( 1.1 + hs * 0.7 ) + ip.x * 0.23 + ip.z * 0.19 ) + sw * hh * 0.035 * sin( uTime * 3.7 + wp.x * 1.3 + hs * 20.0 );
      wp.z += sw * hh * 0.03 * cos( uTime * 2.9 + wp.z * 1.1 + hs * 11.0 );
      ${o.bend ? `vec2 cd = ip.xz - uCar.xz; float cl = length( cd ); float bend = ( 1.0 - smoothstep( 0.9, 3.4, cl ) ) * step( abs( ip.y - uCar.y ), 4.0 );
      wp.xz += normalize( cd + 0.001 ) * bend * hh * 0.95; wp.y -= bend * hh * 0.72;` : ''}
      { vec2 sd = ip.xz - uShake.xy; float sl = 1.0 - smoothstep( 0.0, uShake.z, length( sd ) ); wp.xz += normalize( sd + 0.001 ) * sl * uShake.w * hh * 0.09 * sin( uTime * 31.0 + hs * 9.0 ); }
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>', `vec4 worldPosition = wp;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vTint; uniform sampler2D uNoise; uniform lowp sampler2DArray uCol; uniform lowp sampler2DArray uNor; uniform float uWet; varying vec2 vTx; varying vec3 vOp, vOn; flat varying float vLay; vec2 tN; vec2 tUv; float tLeaf, tH, specularStrengthK = 1.0;\n${GLSL_BUMP}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      tN = vec2( 0.0 ); tUv = vTx; tLeaf = 0.0; tH = 0.5;
      if ( vLay > 50.0 ) { // no unwrap: project from the dominant side, blending near the edges
        float l = vLay - 101.0; vec3 w = pow( abs( normalize( vOn ) ), vec3( 6.0 ) ); w /= w.x + w.y + w.z;
        vec4 c = texture( uCol, vec3( vOp.zy, l ) ) * w.x + texture( uCol, vec3( vOp.xz, l ) ) * w.y + texture( uCol, vec3( vOp.xy, l ) ) * w.z;
        tUv = w.y > 0.5 ? vOp.xz : w.x > w.z ? vOp.zy : vOp.xy; tN = texture( uNor, vec3( tUv, l ) ).rg * 2.0 - 1.0; diffuseColor.rgb *= c.rgb; tH = c.a;
        if ( l > ${(LAYER.steel - 1.5).toFixed(1)} && l < ${(LAYER.plate - 0.5).toFixed(1)} ) { // metal: dirt runs down the sides and rust breaks through the paint
          float run = texture2D( uNoise, vec2( tUv.x * 0.9, tUv.y * 0.05 ) + vTint * 3.1 ).b, blot = texture2D( uNoise, tUv * 0.21 + vTint * 5.7 ).b, r = smoothstep( 0.56, 0.74, blot * 0.62 + run * 0.42 );
          diffuseColor.rgb *= 0.62 + 0.62 * run; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.105, 0.054, 0.034 ) * ( 0.6 + 0.8 * tH ), r * 0.85 );
        }
      } else if ( vLay > 0.5 ) {
        vec4 c = texture( uCol, vec3( vTx, vLay - 1.0 ) ); tN = texture( uNor, vec3( vTx, vLay - 1.0 ) ).rg * 2.0 - 1.0; diffuseColor.rgb *= c.rgb;
        if ( vLay > ${(FIRST_LEAF - 0.5).toFixed(1)} ) { tLeaf = 1.0; vec2 tx = vTx * vec2( textureSize( uCol, 0 ).xy ); float lod = max( 0.0, 0.5 * log2( max( dot( dFdx( tx ), dFdx( tx ) ), dot( dFdy( tx ), dFdy( tx ) ) ) ) ); float a = c.a * ( 1.0 + lod * 0.28 ); a = ( a - 0.5 ) / max( fwidth( a ), 0.0001 ) + 0.5; if ( a < 0.35 ) discard; diffuseColor.a = clamp( a, 0.0, 1.0 ); }
        else tH = c.a;
      }
      if ( tLeaf > 0.5 ) { float g = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ); diffuseColor.rgb = mix( vec3( g ), diffuseColor.rgb, 0.72 ) * vec3( 0.60, 0.62, 0.62 ); }
      if ( vLay > 0.5 && tLeaf < 0.5 ) diffuseColor.rgb *= 1.35 * ( 0.45 + 0.75 * tH ) * mix( 1.0, 0.72, uWet );\n diffuseColor.rgb *= 0.74 + 0.5 * vTint; diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.16, 1.0, 0.76 ), fract( vTint * 7.3 ) * ( vLay > 0.5 ? 0.35 : 0.6 ) );\n if ( vLay > 0.5 ) specularStrengthK = tLeaf > 0.5 ? 0.35 : 0.8;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = tLeaf > 0.5 ? mix( 0.85, 0.66, uWet ) : vLay > 0.5 ? mix( 0.95, 0.62 - 0.2 * tH, uWet ) : roughness;`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n if ( vLay > 0.5 ) { if ( tLeaf > 0.5 ) normal = normalize( vNormal ); normal = bumpBy( normal, - vViewPosition, tUv, tN * ( tLeaf > 0.5 ? 0.8 : 1.1 ) ); }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.directSpecular *= specularStrengthK;\n if ( tLeaf > 0.5 ) { // light leaking through thin leaves
        #if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3( 0.9, 1.0, 0.45 ) * directionalLights[ 0 ].color * 0.10 * pow( max( dot( normalize( vViewPosition ), - directionalLights[ 0 ].direction ), 0.0 ), 2.0 );
        #endif
      }`)
      .replace('#include <emissivemap_fragment>', `${o.glow ? `totalEmissiveRadiance += diffuseColor.rgb * ${o.glow.toFixed(2)};` : ''}`);
  };
  m.onBeforeCompile = patch as unknown as THREE.Material['onBeforeCompile'];
  m.customProgramCacheKey = () => JSON.stringify(o);
  return m;
}
/** Shadow pass for cut-out leaves, so canopies throw dappled shade instead of solid squares. */
export function foliageDepth(): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uCol = FOREST.uCol; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float lay; varying vec2 vTx; flat varying float vLay;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vTx = uv; vLay = lay;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform lowp sampler2DArray uCol; varying vec2 vTx; flat varying float vLay;`).replace('#include <alphatest_fragment>', `if ( vLay > ${(FIRST_LEAF - 0.5).toFixed(1)} && vLay < 50.0 && texture( uCol, vec3( vTx, vLay - 1.0 ) ).a < 0.4 ) discard;`);
  };
  return m;
}
/** Ground: path, mud, rock and slab layers blended per vertex, with puddles that fill as the rain builds. */
export function terrainMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: U.uNoise, uWet: U.uWet, uTime: U.uTime, uSky: U.uSky, uCol: FOREST.uCol, uNor: FOREST.uNor });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 mat; varying vec4 vMat; varying vec3 vW; varying float vUp; varying vec3 vNw;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vMat = mat; vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vUp = normal.y; vNw = normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise; uniform float uWet, uTime; varying vec4 vMat; varying vec3 vW; varying float vUp; varying vec3 vNw; uniform vec3 uSky; uniform lowp sampler2DArray uCol; uniform lowp sampler2DArray uNor; vec4 gA, gB; float gRough, gPud; vec3 gN;
      // One scanned layer. Two scales are mixed so the repeat never shows; derivatives are passed in because calls sit inside branches.
      void lay( float l, vec2 p, vec2 dx, vec2 dy, float mixK, out vec4 c, out vec2 n ) {
        vec2 q = mat2( 0.8, -0.6, 0.6, 0.8 ) * p * 0.31 + 0.37; vec2 qx = mat2( 0.8, -0.6, 0.6, 0.8 ) * dx * 0.31, qy = mat2( 0.8, -0.6, 0.6, 0.8 ) * dy * 0.31;
        c = mix( textureGrad( uCol, vec3( p, l ), dx, dy ), textureGrad( uCol, vec3( q, l ), qx, qy ), mixK ); n = ( textureGrad( uNor, vec3( p, l ), dx, dy ).rg * 2.0 - 1.0 ) * ( 1.0 - 0.5 * mixK );
      }`)
      .replace('#include <map_fragment>', `
      gA = texture2D( uNoise, vW.xz * 0.21 ); gB = texture2D( uNoise, vW.xz * 0.037 + 0.3 ); vec4 gC = texture2D( uNoise, vW.xz * 0.9 );
      float hard = vMat.z, mk = 0.25 + 0.4 * gB.b;
      float path = smoothstep( 0.32, 0.95, vMat.x + ( gA.b - 0.5 ) * 0.6 );
      float rockW = max( smoothstep( 0.86, 0.66, vUp + ( gB.b - 0.5 ) * 0.2 ), hard < 0.99 ? smoothstep( 0.45, 0.75, hard ) * ( 0.45 + 0.4 * path ) : 0.0 );
      float mossW = smoothstep( 0.42, 0.72, gB.b + ( gA.b - 0.5 ) * 0.35 );
      vec2 dx = dFdx( vW.xz ), dy = dFdy( vW.xz ); vec4 c, best = vec4( 0.0 ); vec2 n, bn = vec2( 0.0 ); float sum = 0.0;
      // Weights are sharpened by height, so leaves sit on top of dirt and dirt fills the cracks in rock.
      float w[5]; w[0] = ( 1.0 - path ) * ( 1.0 - mossW * 0.8 ); w[1] = ( 1.0 - path ) * mossW * 0.8; w[2] = path * ( 1.0 - vMat.y ); w[3] = vMat.y; w[4] = rockW; for ( int i = 0; i < 4; i++ ) w[i] *= 1.0 - rockW;
      for ( int i = 0; i < 5; i++ ) if ( w[i] > 0.02 ) {
        float sc = i == 0 ? 0.42 : i == 1 ? 0.46 : i == 2 ? 0.40 : i == 3 ? 0.55 : 0.28; vec2 p = vW.xz * sc, px = dx * sc, py = dy * sc;
        if ( i == 4 && vUp < 0.8 ) { bool side = abs( vNw.x ) > abs( vNw.z ); p = ( side ? vW.zy : vW.xy ) * sc; px = dFdx( side ? vW.zy : vW.xy ) * sc; py = dFdy( side ? vW.zy : vW.xy ) * sc; }
        lay( float( i ), p, px, py, mk, c, n );
        if ( i == 4 && vUp < 0.8 ) { // cliffs: far off, the small repeat gives way to broad slabs, seams and water stains
          float far = smoothstep( 18.0, 75.0, length( vViewPosition ) ); vec2 wp = p / sc, warp = ( texture2D( uNoise, wp * 0.011 ).rb - 0.5 ) * 0.9; vec4 c2; vec2 n2; lay( 4.0, wp * vec2( 0.043, 0.061 ) + warp, px * 0.155, py * 0.155, 0.35, c2, n2 );
          c = mix( c, c2, 0.35 + 0.5 * far ); n = mix( n, n2 * 0.8, 0.35 + 0.45 * far ) * ( 1.0 - 0.45 * far );
          float seam = texture2D( uNoise, vec2( wp.x * 0.004, wp.y * 0.055 + warp.x * 0.4 ) ).b, stain = texture2D( uNoise, vec2( wp.x * 0.075, wp.y * 0.006 ) ).b, big = texture2D( uNoise, wp * 0.013 + 0.6 ).b;
          c.rgb *= ( 0.62 + 0.75 * seam ) * mix( 1.0, 0.58, smoothstep( 0.50, 0.72, stain ) ); c.rgb = mix( c.rgb, c.rgb * vec3( 0.62, 0.80, 0.46 ), smoothstep( 0.50, 0.68, big + ( vUp - 0.35 ) * 0.25 ) * 0.8 );
        }
        if ( i == 1 ) c.rgb *= vec3( 0.62, 0.72, 0.5 ); if ( i == 2 ) c.rgb *= vec3( 1.10, 1.17, 1.18 ); if ( i == 0 ) c.rgb *= 0.95; if ( i == 4 ) c.rgb *= 1.25;
        float k = w[i] * w[i] * ( 0.08 + c.a * c.a ); best += c * k; bn += n * k; sum += k;
      }
      best /= max( sum, 0.0001 ); bn /= max( sum, 0.0001 ); vec3 col = best.rgb; float gH = best.a;
      vec3 slab = mix( vec3( 0.150, 0.158, 0.155 ), vec3( 0.215, 0.215, 0.200 ), gC.b );
      if ( hard > 0.99 ) { lay( ${(LAYER.concrete - 1).toFixed(1)}, vW.xz * 0.36, dx * 0.36, dy * 0.36, mk, c, n ); slab = c.rgb * mix( vec3( 0.24, 0.245, 0.235 ), vec3( 0.34, 0.33, 0.30 ), gB.b ) * ( 0.7 + 0.6 * gA.b ); bn = mix( bn, n * 2.5, 0.8 ); gH = mix( gH, c.a, 0.7 ); }
      slab *= 0.75 + 0.25 * smoothstep( 0.02, 0.05, abs( fract( vW.z / 6.0 ) - 0.5 ) );
      float slabW = step( 0.995, hard ) * ( 0.35 + 0.65 * path ); col = mix( col, slab, slabW ); bn *= 1.0 - 0.8 * slabW;
      col *= 0.55 + 0.7 * gH; col *= 0.8 + 0.45 * gB.b;
      float shore = smoothstep( 0.0, 1.0, vMat.w );
      col *= mix( 1.0, 0.52, shore ) * mix( 1.0, 0.66, uWet );
      float foam = smoothstep( 0.10, 0.0, abs( vW.y - 0.03 - 0.03 * sin( uTime * 1.3 + vW.x * 0.6 + vW.z * 0.5 ) ) ) * smoothstep( 0.4, 0.7, gC.b );
      col += foam * 0.16;
      // Water collects in the low parts of the scan first.
      gPud = smoothstep( 0.50, 0.66, gB.b + 0.22 * uWet - 0.30 * gH + 0.05 ) * max( path * 0.85, vMat.y ) * smoothstep( 0.05, 0.5, uWet ) * smoothstep( 0.9, 0.97, vUp );
      col *= 1.0 - 0.5 * gPud; gN = vec3( bn * ( 1.0 - gPud ), 0.0 );
      gRough = mix( mix( 0.96, 0.70 - 0.22 * gH, uWet ), 0.07, max( gPud, shore * 0.6 ) ); gRough = mix( gRough, 0.42, vMat.y * 0.6 * ( 1.0 - gPud ) ); gRough = max( gRough, 0.92 * smoothstep( 0.85, 0.6, vUp ) );
      diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = gRough;`)
      .replace('#include <normal_fragment_maps>', `
      { vec2 rip = ( texture2D( uNoise, vW.xz * 0.9 + fract( floor( uTime * 14.0 ) * vec2( 0.37, 0.71 ) ) ).rg - 0.5 ) * 0.10 * gPud * uWet; vec2 gr = gN.xy * vec2( 1.0, -1.0 ) * 0.95 + rip;
        normal = normalize( normal + ( viewMatrix * vec4( gr.x, 0.0, gr.y, 0.0 ) ).xyz ); }`)
      .replace('#include <emissivemap_fragment>', `float fr = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 4.0 ); totalEmissiveRadiance += uSky * gPud * ( 0.06 + 0.8 * fr );`);
  };
  return m;
}
export function waterMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0x0d2f36, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.8, depthWrite: false });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: U.uNoise, uTime: U.uTime, uSky: U.uSky, uWet: U.uWet });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise; uniform float uTime, uWet; uniform vec3 uSky; varying vec3 vW;`)
      .replace('#include <normal_fragment_maps>', `
      vec2 gr = texture2D( uNoise, vW.xz * 0.055 + vec2( uTime * 0.012, uTime * 0.02 ) ).rg + texture2D( uNoise, vW.xz * 0.17 - vec2( uTime * 0.03, uTime * 0.011 ) ).rg - 1.0;
      gr += ( texture2D( uNoise, vW.xz * 0.7 + fract( floor( uTime * 14.0 ) * vec2( 0.37, 0.71 ) ) ).rg - 0.5 ) * uWet * 0.5;
      vec3 wn = normalize( vec3( - gr.x * 0.5, 1.0, - gr.y * 0.5 ) ); normal = normalize( ( viewMatrix * vec4( wn, 0.0 ) ).xyz );`)
      .replace('#include <emissivemap_fragment>', `float fr = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 4.0 );
      totalEmissiveRadiance += uSky * ( 0.10 + 0.8 * fr ); diffuseColor.a = mix( 0.72, 0.97, fr );`);
  };
  return m;
}
