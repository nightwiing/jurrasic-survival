import * as THREE from 'three';
import { CONFIG } from '../config';
import { damp, lerp } from '../core/math';
import type { Bus } from '../core/events';
import { U } from './materials';

/** Sky dome, moonlight, fog colour, rain, fireflies and lightning. */
export class Weather {
  readonly group = new THREE.Group(); readonly moon = new THREE.DirectionalLight(0x9fc4d8, 1.25); readonly hemi = new THREE.HemisphereLight(0x5f8c9c, 0x26301f, 0.95); readonly fog = new THREE.Fog(0x16292f, 0.012, 0);
  private sky: THREE.Mesh; private sm: THREE.ShaderMaterial; private rain: THREE.LineSegments; private rm: THREE.ShaderMaterial; private flies: THREE.Points; private fm: THREE.ShaderMaterial;
  storm = 0.25; dawn = 0; haze = 0; private flash = 0; private nextBolt = 6; private flashT = 0; reduceFlash = false; brightness = 1; fireflies = 0; private rng = 1; private bolt: THREE.LineSegments; private boltT = 0; private rainMax = 1600; indoor = 0; frozen = false;
  private bus: Bus;
  constructor(bus: Bus) {
    this.bus = bus;
    this.sm = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { uTime: U.uTime, uNoise: U.uNoise, uFlash: U.uFlash, uDawn: { value: 0 }, uStorm: { value: 0 }, uFog: { value: new THREE.Color() } },
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position,1.0); gl_Position = p.xyww; }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime,uFlash,uDawn,uStorm; uniform vec3 uFog; varying vec3 vD;
      void main(){ vec3 d=normalize(vD); float h=max(d.y,0.0); vec3 M=normalize(vec3(-0.42,0.50,-0.757));
        vec3 night=mix(vec3(0.034,0.052,0.066),vec3(0.010,0.017,0.026),smoothstep(0.0,0.7,h));
        vec3 S=normalize(vec3(0.1,0.05,-1.0)); float sd=max(dot(d,S),0.0); vec3 dawn=mix(vec3(0.62,0.40,0.28),vec3(0.16,0.27,0.36),smoothstep(0.0,0.42,h))+vec3(0.9,0.42,0.16)*pow(sd,9.0)*0.8;
        vec3 c=mix(night,dawn,uDawn); vec2 q=d.xz/(h+0.16); float n=texture2D(uNoise,q*0.035+uTime*0.0016).b*0.6+texture2D(uNoise,q*0.09-uTime*0.003).b*0.4; float cl=smoothstep(0.62-0.34*uStorm,0.95-0.2*uStorm,n);
        float md=max(dot(d,M),0.0); float disc=smoothstep(0.9993,0.9996,md); float star=step(0.9965,texture2D(uNoise,q*0.31).a)*smoothstep(0.05,0.4,h)*(1.0-uDawn);
        c+=(vec3(0.75,0.85,0.88)*disc*2.6+vec3(0.35,0.5,0.55)*pow(md,40.0)*0.5+star*0.5)*(1.0-cl*0.93)*(1.0-uDawn*0.85);
        vec3 cc=mix(mix(vec3(0.026,0.037,0.047),vec3(0.095,0.118,0.138),pow(md,6.0)),mix(vec3(0.34,0.27,0.26),vec3(0.95,0.55,0.32),pow(sd,4.0)),uDawn); c=mix(c,cc*(0.55+0.7*n),cl*0.9);
        c+=uFlash*vec3(0.55,0.68,0.8)*(0.15+1.3*cl*n); c=mix(uFog*(1.0+0.7*pow(md,5.0)),c,smoothstep(-0.02,0.26,d.y)); gl_FragColor=vec4(c,1.0); }` });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.sm); this.sky.frustumCulled = false; this.sky.renderOrder = -10; this.group.add(this.sky);
    this.moon.castShadow = true; this.moon.shadow.bias = -0.0006; this.moon.shadow.normalBias = 0.06; const sc = this.moon.shadow.camera; sc.left = sc.bottom = -44; sc.right = sc.top = 44; sc.near = 5; sc.far = 170; this.group.add(this.moon, this.moon.target, this.hemi);
    const n = 2600, p = new Float32Array(n * 6), e = new Float32Array(n * 2), r = (i: number) => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };
    for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) { p.set([r(i) * 36, r(i + 0.31) * 22, r(i + 0.67) * 36], i * 6 + k * 3); e[i * 2 + k] = k; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(p, 3)); rg.setAttribute('e', new THREE.BufferAttribute(e, 1));
    this.rm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uC: { value: new THREE.Vector3() }, uV: { value: new THREE.Vector3() }, uA: { value: 0.2 }, uRoof: { value: new THREE.Vector4(0, 0, 0, 0) }, uFlash: U.uFlash },
      vertexShader: `attribute float e; uniform float uTime; uniform vec3 uC,uV; uniform vec4 uRoof; varying float vA; void main(){ vec3 b=vec3(36.0,22.0,36.0); vec3 w=position+vec3(2.6,-25.0,1.2)*uTime; w=mod(w-uC+b*0.5,b)-b*0.5+uC; vec3 s=normalize(vec3(2.6,-25.0,1.2)-uV*0.55); w-=s*e*(0.55+0.02*length(uV)); vA=(1.0-e)*smoothstep(18.0,11.0,length(w.xz-uC.xz)); if(w.z>uRoof.x&&w.z<uRoof.y&&abs(w.x)<uRoof.z&&w.y<uRoof.w) vA=0.0; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.0); }`,
      fragmentShader: `uniform float uA,uFlash; varying float vA; void main(){ gl_FragColor=vec4(vec3(0.5,0.62,0.66)*uA*vA*(1.0+uFlash*2.0),1.0); }` });
    this.rain = new THREE.LineSegments(rg, this.rm); this.rain.frustumCulled = false; this.rain.renderOrder = 7; this.group.add(this.rain);
    const fn = 90, fp = new Float32Array(fn * 3); for (let i = 0; i < fn; i++) fp.set([r(i + 9.1) * 50, 0.4 + r(i + 7.3) * 3.4, r(i + 3.7) * 50], i * 3); const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3));
    this.fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uC: { value: new THREE.Vector3() }, uA: { value: 0 } },
      vertexShader: `uniform float uTime,uA; uniform vec3 uC; varying float vA; void main(){ float h=position.x*1.7+position.z; vec3 w=position+vec3(sin(uTime*0.5+h),0.35*sin(uTime*0.9+h*2.0),cos(uTime*0.4+h)); w.xz=mod(w.xz-uC.xz+25.0,50.0)-25.0+uC.xz; w.y+=uC.y; vA=uA*smoothstep(0.2,1.0,sin(uTime*1.7+h*5.0)); vec4 m=viewMatrix*vec4(w,1.0); gl_Position=projectionMatrix*m; gl_PointSize=clamp(130.0/max(-m.z,1.0),2.0,26.0); }`,
      fragmentShader: `varying float vA; void main(){ float d=length(gl_PointCoord-0.5)*2.0; gl_FragColor=vec4(vec3(0.75,1.0,0.35)*vA*(exp(-d*d*8.0)*0.7+exp(-d*d*60.0)*2.0)*smoothstep(1.0,0.7,d),1.0); }` });
    this.flies = new THREE.Points(fg, this.fm); this.flies.frustumCulled = false; this.flies.renderOrder = 6; this.group.add(this.flies);
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(180), 3)); this.bolt = new THREE.LineSegments(bg, new THREE.LineBasicMaterial({ color: new THREE.Color(5, 6, 7), fog: false, transparent: true })); this.bolt.frustumCulled = false; this.bolt.visible = false; this.group.add(this.bolt);
  }
  setQuality(q: { rain: number; shadow: number }): void { this.rainMax = q.rain; const on = q.shadow > 0; this.moon.castShadow = on; if (on && this.moon.shadow.mapSize.x !== q.shadow) { this.moon.shadow.mapSize.set(q.shadow, q.shadow); this.moon.shadow.map?.dispose(); this.moon.shadow.map = null; } }
  setRoof(z0: number, z1: number, hw: number, y: number): void { (this.rm.uniforms.uRoof!.value as THREE.Vector4).set(z0, z1, hw, y); }
  private rnd(): number { this.rng = (this.rng * 16807) % 2147483647; return this.rng / 2147483647; }
  /** A lightning strike, optionally at a specific tree. */
  strike(px: number, py: number, pz: number, x?: number, z?: number): void {
    const near = x !== undefined, a = this.rnd() * 6.28, d = near ? Math.hypot(x - px, z! - pz) : lerp(140, 900, this.rnd()); this.flashT = 0.42; this.flash = near ? 1.5 : lerp(1, 0.4, d / 900);
    const bx = near ? x : px + Math.cos(a) * Math.min(d, 200), bz = near ? z! : pz - Math.abs(Math.sin(a)) * Math.min(d, 200) - 30, g = this.bolt.geometry.attributes.position!, top = py + 120; let lx = bx + this.rnd() * 30 - 15, ly = top, lz = bz;
    for (let i = 0; i < 30; i++) { const t = (i + 1) / 30, nx = lerp(lx, bx, t) + (this.rnd() - 0.5) * 9 * (1 - t), ny = lerp(top, py, t), nz = lerp(lz, bz, t) + (this.rnd() - 0.5) * 9 * (1 - t); g.setXYZ(i * 2, lx, ly, lz); g.setXYZ(i * 2 + 1, nx, ny, nz); lx = nx; ly = ny; lz = nz; }
    g.needsUpdate = true; this.boltT = 0.22; this.bus.emit('lightning', { dist: d, x: bx, z: bz, strike: near });
  }
  update(dt: number, cam: THREE.Camera, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    U.uTime.value += dt; const st = this.storm, dw = this.dawn, ind = this.indoor;
    U.uWind.value = damp(U.uWind.value, 0.25 + st * 0.95, 0.6, dt); U.uWet.value = damp(U.uWet.value, Math.min(1, st * 1.15) * (1 - dw * 0.5) * (1 - ind * 0.85), 0.8, dt);
    if (!this.frozen && st > 0.3 && dw < 0.5) { this.nextBolt -= dt * (0.4 + st); if (this.nextBolt <= 0) { this.nextBolt = lerp(CONFIG.weather.lightningMax, CONFIG.weather.lightningMin, st) * (0.6 + this.rnd() * 0.8); this.strike(x, y, z); } }
    this.flashT = Math.max(0, this.flashT - dt); const k = this.reduceFlash ? 0.16 * Math.sin(this.flashT / 0.42 * Math.PI) : this.flashT > 0 ? (this.flashT > 0.3 ? 1 : this.flashT > 0.22 ? 0.25 : this.flashT / 0.22 * 0.8) : 0; const F = k * this.flash; U.uFlash.value = F;
    this.boltT -= dt; this.bolt.visible = this.boltT > 0 && !this.reduceFlash;
    const f = this.fog.color; f.setRGB(lerp(0.017, 0.023, st), lerp(0.028, 0.034, st), lerp(0.036, 0.043, st)); f.lerp(_c.setRGB(0.40, 0.35, 0.33), dw); f.multiplyScalar(this.brightness * (1 - 0.45 * ind)); f.r += F * 0.16; f.g += F * 0.21; f.b += F * 0.25;
    this.fog.near = lerp(0.0068, 0.0105, st) * (1 + this.haze * 1.5) * (1 - ind * 0.55) * (1 - dw * 0.35); this.fog.far = damp(this.fog.far, y - 2, 1.4, dt);
    this.sm.uniforms.uDawn!.value = dw; this.sm.uniforms.uStorm!.value = st; (this.sm.uniforms.uFog!.value as THREE.Color).copy(f); U.uSky.value.setRGB(0.040 + 0.3 * dw + F * 0.4, 0.060 + 0.26 * dw + F * 0.5, 0.088 + 0.26 * dw + F * 0.6);
    this.moon.color.setRGB(lerp(0.62, 1, dw), lerp(0.73, 0.70, dw), lerp(0.86, 0.48, dw)); this.moon.intensity = (lerp(1.75, 1.3, st) + dw * 0.5 + F * 5) * this.brightness; this.hemi.color.setRGB(lerp(0.34, 0.75, dw) + F, lerp(0.43, 0.66, dw) + F, lerp(0.53, 0.7, dw) + F); this.hemi.groundColor.setRGB(lerp(0.09, 0.3, dw), lerp(0.12, 0.25, dw), lerp(0.08, 0.2, dw)); this.hemi.intensity = (1.05 + dw * 0.35 + F * 1.6) * this.brightness * (1 - ind * 0.42);
    // Snap the shadow frustum to texels so edges do not crawl.
    const tx = 88 / (this.moon.shadow.mapSize.x || 1024), dx = lerp(-0.42, -0.25, dw), dz = lerp(-0.757, -0.8, dw), dy = lerp(0.72, 0.45, dw), sx = Math.round((x + dx * 0) / tx) * tx, sz = Math.round((z - 14) / tx) * tx; this.moon.target.position.set(sx, Math.round(y), sz); this.moon.position.set(sx + dx * 90, Math.round(y) + dy * 90, sz + dz * 90);
    const amt = Math.min(1, st * 1.2 + 0.1) * (1 - dw); this.rain.geometry.setDrawRange(0, Math.floor(this.rainMax * amt) * 2); this.rain.visible = amt > 0.02; this.rm.uniforms.uA!.value = 0.10 + st * 0.12; (this.rm.uniforms.uC!.value as THREE.Vector3).copy(cam.position); (this.rm.uniforms.uV!.value as THREE.Vector3).set(vx, vy, vz);
    this.fm.uniforms.uA!.value = damp(this.fm.uniforms.uA!.value as number, this.fireflies, 0.8, dt); this.flies.visible = (this.fm.uniforms.uA!.value as number) > 0.01; (this.fm.uniforms.uC!.value as THREE.Vector3).set(x, y - 1.2, z); void this.sky;
  }
}
const _c = new THREE.Color();
