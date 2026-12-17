export const CONFIG = {
  worldSize: 840,
  terrainResolution: 561,
  crateCount: 5,
  livesMax: 3,
  timeLimitSec: 360,
  fuelMax: 100,
  fuelWarning: 30,
  fuelStep: 20,
  fuelInterval: 0.34,
  fixedDt: 1 / 60,
  maxAlt: 26,
  // Skid clearances above the local terrain. Zero requests touchdown.
  heights: [0, 3, 6, 10, 14, 18, 25],
  clearance: 1.04, // skid height below the helicopter origin
  padHeight: 0.22,
  speedLevels: 5,
  speedStep: 5.6,
  rotor: { blades: 4, idleRps: 0.28, hoverRps: 3, maxRps: 6 },
  turnDegPerSec: 104,
  rope: {
    sideOffset: 1.62, mountY: 0.55, hookHeight: { crate: 2.04, person: 2.12 },
    minHeight: 1.5, maxHeight: 7, crateRadius: 3.5, personRadius: 4.2,
    dropSpeed: 13, haulSpeed: 8, retractSpeed: 17,
  },
  plane: { radius: 4.6, altitudeBuffer: 1.8, warningDistance: 78 },
  camera: { tilt: 48, minTilt: 20, maxTilt: 80 },
  cyclone: { far: 106, mid: 64, near: 28, core: 10 },
};
