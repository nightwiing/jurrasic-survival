import { CONFIG } from '../config';
import type { Meters } from '../vehicle/meters';
import type { PickupType } from '../world/level';
export const PICKUP_INFO: Record<PickupType, { name: string; color: number; shape: string }> = {
  marker: { name: 'Survey Marker', color: 0xf0b83c, shape: 'disc' }, scrap: { name: 'Scrap', color: 0x9fb3b8, shape: 'hex' }, glass: { name: 'Glass Patch', color: 0x2fe0c4, shape: 'panel' }, wheel: { name: 'Wheel Kit', color: 0xff8a2a, shape: 'wheel' }, med: { name: 'Med Pouch', color: 0xeaffea, shape: 'pouch' }, power: { name: 'Power Cell', color: 0x3f9cff, shape: 'cylinder' },
  flare: { name: 'Flare', color: 0xff3a28, shape: 'tube' }, drone: { name: 'Repair Drone', color: 0xffe23c, shape: 'drone' }, shield: { name: 'Shock Plating', color: 0xa566ff, shape: 'ring' }, mask: { name: 'Scent Mask', color: 0x6fe04a, shape: 'canister' }, box: { name: 'Black Box', color: 0xff4038, shape: 'case' },
};
export interface PickupState { flares: number; maxFlares: number; scrap: number; droneT: number; maskT: number; boxes: Set<number> }
export interface PickupResult { wasted: boolean; points: number; combo: boolean }
const P = CONFIG.pickups;
/** Applies one pickup. When it would do nothing it pays consolation points instead. */
export function applyPickup(type: PickupType, m: Meters, s: PickupState, box = -1): PickupResult {
  const waste: PickupResult = { wasted: true, points: P.wasted, combo: false }, ok = (points = 0, combo = false): PickupResult => ({ wasted: false, points, combo });
  switch (type) {
    case 'marker': return ok(P.marker, true);
    case 'scrap': s.scrap += P.scrap; return ok();
    case 'glass': if (m.cabin >= 100) return waste; m.cabin = Math.min(100, m.cabin + P.glass); return ok();
    case 'wheel': if (m.left >= 100 && m.right >= 100) return waste; if (m.left <= m.right) m.left = Math.min(100, m.left + P.wheel); else m.right = Math.min(100, m.right + P.wheel); return ok();
    case 'med': if (m.driver >= 100) return waste; m.driver = Math.min(100, m.driver + P.med); return ok();
    case 'power': if (m.charge >= 100) return waste; m.charge = Math.min(100, m.charge + P.power); return ok();
    case 'flare': if (s.flares >= s.maxFlares) return waste; s.flares++; return ok();
    case 'drone': if (m.cabin >= 100 && m.left >= 100 && m.right >= 100) return waste; s.droneT = P.droneTime; return ok();
    case 'shield': if (m.shield) return waste; m.shield = true; return ok();
    case 'mask': s.maskT = P.maskTime; return ok();
    case 'box': if (box >= 0) s.boxes.add(box); return ok(P.blackBox);
  }
}
/** Advances the Repair Drone. */
export function tickDrone(m: Meters, s: PickupState, dt: number): void { if (s.droneT <= 0) return; const d = Math.min(dt, s.droneT); s.droneT -= d; m.cabin = Math.min(100, m.cabin + P.droneRate * d); m.left = Math.min(100, m.left + P.droneRate * d); m.right = Math.min(100, m.right + P.droneRate * d); }
