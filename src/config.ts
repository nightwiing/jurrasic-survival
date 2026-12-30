/** Every tunable number in the game lives here. Units: metres, seconds, metres/second, radians. */
export const CONFIG = {
  sim: { step: 1 / 60, maxStepsPerFrame: 5 },

  vehicle: {
    /** Ride height: ground to body centre. The Jeep's visible tyres are smaller; see modelScale and JEEP.wheelR. */
    wheelRadius: 1.3, halfTrack: 1.0, mass: 1,
    /** Real metres to game size, and the collision footprint: probe circles of `hullR` along both flanks. */
    modelScale: 1.4, hullR: 0.55, hullX: 0.62, hullZ: [-2.15, -1.05, 0.0, 1.05, 2.15],
    topSpeed: 22, boostSpeed: 28, reverseSpeed: 7,
    accel: 8.4, boostAccel: 12, brake: 17, coastDrag: 0.9, overspeedDrag: 0.9,
    gravity: 20, downhillPull: 0.62,
    yawRateLow: 2.35, lateralAccel: 15.5, handbrakeYaw: 1.55, yawResponse: 7.5, yawResponseHandbrake: 4,
    grip: 7.5, handbrakeGrip: 1.15, handbrakeDrag: 4.2,
    springK: 105, springC: 11.5, suspensionTravel: 0.42,
    rollInertia: 1.5, tipAngle: 1.05, selfRight: 7.5,
    cabinSwingK: 34, cabinSwingC: 4.2, cabinSwingGain: 0.036, cabinSwingMax: 0.62,
    stuckTime: 2, stuckSpeed: 0.8, recoverCost: 10, deepWater: -1.15,
    wheelLimpTop: 0.6, wheelPullBelow: 50, wheelPull: 0.34,
    restitution: 0.22,
  },

  surfaces: {
    dirt: { speed: 1, grip: 1, noise: 0.25 },
    mud: { speed: 0.7, grip: 0.42, noise: 0.3 },
    water: { speed: 0.8, grip: 0.7, noise: 0.45 },
    rock: { speed: 1, grip: 0.5, noise: 0.35 },
    wood: { speed: 1.08, grip: 0.95, noise: 1 },
    metal: { speed: 1.04, grip: 0.85, noise: 0.8 },
  },

  damage: {
    crashMinSpeed: 5, crashMax: 32, glancingFactor: 0.33, glancingDot: 0.62,
    sideWheelShare: 0.7, sideCabinShare: 0.45,
    raptor: 8, trike: 40, sauropod: 60, rexBite: 45, ptera: 12, spark: 7, rollingRock: 22, landing: 12, landingSpeed: 14,
    invulnerable: 1, majorHit: 6, driverShare: 0.25, heavyHit: 12, crackAt: 75, heavyCrackAt: 50, panelsAt: 25,
    offcentre: 0.35,
  },

  meters: { cabin: 100, wheel: 100, driver: 100, charge: 100, boostDrain: 20, regen: 4, regenDownhill: 8 },

  camera: {
    chaseDist: 8.4, chaseHeight: 3.5, chaseLook: 1.6, fov: 62, fovSpeed: 17, stiffness: 7.5, yawStiffness: 5.2,
    cabinFov: 78, shake: 1, slowmoTime: 0.6, slowmoScale: 0.35, slowmoCooldown: 20, slowmoDistance: 4.2,
    mirrorFps: 20, mirrorW: 320, mirrorH: 112,
  },

  rex: {
    chase: 17, stalk: 7.5, search: 6.5, lunge: 24, lungeTime: 1.5, tell: 0.7, recover: 3, lungeRange: 17, lungeCooldown: 6.5,
    accel: 9, turnRate: 1.05, lungeTurn: 0.32, biteRadius: 3.1, bodyRadius: 1.7,
    sightRange: 95, sightCos: 0.3, hearing: 60, scentDelay: 4.5, memory: 5,
    shortcutDist: 90, shortcutMin: 60, shortcutMax: 82, shortcutDelay: 4.5, shortcutWarn: 2.2,
    stunTime: 3.2, roarTime: 2, flareTimes: [5, 3], flareResetTime: 25, bambooFactor: 0.52, dodgeWindow: 9,
    /** It toys with prey that can no longer outrun it, so a dead wheel is a crisis and not a certain loss. */
    crippledFactor: 0.74, catchUp: 0.17, catchUpMax: 6, preferredGap: 20,
  },
  raptor: {
    speed: 23.5, accel: 15, turnRate: 2.6, leapRange: 7, leapTime: 0.62, cooldown: 3.6, shakeYaw: 1.35, shakeTime: 0.45,
    swipeSpeed: 5, hold: 3.2, hits: 2, scatterTime: 9, packMin: 3, packMax: 5, giveUp: 38, engageDelay: 1.6,
  },
  trike: { charge: 20, turnRate: 0.28, paw: 1.5, range: 58, rest: 4, chargeTime: 3.2, radius: 2, walk: 1.6, stunRex: 6 },
  sauropod: { walk: 2.6, panic: 9.5, footRadius: 1.25, stompSpeed: 1.2, underRadius: 4.2 },
  ptera: { dive: 27, warn: 1.5, cooldown: 7, height: 34, hitRadius: 2.2 },
  ornithopod: { run: 12.5, bolt: 32, silence: 55 },

  director: {
    calm: 12, maxThreats: 2, easePerFail: 0.15, failsToEase: 2, tensionRise: 0.06, tensionFall: 0.045,
    healThreshold: 45,
  },

  hearing: { boost: 45, horn: 120, crash: 60, boardwalk: 34, cruise: 20 },

  pickups: {
    radius: 2.5, magnet: 4.6, magnetSpeed: 11, wasted: 25,
    marker: 50, scrap: 5, glass: 30, wheel: 40, med: 35, power: 50, maxFlares: 3,
    droneTime: 8, droneRate: 5, maskTime: 10, blackBox: 500,
  },

  scoring: {
    perMetre: 1, nearMiss: 50, nearMissSpeed: 14, nearMissDist: 1.5, lunge: 300, under: 250, bait: 1000, raptor: 150, clean: 750,
    timeBonus: 10, cabinBonus: 10, comboStep: 0.5, comboMax: 5, comboTime: 5,
    rankScrap: { Bronze: 20, Silver: 35, Gold: 60, Apex: 100 },
    ranks: { silver: 28000, gold: 44000, apex: 60000 },
  },

  checkpoint: { cabinRestore: 15, minCabin: 50, minWheel: 50, minDriver: 60 },

  difficulty: {
    tourist: { label: 'Tourist', damage: 0.65, rex: 0.85, pickups: 1.35, minutes: 15 },
    ranger: { label: 'Ranger', damage: 1, rex: 1, pickups: 1, minutes: 12 },
    apex: { label: 'Apex', damage: 1.3, rex: 1.12, pickups: 0.72, minutes: 10 },
  },

  upgrades: {
    costs: [100, 250, 500],
    glass: 0.13, wheels: 0.15, battery: 0.28, grip: 0.14, quiet: 0.22,
    /** Flare rack: extra carried flares per level; the rack starts loaded with the same number. */
    flares: 1,
  },

  /** Zone lengths (metres of arc along the route). */
  route: { garage: 300, forest: 1400, valley: 1200, bamboo: 1100, ridge: 1500, dock: 900, bound: 62 },

  world: {
    chunk: 40, chunkSegs: 32, waterLevel: 0,
    treeCell: 5.2, waterDeepColor: 0x0b2a30,
  },

  weather: { thunderSpeed: 343, lightningMin: 5, lightningMax: 16 },

  quality: {
    low: { tris: 380000, view: 130, density: 0.5, shadow: 0, pixelRatio: 0.85, post: true, bloom: false, ao: false, rain: 700, particles: 500, motionBlur: false, lamps: 2 },
    medium: { tris: 680000, view: 178, density: 0.85, shadow: 1024, pixelRatio: 1, post: true, bloom: true, ao: true, rain: 1600, particles: 1000, motionBlur: false, lamps: 4 },
    high: { tris: 1300000, view: 240, density: 1, shadow: 2048, pixelRatio: 1.5, post: true, bloom: true, ao: true, rain: 2600, particles: 1600, motionBlur: true, lamps: 5 },
  },
  autoScale: { min: 0.55, lowFps: 50, highFps: 58, step: 0.08, interval: 1.5 },
};
export type DifficultyId = keyof typeof CONFIG.difficulty;
export type QualityId = keyof typeof CONFIG.quality;
export type SurfaceId = keyof typeof CONFIG.surfaces;
