import * as THREE from 'three';
import { CONFIG } from '../config';
import { clamp, damp, dampAngle, fwdX, fwdZ, lerp, wrap } from './math';
import { measure, type Collider } from '../world/hash';
import type { Level } from '../world/level';
import type { JeepView } from '../vehicle/jeepView';
import type { Tumbler } from '../vehicle/tumbler';

const C = CONFIG.camera;
/** Chase and cabin cameras, look-behind, trauma-based shake, and terrain/tree avoidance. */
export class CameraRig {
  readonly cam = new THREE.PerspectiveCamera(C.fov, 1, 0.12, 420); mode: 'chase' | 'cabin' = 'chase'; behind = false; shakeScale = 1;
  private yaw = 0; private dist: number = C.chaseDist; private y = 0; private trauma = 0; private t = 0; private look = new THREE.Vector3(); private flip = 0; private near: Collider[] = []; private fov: number = C.fov; private rumble = 0; private roll = 0;
  shake(a: number): void { this.trauma = Math.min(1, this.trauma + a); }
  setRumble(a: number): void { this.rumble = a; }
  snap(t: Tumbler): void { this.yaw = t.cur.yaw; this.y = t.cur.y + C.chaseHeight; this.dist = C.chaseDist; this.trauma = 0; this.flip = 0; }
  update(dt: number, t: Tumbler, v: JeepView, L: Level, aspect: number): void {
    this.t += dt; const cam = this.cam, p = v.root.position, sp = Math.hypot(t.vx, t.vz), boost = t.boosting ? 1 : 0; if (cam.aspect !== aspect) { cam.aspect = aspect; }
    this.trauma = Math.max(0, this.trauma - dt * 1.7); const tr = (this.trauma ** 2 + this.rumble) * this.shakeScale, T = this.t; const n = (f: number, o: number) => Math.sin(T * f + o) * 0.6 + Math.sin(T * f * 1.73 + o * 2.1) * 0.4;
    this.flip = damp(this.flip, this.behind ? 1 : 0, 14, dt); const portrait = aspect < 1 ? 14 : 0;
    if (this.mode === 'cabin') {
      v.cabin.updateWorldMatrix(true, true); v.eye.getWorldPosition(cam.position); cam.quaternion.setFromRotationMatrix(v.cabin.matrixWorld); _e.setFromQuaternion(cam.quaternion, 'YXZ'); _e.x = _e.x * 0.55 - 0.05 + n(21, 1) * tr * 0.05; _e.z = _e.z * 0.6 + n(19, 4) * tr * 0.05; _e.y += this.flip * Math.PI - t.yawRate * -0.05 + n(23, 7) * tr * 0.04; cam.quaternion.setFromEuler(_e); if (this.flip > 0.5) cam.position.y += 0.35 * this.flip;
      this.fov = damp(this.fov, C.cabinFov + sp / 28 * 7 + portrait, 5, dt); this.yaw = t.cur.yaw; this.y = p.y + C.chaseHeight;
    } else {
      const vyaw = v.root.rotation.y, slip = sp > 4 ? clamp(wrap(Math.atan2(-t.vx, -t.vz) - vyaw), -0.5, 0.5) : 0; this.yaw = dampAngle(this.yaw, vyaw + slip * 0.55, C.yawStiffness, dt);
      const yaw = this.yaw + this.flip * Math.PI, want = C.chaseDist - 0.4 + sp * 0.05 + boost * 0.9 + (aspect < 1 ? 1.5 : 0), bx = -fwdX(yaw), bz = -fwdZ(yaw);
      // Pull in when a trunk or wall is between camera and vehicle.
      let d = want; const cnt = L.hash.query(p.x + bx * want * 0.5, p.z + bz * want * 0.5, want * 0.5 + 1, this.near);
      for (let i = 0; i < cnt; i++) { const q = this.near[i]!; if (q.y1 < p.y + 1.4 || q.r < 0.3 || q.kind === 'sapling') continue; for (let s = 2.6; s < d; s += 0.5) if (measure(q, p.x + bx * s, p.z + bz * s, 0.4) < 0) { d = Math.max(2.4, s - 0.5); break; } }
      if (L.zones[0]!.kind === 'garage' && p.z > -L.zones[0]!.u1) d = Math.min(d, Math.max(2.6, bx > 0.05 ? (18.2 - p.x) / bx : bx < -0.05 ? (-18.2 - p.x) / bx : 99), bz > 0.05 ? Math.max(2.6, (8.6 - p.z) / bz) : 99);
      this.dist = d < this.dist ? damp(this.dist, d, 16, dt) : damp(this.dist, d, 2.6, dt);
      const cx = p.x + bx * this.dist, cz = p.z + bz * this.dist, high = C.chaseHeight + (C.chaseDist - this.dist) * 0.12; this.y = damp(this.y, p.y + high - 1, C.stiffness, dt);
      let gy = -1e9; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) gy = Math.max(gy, L.ground(cx + i * 0.6, cz + j * 0.6, this.y + 1)); const yy = Math.max(this.y, gy + 0.85, 0.7);
      cam.position.set(cx + n(24, 0) * tr * 0.5, yy + n(27, 3) * tr * 0.42, cz + n(22, 5) * tr * 0.5);
      this.look.set(p.x + fwdX(yaw) * 5.5, p.y + C.chaseLook - 0.7, p.z + fwdZ(yaw) * 5.5); cam.lookAt(this.look); this.roll = damp(this.roll, clamp(t.yawRate * sp * 0.0032, -0.09, 0.09), 4, dt); cam.rotateZ(this.roll + n(18, 8) * tr * 0.05);
      this.fov = damp(this.fov, C.fov + clamp(sp / 28, 0, 1.1) * C.fovSpeed + boost * 5 + portrait - this.flip * 24, this.flip > 0.05 ? 12 : 4, dt);
    }
    cam.fov = this.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); void lerp;
  }
}
const _e = new THREE.Euler();
