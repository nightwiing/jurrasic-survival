import * as THREE from 'three';
/** Uniforms shared by every patched material. */
export const U = {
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
type Shader = { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string };
/** Foliage and rocks: vertex colours, per-instance tint, wind sway, and bending around the Jeep. */
export function foliageMaterial(o: { wind: number; bend?: boolean; side?: THREE.Side; glow?: number; gloss?: boolean }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: o.side ?? THREE.FrontSide });
  const patch = (s: Shader) => {
    Object.assign(s.uniforms, { uTime: U.uTime, uWind: U.uWind, uCar: U.uCar, uShake: U.uShake });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime, uWind; uniform vec3 uCar; uniform vec4 uShake; varying float vTint;`)
      .replace('#include <project_vertex>', `
      vec4 wp = vec4( transformed, 1.0 );
      #ifdef USE_INSTANCING
        vec3 ip = instanceMatrix[3].xyz; wp = instanceMatrix * wp;
        float hs = fract( sin( dot( ip.xz, vec2( 12.99, 78.23 ) ) ) * 43758.5 );
      #else
        vec3 ip = vec3( modelMatrix[3] ); float hs = 0.5; wp = modelMatrix * wp;
      #endif
      vTint = hs;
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
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vTint;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= 0.74 + 0.5 * vTint; diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.16, 1.0, 0.76 ), fract( vTint * 7.3 ) * 0.6 );`)
      .replace('#include <emissivemap_fragment>', `${o.glow ? `totalEmissiveRadiance += diffuseColor.rgb * ${o.glow.toFixed(2)};` : ''}`);
  };
  m.onBeforeCompile = patch as unknown as THREE.Material['onBeforeCompile'];
  m.customProgramCacheKey = () => JSON.stringify(o);
  return m;
}
/** Ground: path, mud, rock and slab layers blended per vertex, with puddles that fill as the rain builds. */
export function terrainMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: U.uNoise, uWet: U.uWet, uTime: U.uTime });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 mat; varying vec4 vMat; varying vec3 vW; varying float vUp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vMat = mat; vW = ( modelMatrix * vec4( position, 1.0 ) ).xyz; vUp = normal.y;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise; uniform float uWet, uTime; varying vec4 vMat; varying vec3 vW; varying float vUp; vec4 gA, gB; float gRough;`)
      .replace('#include <map_fragment>', `
      gA = texture2D( uNoise, vW.xz * 0.21 ); gB = texture2D( uNoise, vW.xz * 0.037 + 0.3 );
      vec4 gC = texture2D( uNoise, vW.xz * 0.9 );
      float path = smoothstep( 0.25, 0.75, vMat.x + ( gA.b - 0.5 ) * 0.7 );
      float hard = vMat.z; float rock = smoothstep( 0.86, 0.66, vUp + ( gB.b - 0.5 ) * 0.2 );
      vec3 litter = mix( vec3( 0.050, 0.075, 0.042 ), vec3( 0.115, 0.110, 0.055 ), gA.b );
      litter = mix( litter, vec3( 0.055, 0.115, 0.075 ), smoothstep( 0.5, 0.8, gB.b ) );
      vec3 trail = mix( vec3( 0.175, 0.135, 0.092 ), vec3( 0.285, 0.232, 0.165 ), gA.b * 0.65 + gC.b * 0.35 );
      vec3 stone = mix( vec3( 0.105, 0.120, 0.130 ), vec3( 0.235, 0.245, 0.245 ), gA.b * 0.7 + gC.b * 0.3 );
      vec3 slab = mix( vec3( 0.150, 0.158, 0.155 ), vec3( 0.215, 0.215, 0.200 ), gC.b );
      slab *= 0.75 + 0.25 * smoothstep( 0.02, 0.05, abs( fract( vW.z / 6.0 ) - 0.5 ) ) ;
      vec3 col = mix( litter, trail, path );
      col = mix( col, stone, clamp( max( rock, hard < 0.99 ? smoothstep( 0.45, 0.75, hard ) * ( 0.45 + 0.4 * path ) : 0.0 ), 0.0, 1.0 ) );
      col = mix( col, slab, step( 0.995, hard ) * ( 0.35 + 0.65 * path ) );
      col = mix( col, vec3( 0.105, 0.070, 0.044 ) * ( 0.7 + 0.6 * gA.b ), vMat.y );
      float shore = smoothstep( 0.0, 1.0, vMat.w );
      col *= mix( 1.0, 0.52, shore ) * mix( 1.0, 0.8, uWet );
      float foam = smoothstep( 0.10, 0.0, abs( vW.y - 0.03 - 0.03 * sin( uTime * 1.3 + vW.x * 0.6 + vW.z * 0.5 ) ) ) * smoothstep( 0.4, 0.7, gC.b );
      col += foam * 0.16;
      float puddle = smoothstep( 0.62, 0.72, gB.b + 0.18 * uWet ) * max( path * 0.8, vMat.y ) * uWet;
      col *= 1.0 - 0.45 * puddle;
      gRough = mix( mix( 0.95, 0.62, uWet * ( 0.4 + 0.6 * path ) ), 0.13, max( puddle, shore * 0.6 ) ); gRough = mix( gRough, 0.3, vMat.y * 0.8 );
      diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = gRough;`)
      .replace('#include <normal_fragment_maps>', `
      { vec2 gr = ( gA.rg - 0.5 ) * 0.75 + ( texture2D( uNoise, vW.xz * 0.75 ).rg - 0.5 ) * 0.55; gr *= smoothstep( 0.1, 0.5, gRough );
        normal = normalize( normal - ( viewMatrix * vec4( gr.x, 0.0, gr.y, 0.0 ) ).xyz ); }`);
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
