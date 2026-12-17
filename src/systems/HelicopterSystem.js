import { CONFIG } from '../config.js';
import { siteBelow } from './PickupSystem.js';
import { clamp, lerp, TAU } from './utils.js';

export function spawnHelicopter(world) {
  const pad = world.base;
  const surface = { land: true, y: pad.y + CONFIG.padHeight, pad };
  return {
    x: pad.x, z: pad.z, alt: surface.y + CONFIG.clearance,
    heading: -Math.PI / 2, speed: 0, level: 0, vertical: 0,
    rotorRps: CONFIG.rotor.idleRps, rotorAngle: 0,
    lift: 0, liftInput: 0, liftRepeat: 0, brake: null, bypass: null,
    throttle: 0, repeat: 0, pitch: 0, roll: 0, surface,
    landed: true, landing: false, winchHold: false, height: 0,
  };
}

// Both the Web Audio blade beat and the rendered rotor use this shaft
// speed. The signed travel speed only affects the magnitude of the load.
export function updateRotor(state, dt) {
  const { heli: h, turbulence, elapsed } = state;
  const fraction = clamp(Math.abs(h.speed) / (CONFIG.speedStep * CONFIG.speedLevels));
  const wobble = 1 + turbulence * (0.13 * Math.sin(elapsed * 24) + 0.06 * Math.sin(elapsed * 39));
  const cruise = lerp(CONFIG.rotor.hoverRps, CONFIG.rotor.maxRps, fraction);
  const target = state.status === 'crashed' ? 0 : h.landed ? CONFIG.rotor.idleRps : cruise * wobble;
  h.rotorRps = lerp(h.rotorRps, target, 1 - Math.exp(-dt * (target ? 10 : 5)));
  if (h.rotorRps < 0.01) h.rotorRps = 0;
  h.rotorAngle = (h.rotorAngle + h.rotorRps * TAU * dt) % (5 * TAU);
}

// Hover removes thrust immediately, but the aircraft keeps its momentum.
// The pilot can turn the nose during a flare while coasting straight ahead.
export function brakeTime(speed) {
  return 0.3 + 0.02 * Math.abs(speed);
}

function travel(h, dt) {
  let heading = h.heading;
  const before = h.speed;
  if (!h.level && before) {
    h.brake ??= { heading, deceleration: Math.abs(before) / brakeTime(before) };
    heading = h.brake.heading;
    h.speed = Math.sign(before) * Math.max(0, Math.abs(before) - h.brake.deceleration * dt);
    if (!h.speed) h.brake = null;
  } else {
    h.brake = null;
    h.speed = lerp(before, h.level * CONFIG.speedStep, 1 - Math.exp(-11 * dt));
  }
  const displacement = (h.level ? h.speed : (before + h.speed) / 2) * dt;
  h.x += Math.sin(heading) * displacement;
  h.z -= Math.cos(heading) * displacement;
}

// Taps select a whole step even if the finger lifts between simulation
// ticks. Holding repeats at roughly the time it takes to fly one step.
function selectHeight(h, direction, dt) {
  h.liftRepeat -= dt;
  if (direction && (direction !== h.liftInput || h.liftRepeat <= 0)) {
    h.lift = clamp(h.lift + direction, 0, CONFIG.heights.length - 1);
    h.liftRepeat = 0.36;
  }
  h.liftInput = direction;
}

function approach(state, vertical, throttle) {
  const { heli: h, rope } = state;
  const site = siteBelow(state);
  rope.approach = null;
  if (h.bypass !== site) h.bypass = null;
  if (vertical >= 0 || throttle || h.landing) h.winchHold = false;
  if (!site || vertical > 0 || h.lift > 2) return;
  // A deliberate departure from a lift must work even in first gear.
  if (throttle && (rope.target || h.brake)) h.bypass = site;
  if (h.bypass || throttle || Math.abs(h.level) > 1 || Math.abs(h.speed) > CONFIG.speedStep + 0.1) return;
  if (h.level || h.brake) rope.approach = site;
  h.level = 0;
  if (vertical < 0) h.winchHold = true;
  h.lift = Math.max(1, h.lift);
}

function changeHeight(h, turbulence, dt) {
  const target = Math.min(CONFIG.maxAlt, h.surface.y + CONFIG.clearance + CONFIG.heights[h.lift]);
  const gap = target - h.alt;
  // Follow the relief at a limited rate. Fast approaches can still hit a
  // hillside, and a strong downdraft can overpower the climb.
  const climb = 11 * (1 - 0.72 * turbulence);
  const descent = h.height < 4 && h.surface.land ? 5 : 10;
  const delta = clamp(gap, -descent * dt, climb * dt);
  h.vertical = delta / dt;
  h.alt += delta;
}

export function fly(state, input, dt) {
  const h = state.heli;
  const turn = Number(input.down('KeyD', 'ArrowRight')) - Number(input.down('KeyA', 'ArrowLeft'));
  const vertical = Number(input.down('KeyR')) - Number(input.down('KeyF'));
  const throttle = Number(input.down('KeyW', 'ArrowUp')) - Number(input.down('KeyS', 'ArrowDown'));
  if (h.landed) {
    if (vertical <= 0 || state.fuel <= 0) return;
    h.landed = false;
  }

  const yawRate = turn * CONFIG.turnDegPerSec * Math.PI / 180;
  h.heading += yawRate * dt;
  if (input.pressed('KeyL') && h.surface.land && h.height <= CONFIG.rope.maxHeight) h.landing = true;
  if (vertical > 0 || throttle) h.landing = false;
  h.repeat -= dt;
  if (input.down('Space') || h.landing) {
    h.level = 0;
    h.bypass = null;
  } else if (throttle && (throttle !== h.throttle || h.repeat <= 0 || input.pressed('KeyW') || input.pressed('KeyS'))) {
    h.level = clamp(h.level + throttle, -CONFIG.speedLevels, CONFIG.speedLevels);
    h.repeat = h.throttle === throttle ? 0.19 : 0.36;
  }
  h.throttle = throttle;
  if (input.pressed('KeyR') || input.pressed('KeyF')) h.liftInput = 0;
  // Assisted landing finishes the flare before committing to touchdown.
  if (h.landing) h.lift = h.speed ? Math.max(1, h.lift) : 0;
  else selectHeight(h, h.winchHold && vertical < 0 ? 0 : vertical, dt);
  approach(state, vertical, throttle);
  travel(h, dt);
  changeHeight(h, state.turbulence, dt);
  // The nose points along local +Z, so positive roll lowers the right
  // skid (-X). Scale down the coordinated bank for the arcade turn rate.
  // Signed speed lets the craft yaw level in hover and bank into reverse arcs.
  const bank = 0.25 * Math.atan2(h.speed * yawRate, 9.81);
  h.roll = lerp(h.roll, bank, 1 - Math.exp(-7 * dt));
  h.pitch = lerp(h.pitch, h.speed * (h.brake ? -0.005 : 0.007), 1 - Math.exp(-6 * dt));
}
