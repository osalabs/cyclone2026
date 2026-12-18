import { CONFIG } from '../config.js';
import { RNG } from '../engine/RNG.js';
import { clamp, distance, TAU } from './utils.js';

export function createStorm(seed, round) {
  const rng = new RNG(seed + '/storm');
  const storm = {
    t: 0,
    start: rng.range(0, TAU),
    phase: rng.range(0, TAU),
    direction: rng.pick([-1, 1]),
    speed: 0.039 + Math.min(round - 1, 6) * 0.00068,
  };
  return Object.assign(storm, stormPosition(storm, 0));
}

// Two different periods bend the track across the channels. Speed up
// on the inner arc and swing wide on the outer one. The seed and clock
// determine the entire course, so a pilot can anticipate it on the map.
export function stormPosition(storm, time) {
  const t = time * storm.speed;
  const arc = 1.81 * t + storm.phase;
  const sweep = t + 0.238 * (Math.cos(arc) - Math.cos(storm.phase)) + 0.046 * Math.sin(2.2 * t);
  const angle = storm.start + storm.direction * sweep;
  const r = 251 + 84 * Math.sin(arc) + 31 * Math.sin(4.91 * t - 2 * storm.phase);
  return { x: Math.sin(angle) * r, z: -Math.cos(angle) * r };
}

function smooth(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
}

export function losingControl(state) {
  // Warn just before the downdraft can overpower the climb rate.
  return state.shear >= 0.15;
}

export function updateStorm(state, dt) {
  const { storm, heli } = state;
  storm.t += dt;
  Object.assign(storm, stormPosition(storm, storm.t));
  const { far, mid, near, core } = CONFIG.cyclone;
  const d = distance(heli, storm);
  state.wind = smooth(1 - d / far);
  const gust = smooth(1 - d / mid);
  const wall = smooth(1 - d / near);
  const eye = smooth(1 - d / core);
  // Turbulence reaches the aircraft before the strongest sideways drift.
  state.turbulence = heli.landed ? 0 : smooth(1 - d / (mid + 5));
  // Preserve the escape window in the outer winds. Inside the dark band
  // on the map, the rotor progressively loses authority until the core.
  const shear = heli.landed ? 0 : smooth((near - d) / (near - core)) ** 2;
  state.shear = shear;
  if (heli.landed || !gust) return;

  const x = (heli.x - storm.x) / Math.max(d, 5);
  const z = (heli.z - storm.z) / Math.max(d, 5);
  const pulse = Math.sin(storm.t * 2.7 + storm.phase) + 0.45 * Math.sin(storm.t * 7.4);
  const spin = storm.direction * (gust * 11 + wall * 9 + shear * 12) * (1 + pulse * 0.22);
  const pull = gust * (1 + 2.5 * pulse) + wall * 5 + shear * 16 + eye * 4;
  heli.x += (-z * spin - x * pull) * dt;
  heli.z += (x * spin - z * pull) * dt;
  const yaw = storm.direction * (gust * 0.32 + wall * 0.63 + shear * 1.8);
  heli.heading += (yaw + pulse * (gust * 0.53 + shear * 1.3)) * dt;
  // A sustained downdraft beats even full climb. Only actual contact
  // with the sea, terrain or obstacles can cost a life here.
  heli.alt -= (gust * 1.85 + wall * 5.5 + shear * 12 + eye * 9) * dt;
}
