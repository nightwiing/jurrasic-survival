import * as THREE from 'three';
import { CONFIG, type QualityId } from '../config';
import { AudioEngine, type AudioScene } from '../audio/audio';
import { BeaconViews, CreatureViews, HazardViews, PickupViews } from '../fx/entityViews';
import { U } from '../fx/materials';
import { Particles } from '../fx/particles';
import { Weather } from '../fx/sky';
import { PICKUP_INFO } from '../pickups/pickups';
import type { PickupType } from '../world/level';
import { Autopilot } from '../vehicle/autopilot';
import type { DriveInput } from '../vehicle/tumbler';
import { JeepView } from '../vehicle/jeepView';
import { WorldView } from '../world/worldView';
import { CameraRig } from './cameraRig';
import { Bus } from './events';
import { Input } from './input';
import { clamp, damp, fwdX, fwdZ, lerp, wrap } from './math';
import { Renderer } from './renderer';
import type { Settings } from './save';
import { Sim, type SimOptions } from './sim';

export type Shot = 'play' | 'title' | 'garage' | 'intro' | 'depart' | 'missed';
const STORM: Record<string, [number, number]> = { garage: [0.3, 0.3], forest: [0.22, 0.45], valley: [0.45, 0.7], bamboo: [0.5, 0.55], ridge: [0.8, 1], dock: [0.8, 0.2] };
/** Presentation: owns the renderer, every view, the cameras and the fixed-step loop. Knows nothing about menus. */
export class Game {
  readonly R: Renderer; readonly scene = new THREE.Scene(); readonly bus = new Bus(); readonly weather = new Weather(this.bus); readonly P: Particles; readonly car = new JeepView(); readonly cam = new CameraRig(); readonly input = new Input(); readonly audio = new AudioEngine(this.bus); readonly creatures = new CreatureViews(); readonly pick = new PickupViews(); readonly haz = new HazardViews(); readonly beacons = new BeaconViews(); readonly ap = new Autopilot();
  W!: WorldView; sim!: Sim; shot: Shot = 'title'; running = false; autopilot = false; settings: Settings; fade = 0; fadeTo = 1; hurt = 0; slow = 0; private slowCd = 0; private acc = 0; private mirrorT = 0; private shotT = 0; private rumble = 0; private swing = 0; private fxT = 0; private birdT = 4; private ambushT = 0; private lastPack = 0; private breathT = 0; private dropT = 0; private inp: DriveInput = { throttle: 0, steer: 0, boost: false, handbrake: false }; private ferryZ = 0; private shake = new THREE.Vector3();
  /** Travels just ahead of the rex so its head and teeth always read against the dark. */
  private key = new THREE.PointLight(0xffc49a, 0, 17, 1.2);
  timescale = 1; onStep: ((dt: number) => void) | null = null;
  private A: AudioScene = { speed: 0, load: 0, boost: false, surface: 'dirt', airborne: false, cabin: 100, storm: 0, dawn: 0, indoor: 0, predator: 999, zone: 'garage', rexState: '', rexDist: 999, rexX: 0, rexY: 0, rexZ: 0, run: false, tension: 0, ambush: false, slow: 0, drone: false, wheels: 100, water: false };
  constructor(parent: HTMLElement, settings: Settings) {
    this.settings = settings; this.R = new Renderer(parent); const Q = CONFIG.quality[settings.quality]; this.P = new Particles(CONFIG.quality.high.particles); this.scene.fog = this.weather.fog; this.scene.add(this.car.root, this.weather.group, this.P.group, this.creatures.group, this.pick.group, this.haz.group, this.beacons.group, this.key); this.wire(); this.car.onPanelLost = (p, c) => this.P.debris(p.x, p.y, p.z, 9, c, 0.5, this.sim.car.vx, this.sim.car.vz, 5); void Q;
  }
  applySettings(): void { const s = this.settings, R = this.R; if (R.quality !== s.quality || !this.W) { R.setQuality(s.quality); const Q = CONFIG.quality[s.quality]; this.weather.setQuality(Q); this.P.scale = Q.particles / CONFIG.quality.high.particles; this.W?.setQuality(Q); if (this.W && this.sim) this.fill(); } R.autoScale = s.autoScale; this.pick.bright = s.brightPickups; if (!s.autoScale && R.scale !== 1) { R.scale = 1; R.resize(); } this.P.setHeight(R.h); R.post = { bloom: s.bloom, vignette: s.vignette, grain: s.grain, grade: s.grade, motionBlur: s.motionBlur, brightness: s.brightness }; this.weather.reduceFlash = s.reduceFlash; this.weather.brightness = 0.6 + 0.4 * s.brightness; this.cam.shakeScale = s.shake; this.input.keys = s.keys; this.audio.setVolumes(s); }
  /** Swaps in a new run. The previous level and its GPU data are released. */
  load(o: SimOptions): void {
    const sim = new Sim(o); this.sim = sim; const q = CONFIG.quality[this.settings.quality]; sim.bus.to = this.bus; if (!this.W) { this.W = new WorldView(sim.level, q); this.scene.add(this.W.group); } else this.W.setLevel(sim.level);
    sim.onSmash = (p) => this.W.refresh(p); sim.onLevelReset = () => { this.W.dropAll(); this.W.reviveLamps(); }; sim.director.onLamp = (id) => this.W.killLamp(id); this.resetViews();
  }
  resetViews(): void { this.creatures.reset(); this.P.clear(); this.car.resetCracks(); this.cam.snap(this.sim.car); this.hurt = 0; this.slow = 0; this.timescale = 1; this.acc = 0; this.swing = 0; if (this.W.ferry) { this.W.ferry.position.z = this.sim.level.ferry.z; } const M = this.sim.car.meters; if (M.cabin < 75) { this.car.crack(0.5, (100 - M.cabin) / 120); if (M.cabin < 50) this.car.crack(-0.6, 0.8); } this.fill(); }
  /** Streams everything around the player right now, behind a fade. */
  fill(): void { const c = this.sim.car.cur; for (let i = 0; i < 80 && !this.W.stream(c.x, c.z, 24); i++); }
  setShot(s: Shot): void { this.shot = s; this.shotT = 0; if (s !== 'play') this.car.setCabinView(false); else { this.car.setCabinView(this.cam.mode === 'cabin'); this.cam.snap(this.sim.car); } if (this.W.ferry) this.ferryZ = this.sim.level.ferry.z; }
  toggleCamera(): void { this.cam.mode = this.cam.mode === 'chase' ? 'cabin' : 'chase'; this.car.setCabinView(this.cam.mode === 'cabin'); this.cam.snap(this.sim.car); }
  private near(x: number, z: number): number { return Math.hypot(x - this.sim.car.cur.x, z - this.sim.car.cur.z); }
  private wire(): void {
    const b = this.bus, P = this.P;
    b.on('damage', (e) => { const p = clamp(e.amount / 35, 0.1, 1); if (this.sim.car.meters.cabin > 0) this.car.crack(e.angle, p); this.cam.shake(0.25 + p * 0.6); this.hurt = Math.max(this.hurt, 0.35 + p * 0.65); P.spark(e.x, e.y, e.z, 6 + p * 16); P.debris(e.x, e.y, e.z, 3 + p * 9, e.kind === 'crash' || e.kind === 'tree' ? 0x5a4a35 : 0x9fb8b4, 0.35, this.sim.car.vx, this.sim.car.vz); this.pad(0.3 + p * 0.7, 120 + p * 220); });
    b.on('shieldBreak', (e) => { P.burst(e.x, e.y, e.z, 0xa566ff, 40); this.cam.shake(0.4); });
    b.on('footstep', (e) => { const d = this.near(e.x, e.z); if (e.species === 'raptor' || e.species === 'ornithopod') return; const far = e.species === 'rexfar', k = far ? 0.8 : clamp(1 - d / 70, 0, 1) ** 1.6; this.cam.shake(k * e.weight * 0.3); this.swing = Math.max(this.swing, k * e.weight); if (!far && d < 75) { if (this.sim.level.height(e.x, e.z) < -0.1) P.splash(e.x, 0.05, e.z, 0, 0, 9, 1.3); else P.dust(e.x, e.y + 0.1, e.z, 0, 0, 5, 0.9); } if (k > 0.5) this.pad(k * 0.25, 60); });
    b.on('treeBreak', (e) => { const big = clamp(e.h / 8, 0, 1); P.debris(e.x, e.y, e.z, 5 + big * 14, 0x5c4730, 0.55, 0, 0, 4 + big * 3); P.dust(e.x, e.y, e.z, 0, 0, 6 + big * 8, 1.1); if (e.h > 3) { P.leaf(e.x, e.y + 4, e.z, 16); if (this.near(e.x, e.z) < 80) P.flock(e.x, e.y + 8, e.z, 7); } this.cam.shake(big * 0.35 * clamp(1 - this.near(e.x, e.z) / 50, 0, 1)); });
    b.on('call', (e) => { if (e.species === 'rex' && (e.kind === 'roar' || e.kind === 'distant')) { P.flock(e.x, e.y + 8, e.z, 10); if (e.kind === 'roar') { this.rumble = clamp(1.2 - this.near(e.x, e.z) / 70, 0.1, 0.8); this.pad(this.rumble, 700); } } });
    b.on('splash', (e) => P.splash(e.x, 0.1, e.z, this.sim.car.vx, this.sim.car.vz, 10 * e.size + 4, 0.8 + e.size * 0.5)); b.on('spark', (e) => P.electric(e.x, e.y, e.z, 7)); b.on('wood', (e) => { P.debris(e.x, e.y, e.z, 3, 0x6b543a, 0.4); P.dust(e.x, e.y, e.z, 0, 0, 2, 0.5); });
    b.on('land', (e) => { this.cam.shake(clamp(e.speed / 26, 0, 0.45)); const c = this.sim.car.cur; P.dust(c.x, c.y - 1.2, c.z, 0, 0, Math.min(10, e.speed), 0.7); }); b.on('pickup', (e) => P.burst(e.x, e.y, e.z, e.wasted ? 0x667066 : PICKUP_INFO[e.type as PickupType].color, e.wasted ? 6 : 18)); b.on('lampOut', (e) => P.spark(e.x, e.y, e.z, 14)); b.on('checkpoint', () => { const c = this.sim.car.cur; P.burst(c.x, c.y + 1, c.z, 0xffb050, 26); });
    b.on('lightning', (e) => { if (e.strike) { for (let i = 0; i < 18; i++) P.flame(e.x, this.sim.level.height(e.x, e.z) + 1 + i * 0.3, e.z); this.cam.shake(0.45); } }); b.on('slowmo', () => { if (this.slowCd <= 0) { this.slowCd = CONFIG.camera.slowmoCooldown; this.slow = CONFIG.camera.slowmoTime; } });
  }
  private pad(k: number, ms: number): void { if (this.input.device !== 'gamepad' || this.settings.shake <= 0) return; const g = navigator.getGamepads?.().find((q) => q?.connected); g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp(k * this.settings.shake, 0, 1), weakMagnitude: clamp(k * 0.6 * this.settings.shake, 0, 1) }).catch(() => undefined); }
  private assist(D: DriveInput): DriveInput { const I = this.inp, a = this.settings.assist; I.throttle = D.throttle; I.boost = D.boost; I.handbrake = D.handbrake; I.steer = D.steer; if (a > 0 && !D.handbrake && D.throttle > 0) { const c = this.sim.car.cur, L = this.sim.level, u = -c.z, look = 7 + this.sim.car.speed * 0.5, l = L.nearestLane(c.x, u + look), tx = L.laneX(l, u + look), e = wrap(Math.atan2(-(tx - c.x), look) - c.yaw); I.steer = clamp(D.steer + clamp(e * 1.7, -1, 1) * a * (1 - Math.abs(D.steer) * 0.7), -1, 1); } return I; }
  /** One rendered frame. `dt` is real time. */
  frame(dt: number): void {
    const S = this.sim, st = CONFIG.sim.step; this.input.poll(dt); this.slowCd -= dt; if (this.slow > 0) this.slow -= dt; this.timescale = damp(this.timescale, this.slow > 0 ? CONFIG.camera.slowmoScale : 1, 14, dt); const sdt = this.running ? dt * this.timescale : 0;
    if (this.running) { this.acc = Math.min(this.acc + sdt, st * CONFIG.sim.maxStepsPerFrame); while (this.acc >= st) { this.acc -= st; S.step(st, this.autopilot || this.shot === 'title' ? this.ap.drive(st, S) : this.assist(this.input.drive)); this.onStep?.(st); } S.level.unloadFar(S.car.cur.x, S.car.cur.z, CONFIG.quality[this.settings.quality].view + 60, this.W.drop); }
    this.present(dt, this.running ? this.acc / st : 1, this.running ? sdt : this.shot === 'play' ? 0 : dt);
  }
  private present(dt: number, k: number, vdt: number): void {
    const S = this.sim, t = S.car, c = t.cur, V = this.car, L = S.level, Q = CONFIG.quality[this.settings.quality]; this.shotT += dt; this.W.stream(c.x, c.z, 2.5); this.fade = damp(this.fade, this.fadeTo, 7, dt); this.hurt = Math.max(0, this.hurt - dt * 1.5); this.rumble = Math.max(0, this.rumble - dt * 0.55); this.swing = Math.max(0, this.swing - dt * 0.35);
    V.headlight = this.shot === 'title' ? 0.4 : this.shot === 'garage' ? 0.3 : this.shot === 'depart' ? 0.05 : 1; V.clean = this.shot === 'garage'; V.update(t, k, vdt, U.uWet.value, S.flares); this.cam.setRumble(this.rumble * 0.5); this.cam.behind = this.shot === 'play' && this.input.held('behind'); this.cam.update(dt, t, V, L, this.R.aspect); if (this.shot !== 'play') this.cine(dt); this.sky(dt);
    if (vdt > 0 || !this.running) { this.creatures.update(S, k, vdt, Math.min(Q.view, 170)); } this.pick.group.visible = this.shot === 'play'; if (this.pick.group.visible) this.pick.update(S, U.uTime.value); this.haz.update(S, k, this.P, vdt); this.beacons.update(S, U.uTime.value); if (this.running) this.carFx(vdt); this.P.update(vdt, L); U.uCar.value.copy(V.root.position); this.W.govern(this.R.info.tris, Q.tris, dt); this.W.update(this.cam.cam, c.x, c.z, vdt); this.garage(vdt); this.keyLight(dt);
    if (this.cam.mode === 'cabin' && this.shot === 'play' && (this.mirrorT += dt) > 1 / CONFIG.camera.mirrorFps) { this.mirrorT = 0; V.placeMirrorCam(); V.root.visible = false; const G = this.R.gl; G.shadowMap.autoUpdate = false; G.setRenderTarget(V.mirrorRT); G.render(this.scene, V.mirrorCam); G.shadowMap.autoUpdate = true; V.root.visible = true; }
    this.dropT = damp(this.dropT, this.cam.mode === 'chase' && this.shot === 'play' ? clamp((this.weather.storm - 0.55) * 1.6, 0, 0.6) * (1 - this.weather.dawn) : 0, 1, dt);
    this.R.render(this.scene, this.cam.cam, { hurt: this.hurt * (this.settings.reduceFlash ? 0.4 : 1), fade: this.fade, slow: clamp(1 - this.timescale, 0, 1), dawn: this.weather.dawn, speed: this.running ? t.speed : 0, drop: this.dropT, time: U.uTime.value }); this.R.tick(dt); this.sound(dt);
  }
  private sky(dt: number): void {
    const S = this.sim, w = this.weather, z = S.zone, c = S.car.cur, k = clamp((S.level.progress(-c.z) - z.s0) / (z.s1 - z.s0), 0, 1), r = STORM[z.kind]!; let st = lerp(r[0], r[1], k), dawn = z.kind === 'dock' ? clamp((k - 0.15) * 1.0, 0, 0.8) : 0; if (S.endless) { st = 0.45 + 0.4 * Math.sin(S.car.cur.z * 0.0011); } if (this.shot === 'depart') { dawn = 1; st = 0; } if (this.shot === 'missed') { dawn = 0.55; st = 0.3; } if (this.shot === 'title') st = 0.42;
    w.storm = damp(w.storm, st, 0.5, dt); w.dawn = damp(w.dawn, dawn, this.shot === 'depart' ? 3 : 0.4, dt); w.haze = damp(w.haze, z.kind === 'bamboo' ? 0.75 : 0, 0.5, dt); const g = S.level.zones[0]!, inside = g.kind === 'garage' && -c.z < g.u1 && -c.z > -12; w.indoor = damp(w.indoor, inside ? 1 : 0, 2.5, dt); w.fireflies = z.kind === 'forest' || z.kind === 'bamboo' ? clamp(1.1 - w.storm, 0, 1) * (S.predatorDist(c.x, c.z) < 55 ? 0.1 : 1) : 0; if (g.kind === 'garage') w.setRoof(-g.u1, 11, 19, 13); else w.setRoof(0, 0, 0, 0);
    const p = this.car.root.position; w.update(dt, this.cam.cam, p.x, p.y, p.z, S.car.vx, S.car.vy, S.car.vz); let nr: { x: number; z: number } | null = null, nd = 70; for (const q of S.pack.all) if (q.active) { const d = q.distCar(); if (d < nd) { nd = d; nr = q; } }
    const q = U.uShake.value; if (nr) { q.x = nr.x; q.y = nr.z; } q.z = 5; q.w = damp(q.w, nr ? 1 : 0, 3, dt);
  }
  private keyLight(dt: number): void { const S = this.sim, r = S.rex, k = r.active ? clamp(1.25 - r.distCar() / 60, 0, 1) : 0; this.key.intensity = damp(this.key.intensity, 62 * k * (this.weather.dawn > 0.9 ? 0.2 : 1), 4, dt); if (r.active) this.key.position.set(r.x + fwdX(r.yaw) * 8.5 + Math.cos(r.yaw) * 1.5, r.y + 5.2, r.z + fwdZ(r.yaw) * 8.5 - Math.sin(r.yaw) * 1.5); }
  private garage(dt: number): void {
    const S = this.sim, D = S.director, W = this.W; if (!W.doors.length || -S.car.cur.z > S.level.zones[0]!.u1 + 40) return; const o = this.shot === 'play' || this.shot === 'intro' ? D.doorsOpen : 0; W.doors.forEach((d, i) => { const s = i ? 1 : -1, j = o > 0 && o < 0.4 ? Math.sin(U.uTime.value * 40) * 0.012 * this.swing : 0; d.rotation.y = damp(d.rotation.y, s * (o >= 1 ? 1.5 : -o * 0.5) + j, o >= 1 ? 9 : 20, dt); d.rotation.x = damp(d.rotation.x, o >= 1 ? 0.12 : 0, 6, dt); });
    const tt = U.uTime.value; W.swing.forEach((q, i) => { const a = 0.03 + this.swing * 0.34; q.rotation.x = Math.sin(tt * 2.7 + (i % 5) * 0.06) * a; q.rotation.z = Math.cos(tt * 2.1 + (i % 7) * 0.05) * a * 0.5; });
  }
  private carFx(dt: number): void {
    const S = this.sim, t = S.car, c = t.cur, P = this.P, L = S.level, sp = Math.hypot(t.vx, t.vz); this.fxT += dt; if (!t.airborne) P.track(c.x, c.y, c.z, c.yaw, CONFIG.vehicle.halfTrack, L, t.surface === 'mud' ? 0.6 : t.surface === 'dirt' ? 0.34 : 0);
    if (this.fxT > 0.035 && !t.airborne && sp > 4) { this.fxT = 0; const rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), k = sp / 22, slide = Math.abs(t.lateral) > 3.5; for (const s of [-CONFIG.vehicle.halfTrack, CONFIG.vehicle.halfTrack]) { const x = c.x + rx * s - fwdX(c.yaw) * 1.9, z = c.z + rz * s - fwdZ(c.yaw) * 1.9, y = c.y - 1.2; if (t.surface === 'water') P.splash(x, Math.max(y, 0.02), z, t.vx, t.vz, 2, 0.5 + k * 0.7); else if (t.surface === 'mud') P.mud(x, y, z, -t.vx * 0.4, -t.vz * 0.4, 2); else if (slide || Math.random() < k * 0.5) P.dust(x, y + 0.1, z, t.vx * 0.3, t.vz * 0.3, slide ? 2 : 1, slide ? 0.6 : 0.35); if (slide && t.surface === 'metal') P.spark(x, y, z, 2, 0.6); } if (t.boosting) for (const s of [-0.5, 0.5]) P.spark(c.x + rx * s - fwdX(c.yaw) * 2.6, c.y - 0.8, c.z + rz * s - fwdZ(c.yaw) * 2.6, 1, 0.5); }
    const M = t.meters; if (M.cabin < 30 && Math.random() < dt * 9) P.smoke(c.x + fwdX(c.yaw) * 1.6, c.y + 0.3, c.z + fwdZ(c.yaw) * 1.6, 0.05, 0.4, 1.5); if ((M.left <= 0 || M.right <= 0) && sp > 3 && Math.random() < dt * 24) { const s = M.left <= 0 ? -CONFIG.vehicle.halfTrack : CONFIG.vehicle.halfTrack; P.spark(c.x + Math.cos(c.yaw) * s, c.y - 1.2, c.z - Math.sin(c.yaw) * s, 3, 0.8); } if (S.droneT > 0 && Math.random() < dt * 20) P.electric(c.x + Math.random() * 2 - 1, c.y + Math.random() * 1.4, c.z + Math.random() - 0.5, 1); if (S.maskT > 0 && Math.random() < dt * 14) P.burst(c.x, c.y, c.z, 0x5fd040, 1);
    const wd = S.zone.kind; if ((wd === 'forest' || wd === 'bamboo') && Math.random() < dt * (1.5 + this.weather.storm * 5)) P.leaf(c.x + t.vx * 0.9 + Math.random() * 24 - 12, c.y + 7, c.z + t.vz * 0.9 + Math.random() * 20 - 10, 1); const r = S.rex; if (r.active && r.distCar() < 60) { this.breathT -= dt; if (this.breathT < 0) { this.breathT = r.state === 'recover' || r.state === 'lunge' ? 0.12 : 0.42; const h = this.creatures.head; P.breath(h.x, h.y, h.z, fwdX(r.yaw) * (r.speed * 0.6 + 1.5), fwdZ(r.yaw) * (r.speed * 0.6 + 1.5)); } this.birdT -= dt; if (this.birdT < 0) { this.birdT = 5 + Math.random() * 6; P.flock(r.x + Math.random() * 16 - 8, r.y + 10, r.z + Math.random() * 16 - 8, 5); } }
  }
  private cine(dt: number): void {
    const S = this.sim, cam = this.cam.cam, p = this.car.root.position, T = this.shotT, L = S.level, wide = this.R.aspect < 1 ? 1.5 : 1; let fov = 48;
    if (this.shot === 'garage' || this.shot === 'intro') { const a = this.shot === 'intro' ? 2.75 + T * 0.05 : 0.75 + Math.sin(T * 0.13) * 0.75, r = (this.shot === 'intro' ? 10.5 - Math.min(3, T * 0.25) : 9.2) * wide; cam.position.set(p.x + Math.sin(a) * r, p.y + 0.35 + Math.sin(T * 0.17) * 0.35, p.z - Math.cos(a) * r); _v.set(p.x, p.y - 0.15, p.z); cam.lookAt(_v); cam.translateX(this.shot === 'garage' && wide === 1 ? -2.3 : 0); }
    else if (this.shot === 'title') { const u = -p.z + 10.5, l = L.nearestLane(p.x, u), sd = Math.sin(T * 0.11) * 3.4, x = L.laneX(l, u) + sd; let y = L.ground(x, -u) + 1.25 + Math.sin(T * 0.23) * 0.4; y = Math.max(y, 0.9); if (T < 0.05) this.shake.set(x, y, -u); this.shake.x = damp(this.shake.x, x, 3, dt); this.shake.y = damp(this.shake.y, y, 3, dt); this.shake.z = -u; cam.position.copy(this.shake); _v.set(p.x - 0.4, p.y + 1.7, p.z + 5); cam.lookAt(_v); fov = 56; }
    else { const F = this.W.ferry, go = this.shot === 'depart'; if (F) { const v = go ? 3.2 : 7; F.position.z = this.ferryZ - T * v; if (go) { const c = S.car.cur, first = T < 6.2; c.x = S.car.prev.x = L.ferry.x; c.y = S.car.prev.y = 3.3 + CONFIG.vehicle.wheelRadius; c.z = S.car.prev.z = F.position.z + 12; c.yaw = S.car.prev.yaw = 0; c.roll = c.pitch = 0; const a = 2.55 - T * 0.055, r = (13 + T * 1.5) * wide; cam.position.set(L.ferry.x + Math.sin(a) * r, 6.5 + T * 0.55, c.z - Math.cos(a) * r); _v.set(L.ferry.x, 5 + T * 0.05, c.z - 5); cam.lookAt(_v); fov = 52; if (first) { cam.position.set(L.ferry.x + 5.5 - T * 0.25, 6.1, c.z - 9.5); _v.set(L.ferry.x + 0.6, 5, this.ferryZ + 50); cam.lookAt(_v); fov = 34; const r = S.rex.pose; r.jaw = 0.2 + clamp(1.5 - Math.abs(T - 3), 0, 1); r.headDrop = -0.1 - 0.2 * clamp(1.5 - Math.abs(T - 3), 0, 1); r.breath = 2; } } else { const ez = this.ferryZ + 62; cam.position.set(L.ferry.x + 6 - T * 0.2, 7.2, ez); _v.set(L.ferry.x, 6.4, F.position.z); cam.lookAt(_v); fov = 40; } } }
    cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  private sound(dt: number): void {
    const S = this.sim, t = S.car, A = this.A, c = this.cam.cam, r = S.rex; A.speed = t.speed; A.load = Math.abs(t.load); A.boost = t.boosting; A.surface = t.surface; A.airborne = t.airborne; A.cabin = t.meters.cabin; A.storm = this.weather.storm; A.dawn = this.weather.dawn; A.indoor = this.weather.indoor; A.predator = S.predatorDist(t.cur.x, t.cur.z); A.zone = S.zone.kind; A.rexState = r.active ? r.state : ''; A.rexDist = r.active ? r.distCar() : 999; A.rexX = r.x; A.rexY = r.y + 3.4; A.rexZ = r.z; A.run = this.running && this.shot === 'play'; A.tension = S.director.tension; A.slow = clamp(1 - this.timescale, 0, 1); A.drone = S.droneT > 0; A.water = t.surface === 'water';
    if (S.pack.count && !this.lastPack) this.ambushT = 1.6; this.lastPack = S.pack.count; this.ambushT -= dt; A.ambush = this.running && (S.director.ambush || this.ambushT > 0); const e = c.matrixWorld.elements; this.audio.update(dt, A, c.position.x, c.position.y, c.position.z, -e[8]!, -e[9]!, -e[10]!);
  }
}
const _v = new THREE.Vector3();
export type { QualityId };
