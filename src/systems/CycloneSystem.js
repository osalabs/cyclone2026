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
    speed: 0.03 + Math.min(round - 1, 6) * 0.00125,
  };
  return Object.assign(storm, stormPosition(storm, 0));
}

// Vary the radius and angular velocity without sweeping the home pad.
export function stormPosition(storm, time) {
  const t = time * storm.speed;
  const angle = storm.start + storm.direction * (t + 0.12 * Math.sin(2.3 * t));
  const r = 225 + 128 * Math.sin(t * 1.67 + storm.phase) + 15 * Math.cos(t * 3.1);
  return { x: Math.sin(angle) * r, z: -Math.cos(angle) * r };
}

function smooth(x) {
  const t = clamp(x);
  return t * t * (3 - 2 * t);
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
  if (heli.landed || !gust) return;

  const x = (heli.x - storm.x) / Math.max(d, 0.01);
  const z = (heli.z - storm.z) / Math.max(d, 0.01);
  const pulse = Math.sin(storm.t * 6.1 + storm.phase) + 0.45 * Math.sin(storm.t * 17.4);
  const spin = storm.direction * (gust * 9 + wall * 10 + eye * 6) * (1 + pulse * 0.15);
  const pull = wall * 5 + eye * 10;
  heli.x += (-z * spin - x * pull) * dt;
  heli.z += (x * spin - z * pull) * dt;
  heli.heading += (storm.direction * (gust * 0.26 + wall * 0.65) + pulse * gust * 0.48) * dt;
  heli.alt -= (gust * 1.6 + wall * 6.5 + eye * 11) * dt;
}
