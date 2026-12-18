import { CONFIG } from '../config.js';
import { RNG } from '../engine/RNG.js';
import { generateWorld } from '../world/WorldGen.js';
import { nearestIsland } from '../world/Surface.js';
import { createStorm, losingControl, updateStorm } from './CycloneSystem.js';
import { fly, spawnHelicopter, updateRotor } from './HelicopterSystem.js';
import { resolveFlight } from './PhysicsSystem.js';
import { updateWinch } from './PickupSystem.js';
import { updatePlanes } from './PlaneSystem.js';

function emptyRope() {
  return { phase: 'idle', length: 0, offset: { x: 0, y: 0, z: 0 },
    target: null, haulStart: null, progress: 0 };
}

export function createMission(seed, previous) {
  const round = previous ? previous.round + 1 : 1;
  const world = generateWorld(seed, round);
  const heli = spawnHelicopter(world);
  return {
    seed, round, world, heli, status: 'fueling', elapsed: 0,
    lives: previous?.lives ?? CONFIG.livesMax, score: previous?.score ?? 0,
    fuel: 0, fuelTimer: 0, timeLeft: CONFIG.timeLimitSec, refueling: true,
    cratesCollected: 0, refugeesSaved: 0, rope: emptyRope(),
    storm: createStorm(world.seed, round), wind: 0, turbulence: 0, shear: 0,
    planes: [], planeTimer: 6, traffic: new RNG(world.seed + '/traffic'),
    sounds: [], notice: '', noticeTime: 0, reason: '', crashTime: 0,
  };
}

function crash(state, reason) {
  state.reason = reason;
  state.lives--;
  state.rope = emptyRope();
  state.status = 'crashed';
  state.sounds.push('crashImpact');
  state.crashAlt = state.heli.alt;
  state.crashTime = 0;
}

function recover(state, dt) {
  state.crashTime += dt;
  if (state.crashTime < 1.85) return;
  if (!state.lives) {
    state.status = 'lost';
    return;
  }
  state.heli = spawnHelicopter(state.world);
  state.fuel = CONFIG.fuelMax;
  state.wind = state.turbulence = state.shear = 0;
  state.edge = false;
  state.trafficAlert = false;
  state.status = 'running';
  state.notice = 'Back at base';
  state.noticeTime = 3;
  state.crashTime = 0;
}

function pumpFuel(state, dt) {
  state.fuelTimer += dt;
  if (state.fuelTimer + 1e-9 < CONFIG.fuelInterval) return;
  state.fuelTimer -= CONFIG.fuelInterval;
  state.fuel = Math.min(CONFIG.fuelMax, state.fuel + CONFIG.fuelStep);
  state.sounds.push('fuelTick');
  if (state.fuel >= CONFIG.fuelMax) {
    state.refueling = false;
    state.fuelTimer = 0;
  }
}

function serviceLanding(state, dt, wasLanded) {
  const { heli, world } = state;
  const pad = heli.surface.pad;
  // Only a safe touchdown counts. Respawning on the home pad after a
  // crash and stopping to refuel at a remote pad are both ineligible.
  if (!wasLanded && heli.landed && state.cratesCollected === CONFIG.crateCount
      && nearestIsland(world, heli).id === world.base.islandId) {
    state.bonus = Math.ceil(state.timeLeft) * 5 + state.lives * 100;
    state.score += state.bonus;
    state.status = 'complete';
    state.sounds.push('complete');
    return;
  }
  state.refueling = heli.landed && !!pad && state.fuel < CONFIG.fuelMax;
  if (state.refueling) pumpFuel(state, dt);
  else state.fuelTimer = 0;
}

// Exactly one terminal outcome per tick. No DOM, audio, rendering or wall
// clock dependencies, including during crash recovery and round transitions.
export function stepMission(state, input, dt = CONFIG.fixedDt) {
  if (state.status === 'fueling') {
    updateRotor(state, dt);
    pumpFuel(state, dt);
    if (!state.refueling) state.status = 'ready';
    return;
  }
  if (state.status === 'ready') {
    if (!input.down('KeyR') || input.down('KeyF')) return updateRotor(state, dt);
    state.status = 'running';
  }
  if (state.status === 'crashed') {
    updateRotor(state, dt);
    return recover(state, dt);
  }
  if (state.status !== 'running') return;
  state.timeLeft = Math.max(0, state.timeLeft - dt);
  if (!state.timeLeft) {
    state.reason = state.cratesCollected === CONFIG.crateCount
      ? 'Time ran out before delivery. Land on ' + state.world.base.islandName + ' with all five crates to finish.'
      : 'Time ran out';
    state.status = 'lost';
    return;
  }
  state.noticeTime -= dt;
  state.elapsed += dt;
  const h = state.heli;
  const wasLanded = h.landed;
  state.previousAlt = h.alt;
  fly(state, input, dt);
  updateStorm(state, dt);
  const impact = resolveFlight(state, dt);
  if (impact) return crash(state, losingControl(state) ? 'Cyclone forced you down' : impact);
  const collision = updatePlanes(state, dt);
  if (collision) return crash(state, collision);
  if (!h.landed) {
    const drain = 0.29 + Math.abs(h.level) * 0.1 + (h.alt > 16 ? 0.12 : 0);
    state.fuel = Math.max(0, state.fuel - drain * dt);
    if (!state.fuel) return crash(state, 'Out of fuel');
  }
  updateRotor(state, dt);
  updateWinch(state, dt);
  serviceLanding(state, dt, wasLanded);
}
