/** Static prop catalogue: collider shape for each prop type. Visual geometry is in propGeometry.ts. */
export interface PropDef { r: number; h: number; soft: boolean; solid: boolean; box?: [number, number]; near: number; small: boolean }
const d = (r: number, h: number, o: Partial<PropDef> = {}): PropDef => ({ r, h, soft: false, solid: r > 0 || !!o.box, near: 0, small: false, ...o });
export const PROP_DEFS = {
  giantA: d(1.15, 30), giantB: d(1.45, 34), tree: d(0.42, 11, { soft: true }), sapling: d(0.24, 6, { soft: true }),
  dead: d(0.5, 12, { soft: true }), palm: d(0.34, 9, { soft: true }),
  fern: d(0, 1, { near: 58, small: true }), grass: d(0, 0.6, { near: 42, small: true }), cycad: d(0, 1.6, { near: 76, small: true }),
  reed: d(0, 1.8, { near: 80, small: true }), shroom: d(0, 0.4, { near: 60, small: true }), pebble: d(0, 0.3, { near: 45, small: true }),
  bamboo: d(0.5, 13, { soft: false }), shoots: d(0, 2.2, { near: 85, small: true }),
  rock: d(1, 1.5), boulder: d(1.9, 3.2), crag: d(3.2, 8),
  log: d(0, 1.5, { box: [3.4, 0.62] }), stump: d(0.85, 1.1), root: d(0, 0.5, { near: 90 }),
  crate: d(0, 1.6, { box: [0.8, 0.8] }), barrel: d(0.48, 1.3, { soft: true }), truck: d(0, 2.3, { box: [1.15, 2.6] }),
  bench: d(0, 1.3, { box: [1.7, 0.6] }), column: d(0.34, 9), container: d(0, 2.9, { box: [1.3, 3.4] }),
  containerHigh: d(0, 5.8, { box: [1.3, 3.4] }), lamp: d(0.16, 6), lantern: d(0.12, 2.6), fence: d(0, 3.6, { box: [3, 0.12] }),
  pipe: d(0, 1.5, { box: [3.2, 0.75] }), bollard: d(0.28, 1.1), shack: d(0, 5.4, { box: [4.2, 3.4] }), pylon: d(0.6, 14),
} satisfies Record<string, PropDef>;
export type PropType = keyof typeof PROP_DEFS;
export const PROP_TYPES = Object.keys(PROP_DEFS) as PropType[];
export interface Prop { t: PropType; x: number; y: number; z: number; rot: number; s: number; sy: number; tint: number; tilt: number; hidden: boolean }
