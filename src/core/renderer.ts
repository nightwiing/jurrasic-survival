import * as THREE from 'three';
import { CONFIG, type QualityId } from '../config';
import { clamp } from './math';
import { hideTexture, installFog, noiseTexture, U } from '../fx/materials';

const VS = `varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export interface PostSettings { bloom: boolean; vignette: boolean; grain: boolean; grade: boolean; motionBlur: boolean; brightness: number }
/** Owns the WebGL context, the HDR scene target, bloom, the final grade, and automatic resolution scaling. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer; readonly canvas: HTMLCanvasElement;
  quality: QualityId = 'medium'; post: PostSettings = { bloom: true, vignette: true, grain: true, grade: true, motionBlur: false, brightness: 1 };
  scale = 1; autoScale = true; fps = 60; w = 1; h = 1;
  private rt: THREE.WebGLRenderTarget; private bl: THREE.WebGLRenderTarget[] = []; private quad: THREE.Mesh; private qs = new THREE.Scene(); private qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private down: THREE.ShaderMaterial; private up: THREE.ShaderMaterial; private fin: THREE.ShaderMaterial; private aoM: THREE.ShaderMaterial; private aoB: THREE.ShaderMaterial; private ao: THREE.WebGLRenderTarget[] = []; private acc = 0; private frames = 0; private since = 0;
  readonly info = { calls: 0, tris: 0 };
  constructor(parent: HTMLElement) {
    installFog(); U.uNoise.value = noiseTexture(); U.uHide.value = hideTexture();
    this.gl = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false }); this.gl.toneMapping = THREE.NoToneMapping; this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.info.autoReset = false; this.gl.setPixelRatio(1);
    this.canvas = this.gl.domElement; this.canvas.id = 'view'; parent.prepend(this.canvas);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }); this.rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); for (let i = 0; i < 2; i++) this.ao.push(new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false })); for (let i = 0; i < 5; i++) this.bl.push(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }));
    const mk = (fs: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    this.down = mk(`varying vec2 v; uniform sampler2D t; uniform vec2 px; uniform float th; void main(){ vec3 c=vec3(0.0); float w=0.0; for(int i=0;i<4;i++){ vec2 o=vec2(i<2?-1.0:1.0, mod(float(i),2.0)*2.0-1.0)*px; vec3 s=min(texture2D(t,v+o).rgb,vec3(12.0)); if(th>0.0){ float b=max(s.r,max(s.g,s.b)); s*=smoothstep(th,th*2.2,b); s/=1.0+0.18*b; } c+=s; w+=1.0; } gl_FragColor=vec4(c/w,1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, th: { value: 0 } });
    this.up = mk(`varying vec2 v; uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=texture2D(t,v).rgb*4.0; c+=(texture2D(t,v+vec2(px.x,0.0)).rgb+texture2D(t,v-vec2(px.x,0.0)).rgb+texture2D(t,v+vec2(0.0,px.y)).rgb+texture2D(t,v-vec2(0.0,px.y)).rgb)*2.0; c+=texture2D(t,v+px).rgb+texture2D(t,v-px).rgb+texture2D(t,v+vec2(px.x,-px.y)).rgb+texture2D(t,v+vec2(-px.x,px.y)).rgb; gl_FragColor=vec4(c/16.0*0.86,1.0); }`, { t: { value: null }, px: { value: new THREE.Vector2() } }); this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
    // Contact shadows: darkens creases and the ground under things, from the depth buffer, at half resolution. Fades out before the fog takes over.
    this.aoM = mk(`varying vec2 v; uniform highp sampler2D z; uniform mat4 ip; uniform vec2 px; uniform float ps;
      vec3 at(vec2 u){ vec4 p=ip*vec4(vec3(u,texture2D(z,u).r)*2.0-1.0,1.0); return p.xyz/p.w; }
      void main(){ vec3 p=at(v); float d=-p.z; if(d>70.0){ gl_FragColor=vec4(1.0); return; }
        vec3 r=at(v+vec2(px.x,0.0))-p,l=p-at(v-vec2(px.x,0.0)),u=at(v+vec2(0.0,px.y))-p,b=p-at(v-vec2(0.0,px.y)); vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(b.z)?u:b));
        float a=0.0,R=1.1,s=min(R*ps/d,0.16),j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))); 
        for(int i=0;i<12;i++){ float k=(float(i)+j)/12.0,g=float(i)*2.39996+j*6.2832; vec2 o=vec2(cos(g)*px.x/px.y,sin(g))*s*(0.06+0.94*k*k); vec3 e=at(v+o)-p; float q=dot(e,e); a+=max(dot(e,n)-0.02-0.004*d,0.0)/(sqrt(q)+0.03)*max(0.0,1.0-q/(R*R)); }
        gl_FragColor=vec4(vec3(mix(clamp(1.0-a*0.26,0.0,1.0),1.0,smoothstep(30.0,70.0,d))),1.0); }`, { z: { value: this.rt.depthTexture }, ip: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() }, ps: { value: 1 } });
    this.aoB = mk(`varying vec2 v; uniform sampler2D t; uniform highp sampler2D z; uniform vec2 px,nf; float D(vec2 u){ float q=texture2D(z,u).r; return nf.x*nf.y/(nf.y-q*(nf.y-nf.x)); }
      void main(){ float c=D(v),s=0.0,w=0.0; for(int i=-2;i<2;i++) for(int j=-2;j<2;j++){ vec2 u=v+(vec2(float(i),float(j))+0.5)*px; float k=max(0.0,1.0-abs(D(u)-c)/(0.06*c+0.05))+0.001; s+=texture2D(t,u).r*k; w+=k; } gl_FragColor=vec4(vec3(s/w),1.0); }`, { t: { value: null }, z: { value: this.rt.depthTexture }, px: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2() } });
    this.fin = mk(`varying vec2 v; uniform sampler2D t,b,uAO; uniform float uAOk; uniform vec2 res; uniform float uT,uBloom,uVig,uGrain,uGrade,uMB,uBright,uHurt,uFade,uSlow,uDawn,uDrop; uniform sampler2D uN;
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }
      void main(){ vec2 uv=v; 
        if(uDrop>0.01){ vec2 q=v*vec2(res.x/res.y,1.0)*7.0; q.y+=uT*0.05; vec2 i=floor(q); vec4 n=texture2D(uN,(i+0.5)/53.0); vec2 f=fract(q)-0.5-(n.rg-0.5)*0.5; float r=0.08+0.1*n.b; float m=smoothstep(r,r*0.3,length(f*vec2(1.0,0.8)))*step(1.0-uDrop*0.28,n.a); uv-=f*m*0.16; }
        vec3 c; if(uMB>0.001){ vec2 d=(uv-vec2(0.5,0.47))*uMB; float k=smoothstep(0.12,0.6,length(uv-vec2(0.5,0.42))); c=vec3(0.0); for(int i=0;i<7;i++) c+=texture2D(t,uv-d*k*(float(i)/6.0)).rgb; c/=7.0; } else c=texture2D(t,uv).rgb;
        if(uAOk>0.0){ float o=texture2D(uAO,uv).r; c*=mix(1.0,o,uAOk*(1.0-smoothstep(0.35,1.2,max(c.r,max(c.g,c.b))))); }
        c+=texture2D(b,uv).rgb*uBloom; c*=2.05*uBright;
        float ca=uHurt*0.006; if(ca>0.0001){ c.r=mix(c.r,texture2D(t,uv+vec2(ca,0.0)).r*2.05*uBright,0.7); }
        c=aces(c);
        if(uGrade>0.5){ float l=dot(c,vec3(0.3,0.59,0.11)); vec3 sh=mix(vec3(0.97,1.00,1.03),vec3(1.05,0.99,0.95),uDawn); vec3 hi=vec3(1.05,1.0,0.93); c*=mix(sh,hi,smoothstep(0.15,0.75,l)); c=mix(vec3(l),c,0.94-0.35*uSlow); c=mix(c,c*c*(3.0-2.0*c),0.22); c+=vec3(0.003,0.005,0.007)*(1.0-l); }
        c=pow(max(c,0.0),vec3(1.0/2.2)); vec2 q=v-0.5; float vg=dot(q,q); c*=1.0-uVig*smoothstep(0.12,0.62,vg)*0.72;
        c=mix(c,vec3(0.62,0.09,0.05),uHurt*smoothstep(0.08,0.5,vg)*0.7);
        if(uGrain>0.5){ float n=fract(sin(dot(v*res+fract(uT)*61.7,vec2(12.9898,78.233)))*43758.5453); c+=(n-0.5)*0.034*(1.0-0.5*c.g); }
        gl_FragColor=vec4(c*uFade,1.0); }`, { t: { value: null }, b: { value: null }, res: { value: new THREE.Vector2() }, uT: { value: 0 }, uBloom: { value: 0.5 }, uVig: { value: 1 }, uGrain: { value: 1 }, uGrade: { value: 1 }, uMB: { value: 0 }, uBright: { value: 1 }, uHurt: { value: 0 }, uFade: { value: 1 }, uSlow: { value: 0 }, uDawn: { value: 0 }, uDrop: { value: 0 }, uN: U.uNoise, uAO: { value: null }, uAOk: { value: 0 } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.down); this.quad.frustumCulled = false; this.qs.add(this.quad);
    addEventListener('resize', () => this.resize()); this.resize();
  }
  setQuality(q: QualityId): void { this.quality = q; this.scale = 1; const s = q === 'low' ? 0 : 4; if (this.rt.samples !== s) { this.rt.samples = s; this.rt.dispose(); } this.resize(); }
  resize(): void {
    const Q = CONFIG.quality[this.quality], pr = Math.min(devicePixelRatio, Q.pixelRatio) * this.scale * (Q.pixelRatio < 1 ? Q.pixelRatio : 1), W = innerWidth, H = innerHeight, w = Math.max(2, Math.round(W * pr)), h = Math.max(2, Math.round(H * pr));
    this.w = w; this.h = h; this.gl.setSize(w, h, false); this.rt.setSize(w, h); for (const t of this.ao) t.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)); let a = w, b = h; for (const t of this.bl) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); t.setSize(a, b); } (this.fin.uniforms.res!.value as THREE.Vector2).set(w, h);
  }
  get aspect(): number { return innerWidth / Math.max(1, innerHeight); }
  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void { this.quad.material = m; this.gl.setRenderTarget(to); this.gl.render(this.qs, this.qc); }
  render(scene: THREE.Scene, cam: THREE.Camera, fx: { hurt: number; fade: number; slow: number; dawn: number; speed: number; drop: number; time: number }): void {
    const G = this.gl, P = this.post; G.info.reset(); G.setRenderTarget(this.rt); G.render(scene, cam); this.info.calls = G.info.render.calls; this.info.tris = G.info.render.triangles;
    const u = this.fin.uniforms, bloom = P.bloom && CONFIG.quality[this.quality].bloom;
    G.autoClear = false;
    const ao = CONFIG.quality[this.quality].ao;
    if (ao) {
      const c = cam as THREE.PerspectiveCamera, A = this.aoM.uniforms, B = this.aoB.uniforms, a = this.ao[0]!; (A.ip!.value as THREE.Matrix4).copy(c.projectionMatrixInverse); (A.px!.value as THREE.Vector2).set(1 / a.width, 1 / a.height); A.ps!.value = c.projectionMatrix.elements[5]! * 0.5; this.pass(this.aoM, a);
      B.t!.value = a.texture; (B.px!.value as THREE.Vector2).set(1 / a.width, 1 / a.height); (B.nf!.value as THREE.Vector2).set(c.near, c.far); this.pass(this.aoB, this.ao[1]!);
    }
    u.uAO!.value = this.ao[1]!.texture; u.uAOk!.value = ao ? 1 : 0;
    if (bloom) {
      let src: THREE.WebGLRenderTarget = this.rt; for (let i = 0; i < this.bl.length; i++) { const U2 = this.down.uniforms; U2.t!.value = src.texture; (U2.px!.value as THREE.Vector2).set(0.75 / src.width, 0.75 / src.height); U2.th!.value = i === 0 ? 0.55 : 0; this.pass(this.down, this.bl[i]!); src = this.bl[i]!; }
      for (let i = this.bl.length - 1; i > 0; i--) { this.up.uniforms.t!.value = this.bl[i]!.texture; (this.up.uniforms.px!.value as THREE.Vector2).set(1.2 / this.bl[i]!.width, 1.2 / this.bl[i]!.height); this.pass(this.up, this.bl[i - 1]!); }
    }
    u.t!.value = this.rt.texture; u.b!.value = this.bl[0]!.texture; u.uBloom!.value = bloom ? 0.34 : 0; u.uVig!.value = P.vignette ? 1 : 0; u.uGrain!.value = P.grain ? 1 : 0; u.uGrade!.value = P.grade ? 1 : 0; u.uMB!.value = P.motionBlur && this.quality === 'high' ? clamp((fx.speed - 14) / 16, 0, 1) * 0.05 : 0; u.uBright!.value = P.brightness; u.uHurt!.value = fx.hurt; u.uFade!.value = fx.fade; u.uSlow!.value = fx.slow; u.uDawn!.value = fx.dawn; u.uDrop!.value = fx.drop; u.uT!.value = fx.time % 97;
    this.pass(this.fin, null); G.autoClear = true;
  }
  /** Measures frame rate and nudges the internal resolution. */
  tick(dt: number): void {
    this.acc += dt; this.frames++; const A = CONFIG.autoScale; if (this.acc < A.interval) return; this.fps = this.frames / this.acc; this.acc = 0; this.frames = 0; this.since++;
    if (!this.autoScale || this.since < 3 || document.hidden) return; const low = this.quality === 'low' ? 31 : A.lowFps;
    if (this.fps < low && this.scale > A.min) { this.scale = Math.max(A.min, this.scale - A.step * (this.fps < low * 0.6 ? 2 : 1)); this.resize(); this.since = 1; } else if (this.fps > A.highFps && this.scale < 1) { if (this.since > 8) { this.scale = Math.min(1, this.scale + A.step); this.resize(); this.since = 0; } }
  }
}
