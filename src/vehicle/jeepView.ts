import * as THREE from 'three';
import { CONFIG } from '../config';
import { clamp, lerp, wrap } from '../core/math';
import { merge, paint, tube } from '../world/propGeometry';
import { U } from '../fx/materials';
import { JEEP, jeepParts, wheel } from './jeepModel';
import { Livery } from './livery';
import { DIRT, grime } from './grime';
import { driverGeometry, NECK } from './driver';
import type { Tumbler } from './tumbler';
import type { Meters } from './meters';

/** `a` is the body colour, `b` the stripes, windscreen frame and wheels. */
export const PAINTS: { id: string; name: string; a: number; b: number }[] = [
  { id: 'park', name: 'Park Jeep', a: 0xe9e4d8, b: 0xd3101a }, { id: 'coral', name: 'Coral Alarm', a: 0xc8452c, b: 0xf0dcc0 }, { id: 'fern', name: 'Fern Green', a: 0x4d8a45, b: 0xe6e2c4 },
  { id: 'harbour', name: 'Harbour Blue', a: 0x2f6f9c, b: 0xe8e4d2 }, { id: 'moon', name: 'Moonbone', a: 0xc9ccc0, b: 0x3a4448 }, { id: 'violet', name: 'Night Violet', a: 0x6a4a94, b: 0xe8d9a8 },
];
export const LIGHTS: { id: string; name: string; c: number }[] = [{ id: 'warm', name: 'Warm Tungsten', c: 0xffd9a0 }, { id: 'amber', name: 'Deep Amber', c: 0xffae4a }, { id: 'ice', name: 'Ice White', c: 0xcfe8ff }, { id: 'mint', name: 'Mint', c: 0xb4ffd0 }];
const V = CONFIG.vehicle, S = V.modelScale;
/** The cabin group pivots at PIVOT above the ground; REST is how far the springs settle under the Jeep's own weight. */
const PIVOT = 0.7, REST = V.gravity / (2 * V.springK), HX = 0.365 * S, HY = 0.865 * S - PIVOT, HZ = -1.82 * S;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const fit = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.scale(S, S, S).translate(0, -PIVOT, 0);
/** Model metres to cabin space. */
const at = (x: number, y: number, z: number): THREE.Vector3 => v3(x * S, y * S - PIVOT, z * S);

