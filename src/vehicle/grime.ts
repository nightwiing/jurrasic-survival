import * as THREE from 'three';
import { CONFIG } from '../config';
import { GLSL_BUMP } from '../fx/forest';
import { U } from '../fx/materials';
/** How muddy the Jeep is, 0 to 1. JeepView raises it in mud and rinses it off in water. */
export const DIRT = { value: 0.4 };
const S = CONFIG.vehicle.modelScale;
/**
 * Weathers a standard material: caked mud, dust film, scratches, rain beads and a cheap sky reflection.
 * `body` expects cabin space (origin 0.7 above the ground); `wheel` expects a wheel centred on its axle, along X.
 */
export function grime(m: THREE.MeshStandardMaterial, kind: 'body' | 'wheel', o: { gloss: number; scratch: number }): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNoise: U.uNoise, uHide: U.uHide, uWet: U.uWet, uSky: U.uSky, uDirt: DIRT });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vM, vMn;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n vM = ( position + vec3( 0.0, ${kind === 'body' ? '0.7' : '0.0'}, 0.0 ) ) / ${S.toFixed(4)}; vMn = normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uNoise, uHide; uniform float uWet, uDirt; uniform vec3 uSky; varying vec3 vM, vMn; float gMud, gScr; vec2 gUv; vec4 gN1, gBead;\n${GLSL_BUMP}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 an = abs( vMn ); gUv = an.x > max( an.y, an.z ) ? vM.zy : an.y > an.z ? vM.zx : vM.xy;
        gN1 = texture2D( uNoise, gUv * 0.9 + 0.13 ); vec4 n2 = texture2D( uNoise, gUv * 4.3 ), n3 = texture2D( uNoise, gUv * vec2( 0.55, 7.0 ) + 0.4 ); gBead = texture2D( uHide, gUv * 2.4 );
        ${kind === 'body' ? `float arch = min( length( vM.zy - vec2( -1.31, 0.38 ) ), length( vM.zy - vec2( 1.1, 0.38 ) ) );
        float base = 0.75 * smoothstep( 0.95, 0.42, vM.y ) + 0.55 * smoothstep( 0.72, 0.42, arch ) * step( 0.5, an.x ) + 0.34 * smoothstep( 1.2, 1.8, vM.z ) + 0.22 * smoothstep( -1.5, -1.85, vM.z );` : `float base = 0.66 + 0.35 * smoothstep( 0.24, 0.37, length( vM.zy ) );`}
        float k = base * ( 0.30 + 1.05 * uDirt ) + ( gN1.b - 0.5 ) * 0.75 + ( n2.b - 0.5 ) * 0.38; gMud = smoothstep( 0.44, 0.66, k ) * ( 0.72 + 0.28 * smoothstep( 0.6, 0.85, k ) );
        gMud = max( gMud, smoothstep( 0.68, 0.74, n2.b + 0.22 * base * uDirt + 0.12 * uDirt - 0.1 ) * smoothstep( 0.15, 0.6, base ) ); // flecks thrown past the edge
        gScr = ${o.scratch.toFixed(2)} * smoothstep( 0.70, 0.78, n3.b ) * smoothstep( 0.5, 0.7, gN1.b );
        diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * 0.55 + 0.05, gScr );
        float film = ( 0.10 + 0.85 * uDirt ) * ( 0.45 + 0.8 * gN1.b ) * ( 1.0 - 0.45 * uWet ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.135, 0.105, 0.075 ), clamp( film * ( 0.42 + base ), 0.0, 0.8 ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.098, 0.066, 0.042 ) * ( 0.55 + 0.9 * n2.b ) * mix( 1.0, 0.65, uWet ), gMud ); gBead.b = uWet * step( 0.45, gBead.a ) * smoothstep( 0.55, 0.8, gBead.b ) * ( 1.0 - gMud ) * ${o.gloss.toFixed(2)}; }`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness; roughnessFactor = mix( roughnessFactor, 0.75, 0.35 * uDirt + 0.5 * gScr ); roughnessFactor = mix( roughnessFactor, roughnessFactor * 0.55, uWet * ${o.gloss.toFixed(2)} ); roughnessFactor = mix( roughnessFactor, mix( 0.95, 0.5, uWet ), gMud ); roughnessFactor = mix( roughnessFactor, 0.08, gBead.b );`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = metalness * ( 1.0 - gMud );`)
      .replace('#include <normal_fragment_maps>', `normal = bumpBy( normal, - vViewPosition, gUv, ( texture2D( uNoise, gUv * 2.6 ).rg - 0.5 ) * 1.5 * gMud - ( gBead.rg * 2.0 - 1.0 ) * 0.9 * gBead.b );`)
      .replace('#include <emissivemap_fragment>', `{ // Night sky and dark tree line mirrored in clean paint.
        vec3 v = normalize( vViewPosition ), r = ( vec4( reflect( - v, normal ), 0.0 ) * viewMatrix ).xyz; float fr = 0.05 + 0.95 * pow( 1.0 - clamp( dot( v, normal ), 0.0, 1.0 ), 5.0 ), tree = texture2D( uNoise, vec2( atan( r.x, r.z ) * 0.8, 0.3 ) ).b;
        totalEmissiveRadiance += uSky * mix( 0.12, 3.4, smoothstep( 0.02, 0.34, r.y - 0.45 * ( tree - 0.35 ) ) ) * fr * ${o.gloss.toFixed(2)} * ( 0.55 + 0.45 * uWet ) * ( 1.0 - gMud ) * ( 1.0 - 0.5 * uDirt ); }`);
  };
  m.customProgramCacheKey = () => `grime${kind}${o.gloss}${o.scratch}`; return m;
}