export class JeepView {
  readonly root = new THREE.Group(); readonly cabin = new THREE.Group(); readonly eye = new THREE.Object3D(); readonly spot: THREE.SpotLight;
  private chassis = new THREE.Group(); private wheels: THREE.Group[] = []; private panels: THREE.Mesh[] = []; private glass: THREE.Mesh; private driver = new THREE.Group(); private head = new THREE.Group(); private antenna = new THREE.Group(); private tMat: THREE.MeshStandardMaterial;
  /** Mud carried from run to run, and springs for the body, antenna and driver: [value, velocity]. */ private dirt = 0.5; clean = false; private sPitch = [0, 0]; private sRoll = [0, 0]; private sHeave = [0, 0]; private sWhip = [0, 0]; private ride = [0, 0, 0, 0]; private interior = new THREE.Group(); private steering = new THREE.Group(); private steer = 0;
  private flares: THREE.Mesh[] = []; private cones: THREE.Mesh; private shield: THREE.Mesh; private lens: THREE.MeshBasicMaterial; private pMat: THREE.MeshStandardMaterial; private rimMat: THREE.MeshStandardMaterial; private mMat: THREE.MeshStandardMaterial; private livery = new Livery(); private paintA = PAINTS[0]!.a;
  private crackCv: HTMLCanvasElement; private crackTex: THREE.CanvasTexture; private gMat: THREE.ShaderMaterial; private dashCv: HTMLCanvasElement; private dashTex: THREE.CanvasTexture; private dashT = 0; readonly mirror: THREE.Mesh; readonly mirrorCam: THREE.PerspectiveCamera; readonly mirrorRT: THREE.WebGLRenderTarget;
  private stage = -1; private crackSeed = 1; cabinView = false; onPanelLost: ((p: THREE.Vector3, color: number) => void) | null = null;
  headlight = 1; units: 'metric' | 'imperial' = 'metric';
  constructor() {
    const J = jeepParts(), std = (c: number, r: number, m: number, vc = false) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m, vertexColors: vc });
    this.pMat = grime(std(0xffffff, 0.34, 0.05), 'body', { gloss: 1, scratch: 0.8 }); this.pMat.map = this.livery.tex; this.rimMat = grime(std(PAINTS[0]!.b, 0.38, 0.25), 'wheel', { gloss: 0.5, scratch: 0.6 }); this.tMat = grime(std(0xffffff, 0.62, 0.1, true), 'body', { gloss: 0.35, scratch: 0.4 }); this.mMat = std(0xffffff, 0.55, 0.1, true); const tyreM = grime(std(0xffffff, 0.88, 0, true), 'wheel', { gloss: 0.15, scratch: 0 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D, sh = true) => { const q = new THREE.Mesh(g, m); q.castShadow = sh; q.receiveShadow = sh; p.add(q); return q; };
    this.root.add(this.chassis); this.chassis.position.y = REST - V.wheelRadius; this.chassis.add(this.cabin); this.cabin.position.y = PIVOT;
    add(fit(J.body), this.pMat, this.cabin); add(fit(J.frame), this.pMat, this.cabin); add(fit(J.trim), this.tMat, this.cabin);
    // Parts that tear off, in the order they go: doors and soft-top frame first, then the bonnet.
    this.panels = [add(fit(J.doors[0]), this.pMat, this.cabin), add(fit(J.doors[1]), this.pMat, this.cabin), add(fit(J.top), this.tMat, this.cabin), add(fit(J.hood), this.pMat, this.cabin)]; add(fit(J.tail), this.pMat, this.cabin);
    const w = wheel(), W = [w.tyre, w.rim, w.dark].map((g) => g.scale(S, S, S)) as [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry], tyres = (p: THREE.Object3D) => { add(W[0], tyreM, p); add(W[1], this.rimMat, p); add(W[2], this.mMat, p, false); };
    for (const z of [JEEP.frontZ, JEEP.rearZ]) for (const sx of [-1, 1]) { const g = new THREE.Group(), sp = new THREE.Group(), face = new THREE.Group(); g.position.set(sx * JEEP.wheelX * S, JEEP.wheelR * S, z * S); if (sx < 0) face.rotation.y = Math.PI; tyres(face); sp.add(face); g.add(sp); g.rotation.order = 'YXZ'; this.chassis.add(g); this.wheels.push(g); }
    const spare = new THREE.Group(); tyres(spare); spare.position.copy(at(J.spare.at.x, J.spare.at.y, J.spare.at.z)); spare.rotation.y = -Math.PI / 2; this.cabin.add(spare);
    // Lamps, number plate and steering wheel.
    this.lens = new THREE.MeshBasicMaterial({ color: 0xffe2b0 }); add(fit(J.heads), this.lens, this.cabin, false); const fog = std(0xdfe5ea, 0.18, 0.35); fog.emissive.set(0x3a3f44); add(fit(J.fogs), fog, this.cabin, false);
    const red = std(0x9c1210, 0.4, 0); red.emissive.set(0x6a0804); add(fit(J.tails), red, this.cabin, false);
    const plateM = std(0xffffff, 0.5, 0); plateM.map = this.livery.plate; const plate = add(new THREE.PlaneGeometry(0.31 * S, 0.155 * S), plateM, this.cabin, false); plate.position.copy(at(0.5, 0.52, -2.045)); plate.rotation.y = Math.PI;
    const sw: THREE.BufferGeometry[] = [paint(new THREE.TorusGeometry(0.165, 0.014, 7, 26), 0x17191a), paint(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 12).rotateX(Math.PI / 2), 0x24282a)]; for (const a of [0, 2.1, 4.2]) sw.push(paint(tube([v3(0, 0, 0), v3(Math.sin(a + Math.PI) * 0.16, Math.cos(a + Math.PI) * 0.16, 0)], [0.012, 0.01], 5), 0x24282a));
    add(merge(sw).scale(S, S, S), this.mMat, this.steering); const col = new THREE.Group(); col.position.copy(at(-0.34, 1.06, -0.02)); col.rotation.x = -0.45; col.add(this.steering); this.cabin.add(col);
    // Radio whip on the rear corner; it sways with the body.
    this.antenna.position.copy(at(0.7, 1.1, 1.62)); add(merge([paint(tube([v3(0, 0, 0), v3(0, 0.1, 0)], [0.012, 0.01], 6), 0x202426), paint(tube([v3(0, 0.1, 0), v3(0, 0.7, 0.02), v3(0, 1.25, 0.07)], [0.005, 0.0035, 0.002], 4), 0x2a2e30)]).scale(S, S, S), this.mMat, this.antenna); this.cabin.add(this.antenna);
    // Flares ride in a rack on the roll bar.
    const fm = new THREE.MeshStandardMaterial({ color: 0xd8321e, emissive: 0x5a0d06, roughness: 0.5 }); for (let i = 0; i < 6; i++) { const f = add(new THREE.CylinderGeometry(0.04, 0.04, 0.36, 8), fm, this.cabin); f.position.copy(at((i % 3 - 1) * 0.09, 1.24 + (i > 2 ? 0.07 : 0), 1.0)); f.rotation.x = 1.2; this.flares.push(f); }
    // One spotlight and soft visible cones.
    this.spot = new THREE.SpotLight(0xffd9a0, 900, 95, 0.55, 0.9, 1.0); this.spot.position.set(0, 2.86, -2.9); this.spot.target.position.set(0, -1.04, -27.2); this.cabin.add(this.spot, this.spot.target);
    const coneG = merge([-1, 1].map((sx) => { const g = new THREE.CylinderGeometry(0.16, 2.3, 15, 18, 1, true).translate(0, -7.5, 0).rotateX(Math.PI / 2 + Math.PI).translate(0, 0, 0); g.rotateX(-0.09); g.rotateY(-sx * 0.05); g.translate(sx * HX, HY, HZ); g.deleteAttribute('uv'); return g; }));
    this.cones = new THREE.Mesh(coneG, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color(0xffd9a0) }, uK: { value: 0.06 } },
      vertexShader: `varying float vL; varying vec3 vN, vP; void main(){ vL = clamp((-position.z-2.55)/15.0,0.0,1.0); vN = normalMatrix*normal; vec4 mv = modelViewMatrix*vec4(position,1.0); vP = mv.xyz; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uC; uniform float uK; varying float vL; varying vec3 vN, vP; void main(){ float f = abs(dot(normalize(vN),normalize(vP))); gl_FragColor = vec4(uC*uK*pow(1.0-vL,2.2)*f*f*smoothstep(0.0,2.5,-vP.z),1.0); }` })); this.cones.renderOrder = 6; this.cabin.add(this.cones);
    // Shock Plating: charged bands clamped round the tyres and the roll bar. Never a bubble.
    const bands: THREE.BufferGeometry[] = []; for (const z of [JEEP.frontZ, JEEP.rearZ]) for (const sx of [-1, 1]) for (const o of [-0.09, 0.09]) bands.push(new THREE.CylinderGeometry(0.42, 0.42, 0.06, 32, 1, true).rotateZ(Math.PI / 2).translate(sx * (JEEP.wheelX + o), JEEP.wheelR, z));
    for (const z of [0.66, 1.0]) bands.push(new THREE.BoxGeometry(1.44, 0.14, 0.07).translate(0, 1.72, z));
    this.shield = new THREE.Mesh(merge(bands.map((g) => paint(g.toNonIndexed(), 0xffffff))).scale(S, S, S), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime }, vertexShader: `varying vec3 vO; void main(){ vO=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `uniform float uTime; varying vec3 vO; void main(){ float a=vO.x+vO.y*1.3+vO.z; float d=step(0.28,fract(a*2.4+uTime*0.8)); float s=0.6+0.4*sin(a*4.0-uTime*7.0); gl_FragColor=vec4(vec3(0.95,0.42,2.1)*d*s,1.0); }` })); this.shield.visible = false; this.shield.renderOrder = 7; this.chassis.add(this.shield);
    // Glass with a live crack canvas shared by both cameras.
    this.crackCv = document.createElement('canvas'); this.crackCv.width = 1024; this.crackCv.height = 512; this.crackTex = new THREE.CanvasTexture(this.crackCv); this.crackTex.colorSpace = THREE.NoColorSpace; this.crackTex.anisotropy = 4;
    this.gMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uMap: { value: this.crackTex }, uTime: U.uTime, uNoise: U.uNoise, uWet: U.uWet, uSky: U.uSky, uIn: { value: 0 }, uSpeed: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying vec3 vN,vP; void main(){ vUv=uv; vN=normalMatrix*normal; vec4 m=modelViewMatrix*vec4(position,1.0); vP=m.xyz; gl_Position=projectionMatrix*m; }`,
      fragmentShader: `uniform sampler2D uMap,uNoise; uniform float uTime,uWet,uIn,uSpeed; uniform vec3 uSky; varying vec2 vUv; varying vec3 vN,vP;
      float drops(vec2 p,float sc,float sp){ p*=sc; p.y+=uTime*sp; vec2 i=floor(p); vec2 f=fract(p)-0.5; vec4 n=texture2D(uNoise,(i+0.5)/61.0); vec2 o=(n.ab-0.5)*0.6; float r=0.05+0.17*n.b; float d=length((f-o)*vec2(1.0,0.75)); return smoothstep(r,r*0.45,d)*step(1.0-uWet*0.75,n.a); }
      void main(){ vec4 c=texture2D(uMap,vUv); float f=pow(1.0-abs(dot(normalize(vN),normalize(vP))),3.0);
        vec3 col=uSky*(0.6+2.0*f); float a=0.07+0.34*f*(1.0-0.75*uIn);
        float d=drops(vUv*vec2(2.0,1.0),16.0,0.05)+drops(vUv*vec2(2.0,1.0)+0.37,27.0,0.25+uSpeed*0.05)*0.8; float st=smoothstep(0.62,0.9,texture2D(uNoise,vec2(vUv.x*7.0,vUv.y*0.6+uTime*(0.12+uSpeed*0.01))).b)*uWet;
        col=mix(col,uSky*2.6+0.05,clamp(d,0.0,1.0)); a=max(a,d*0.42)+st*0.07; 
        col=mix(col,vec3(0.75,0.88,0.9),c.r); a=max(a,c.r*(uIn>0.5?0.8:0.95)); a=max(a,c.g*0.5); col=mix(col,vec3(0.5,0.62,0.63),c.g*0.6*(1.0-c.r));
        gl_FragColor=vec4(col,a); }` });
    this.glass = add(fit(J.glass), this.gMat, this.cabin, false); this.glass.renderOrder = 8;
    this.buildDriver(); this.dashCv = document.createElement('canvas'); this.dashCv.width = 512; this.dashCv.height = 160; this.dashTex = new THREE.CanvasTexture(this.dashCv); this.dashTex.colorSpace = THREE.SRGBColorSpace;
    this.mirrorRT = new THREE.WebGLRenderTarget(CONFIG.camera.mirrorW, CONFIG.camera.mirrorH, { type: THREE.HalfFloatType }); this.mirrorCam = new THREE.PerspectiveCamera(48, CONFIG.camera.mirrorW / CONFIG.camera.mirrorH, 0.5, 160);
    const mm = new THREE.MeshBasicMaterial({ map: this.mirrorRT.texture, color: new THREE.Color(1.5, 1.5, 1.5) }), mg = new THREE.PlaneGeometry(0.34 * S, 0.11 * S); const uv = mg.attributes.uv!; for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); this.mirror = new THREE.Mesh(mg, mm); this.mirror.position.copy(at(-0.1, 1.585, -0.2)); this.mirror.rotation.y = -0.25;
    this.buildInterior(); this.eye.position.copy(at(...JEEP.eye)); this.cabin.add(this.eye); this.setPaint(0, 0); this.resetCracks();
  }
  private buildDriver(): void {
    const G = driverGeometry(), m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }), mk = (g: THREE.BufferGeometry) => { const q = new THREE.Mesh(g.scale(S, S, S), m); q.castShadow = q.receiveShadow = true; return q; };
    // Pivots at the hips, so the torso can lean; the head turns on the neck.
    const hip = 0.86; this.driver.position.copy(at(-0.34, hip, 0.36)); const b = mk(G.body.translate(0, -hip, -0.36)); this.head.position.set(NECK[0] * S, (NECK[1] - hip) * S, (NECK[2] - 0.36) * S); this.head.add(mk(G.head)); this.driver.add(b, this.head); this.cabin.add(this.driver);
  }
  private buildInterior(): void {
    const I = this.interior, d = new THREE.Mesh(new THREE.PlaneGeometry(0.4 * S, 0.125 * S), new THREE.MeshBasicMaterial({ map: this.dashTex })); d.position.copy(at(-0.34, 1.205, -0.235)); d.rotation.x = -0.35;
    const back = new THREE.Mesh(merge([paint(new THREE.BoxGeometry(0.43 * S, 0.15 * S, 0.03), 0x17191a)]), this.mMat); back.position.copy(at(-0.34, 1.203, -0.25)); back.rotation.x = -0.35;
    const shell = new THREE.Mesh(merge([paint(new THREE.BoxGeometry(0.36 * S, 0.13 * S, 0.03), 0x17191a)]), this.mMat); shell.position.set(0, 0, -0.02); this.mirror.add(shell); I.add(d, back, this.mirror); I.visible = false; this.cabin.add(I);
  }
  setPaint(p: number, l: number): void { const a = PAINTS[p] ?? PAINTS[0]!, c = LIGHTS[l] ?? LIGHTS[0]!; this.paintA = a.a; this.livery.draw(a.a, a.b); this.rimMat.color.set(a.b); this.spot.color.set(c.c); this.lens.color.set(c.c).multiplyScalar(2.4); ((this.cones.material as THREE.ShaderMaterial).uniforms.uC!.value as THREE.Color).set(c.c); }
  setCabinView(on: boolean): void { this.cabinView = on; this.interior.visible = on; this.driver.visible = !on; this.gMat.uniforms.uIn!.value = on ? 1 : 0; this.cones.visible = !on; }
  resetCracks(): void { const g = this.crackCv.getContext('2d')!; g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 512); this.crackTex.needsUpdate = true; this.stage = -1; this.panels.forEach((p) => (p.visible = true)); this.glass.visible = true; }
  /** Draws a fracture where the hit landed. `angle` is relative to the nose, positive left. */
  crack(angle: number, power: number): void {
    // Only the windscreen is glass: hits from the side crack its near edge, hits from behind leave it alone.
    angle = wrap(angle); if (Math.abs(angle) > 2.35) return; angle = clamp(angle, -0.95, 0.95);
    const a = angle, g = this.crackCv.getContext('2d')!, x0 = (a / (Math.PI * 2) + 0.5) * 1024; let s = this.crackSeed = (this.crackSeed * 16807) % 2147483647; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    // UV.x follows the hit angle; negative local X is left.
    const cx = x0 + (r() - 0.5) * 60, cy = 512 - (0.445 + 0.24 * r()) * 512, n = 6 + Math.floor(power * 7), len = 45 + power * 130; g.lineCap = 'round';
    g.fillStyle = 'rgba(0,150,0,0.55)'; g.beginPath(); g.arc(cx, cy, 10 + power * 16, 0, 7); g.fill();
    for (let i = 0; i < n; i++) { let ang = i / n * 6.283 + r() * 0.5, x = cx, y = cy; const L = len * (0.4 + r() * 0.8), k = 5 + Math.floor(r() * 4);
      for (let q = 0; q < k; q++) { const nx = x + Math.cos(ang) * L / k, ny = y + Math.sin(ang) * L / k * 0.8; g.strokeStyle = `rgba(255,60,0,${0.95 - q / k * 0.5})`; g.lineWidth = 2.6 * (1 - q / k) + 0.7; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); if (r() < 0.45) { g.lineWidth = 0.9; g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + Math.cos(ang + 1.1) * 24 * r(), ny + Math.sin(ang + 1.1) * 24 * r()); g.stroke(); } x = nx; y = ny; ang += (r() - 0.5) * 0.7; } }
    for (let q = 1; q < 3 + power * 2; q++) { g.strokeStyle = 'rgba(230,50,0,0.5)'; g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= n; i++) { const an = i / n * 6.283, rr = q * (12 + power * 9) * (0.8 + r() * 0.4); g.lineTo(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr * 0.8); } g.stroke(); }
    this.crackTex.needsUpdate = true;
  }
  applyStage(m: Meters): void {
    const st = m.stage; if (st === this.stage) return; const prev = this.stage; this.stage = st;
    this.glass.visible = st < 4; const lose = st >= 4 ? 4 : st >= 3 ? 3 : 0;
    this.panels.forEach((p, i) => { const on = i >= lose; if (p.visible && !on && prev >= 0) { p.geometry.computeBoundingSphere(); this.onPanelLost?.(p.localToWorld(p.geometry.boundingSphere!.center.clone()), i === 2 ? 0x17191a : this.paintA); } p.visible = on; });
    if (st >= 1 && prev < 1) this.crack(0.15, 0.3); if (st >= 2 && prev < 2) { this.crack(-0.7, 0.8); this.crack(0.8, 0.6); } if (st >= 3 && prev < 3) { this.crack(0.3, 1); this.crack(-0.9, 1); this.crack(0.9, 0.9); }
  }
  update(t: Tumbler, k: number, dt: number, wet: number, flares: number): void {
    const a = t.prev, b = t.cur, R = this.root, m = t.meters; R.position.set(lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));
    R.rotation.set(0, a.yaw + wrap(b.yaw - a.yaw) * k, lerp(a.roll, b.roll, k), 'YXZ');
    // The whole Jeep follows the slope; the body also squats, dives and leans on its springs.
    const sw = lerp(a.swing, b.swing, k); this.chassis.rotation.x = lerp(a.pitch, b.pitch, k); this.springs(t, sw, dt);
    this.steer += (clamp(t.steerNow * (0.45 - Math.min(0.27, Math.abs(t.speed) * 0.014)), -0.45, 0.45) - this.steer) * Math.min(1, dt * 12); this.steering.rotation.z = this.steer * 4;
    const hp = [m.left, m.right], turn = V.wheelRadius / (JEEP.wheelR * S), spin = [lerp(a.spinL, b.spinL, k) * turn, lerp(a.spinR, b.spinR, k) * turn];
    this.wheels.forEach((w, i) => { const s = i % 2, q = spin[s]!, h = hp[s]!, bad = clamp((50 - h) / 50, 0, 1); w.children[0]!.rotation.x = -q; w.rotation.z = Math.sin(q) * 0.1 * bad + (h <= 0 ? (s ? 0.16 : -0.16) : 0); w.rotation.y = (i < 2 ? this.steer : 0) + Math.cos(q) * 0.07 * bad; w.position.y = JEEP.wheelR * S + clamp((s ? lerp(a.cr, b.cr, k) : lerp(a.cl, b.cl, k)) - REST, -0.1, 0.12) + this.ride[i]!; });
    this.flares.forEach((f, i) => (f.visible = i < flares)); this.shield.visible = m.shield; this.applyStage(m);
    this.gMat.uniforms.uSpeed!.value = Math.abs(t.speed); (this.cones.material as THREE.ShaderMaterial).uniforms.uK!.value = (0.010 + wet * 0.012) * this.headlight; this.spot.intensity = 900 * this.headlight;
    const soot = 0.55 + 0.45 * m.cabin / 100; this.pMat.roughness = 0.34 + (1 - m.cabin / 100) * 0.45; this.pMat.color.setScalar(0.76 * (0.6 + 0.4 * soot)); this.tMat.color.setScalar(0.7 + 0.3 * soot); this.mMat.color.setScalar(0.7 + 0.3 * soot);
    if (this.cabinView) { this.dashT -= dt; if (this.dashT <= 0) { this.dashT = 0.08; this.drawDash(t); } }
  }
  /** Body motion on soft springs. Purely visual: the simulation never reads any of it. */
  private springs(t: Tumbler, sw: number, dt: number): void {
    const h = Math.min(dt, 0.05), sp = Math.abs(t.speed), g = t.airborne ? 0 : 1, soft = this.cabinView ? 0.5 : 1, go = (q: number[], to: number, k: number, c: number): number => { for (let i = 0; i < 2; i++) { q[1]! += ((to - q[0]!) * k - q[1]! * c) * h / 2; q[0]! += q[1]! * h / 2; } return q[0]!; };
    // Each wheel finds its own ruts and stones along the ground it covers.
    const c = t.cur, fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), n = (x: number, z: number) => Math.sin(x * 2.1 + z * 1.3) * 0.5 + Math.sin(x * 1.1 - z * 2.9 + 1.7) * 0.32 + Math.sin(x * 5.3 + z * 4.1) * 0.18, amp = 0.052 * g * Math.min(1, sp / 7) * (t.surface === 'dirt' || t.surface === 'mud' ? 1 : 0.45);
    for (let i = 0; i < 4; i++) { const q = (i < 2 ? JEEP.frontZ : JEEP.rearZ) * S, s = (i % 2 ? 1 : -1) * JEEP.wheelX * S, x = c.x - fx * q - fz * s, z = c.z - fz * q + fx * s; this.ride[i]! += (n(x, z) * amp - this.ride[i]!) * Math.min(1, h * 32); }
    const [a, b, d, e] = this.ride as [number, number, number, number], p = go(this.sPitch, clamp(-sw * 0.24, -0.075, 0.075) + (a + b - d - e) * 0.10, 95, 8.5), r = go(this.sRoll, clamp(t.yawRate * t.speed * 0.0027, -0.085, 0.085) + (b + e - a - d) * 0.12, 85, 7.5), y = go(this.sHeave, (a + b + d + e) * 0.2, 120, 9);
    this.cabin.rotation.x = clamp(p, -0.1, 0.1) * soft; this.cabin.rotation.z = clamp(r, -0.11, 0.11) * soft; this.cabin.position.y = PIVOT + clamp(y, -0.06, 0.06) * soft;
    this.antenna.rotation.x = clamp(go(this.sWhip, -sw * 0.5 + sp * 0.009 + this.sPitch[1]! * 0.2, 140, 3.2), -0.6, 0.6); this.antenna.rotation.z = clamp(-this.sRoll[1]! * 0.35, -0.4, 0.4);
    // The driver braces against the lean and looks where the Jeep is going.
    this.driver.rotation.z = clamp(-r * 1.3, -0.14, 0.14); this.driver.rotation.x = clamp(p * 0.9, -0.08, 0.1); this.head.rotation.set(clamp(-p * 1.2, -0.1, 0.1), clamp(this.steer * 1.25, -0.6, 0.6), clamp(-r * 0.8, -0.1, 0.1), 'YXZ');
    if (g && sp > 1) this.dirt = clamp(this.dirt + h * sp / 15 * (t.surface === 'mud' ? 0.09 : t.surface === 'water' ? -0.12 : 0.0022), 0.22, 1); DIRT.value += ((this.clean ? 0.12 : this.dirt) - DIRT.value) * Math.min(1, h * 6);
  }
  placeMirrorCam(): void { this.cabin.updateWorldMatrix(true, false); this.mirrorCam.position.copy(at(0, 1.6, 2.1)).applyMatrix4(this.cabin.matrixWorld); const q = this.root.rotation.y; this.mirrorCam.rotation.set(-0.06, q + Math.PI, 0, 'YXZ'); this.mirrorCam.updateMatrixWorld(); }
  private drawDash(t: Tumbler): void {
    const g = this.dashCv.getContext('2d')!, m = t.meters; g.fillStyle = '#101a17'; g.fillRect(0, 0, 512, 160);
    const dial = (x: number, r: number, v: number, label: string, txt: string, c: string) => { g.lineWidth = 9; g.strokeStyle = '#2c3d35'; g.beginPath(); g.arc(x, 88, r, 2.36, 7.07); g.stroke(); g.strokeStyle = c; g.beginPath(); g.arc(x, 88, r, 2.36, 2.36 + 4.71 * clamp(v, 0.001, 1)); g.stroke(); const an = 2.36 + 4.71 * clamp(v, 0, 1); g.strokeStyle = '#f2e6c4'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 88); g.lineTo(x + Math.cos(an) * (r - 8), 88 + Math.sin(an) * (r - 8)); g.stroke(); g.fillStyle = '#ffd58a'; g.textAlign = 'center'; g.font = 'bold 24px monospace'; g.fillText(txt, x, 126); g.font = '13px monospace'; g.fillStyle = '#9fb0a0'; g.fillText(label, x, 148); };
    const sp = Math.max(0, Math.abs(t.speed)) * (this.units === 'metric' ? 3.6 : 2.237); dial(256, 58, Math.abs(t.speed) / 32, this.units === 'metric' ? 'KM/H' : 'MPH', sp.toFixed(0), t.boosting ? '#6fc8ff' : '#ffae3c'); dial(116, 44, m.charge / 100, 'CHARGE', m.charge.toFixed(0), '#5fb4ff'); dial(396, 44, m.cabin / 100, 'CABIN', m.cabin.toFixed(0), m.cabin < 35 ? '#ff5a3c' : '#7fd39a');
    for (const [x, v, l] of [[24, m.left, 'L'], [488, m.right, 'R']] as const) { g.fillStyle = '#2c3d35'; g.fillRect(x - 10, 24, 20, 104); g.fillStyle = v < 50 ? '#ff5a3c' : '#e8b34a'; g.fillRect(x - 10, 24 + 104 * (1 - v / 100), 20, 104 * v / 100); g.fillStyle = '#9fb0a0'; g.font = 'bold 15px monospace'; g.fillText(l, x, 148); }
    this.dashTex.needsUpdate = true;
  }
}
