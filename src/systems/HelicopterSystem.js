import { CONFIG } from '../config.js';
import { winchTarget } from './PickupSystem.js';
import { clamp, lerp, TAU } from './utils.js';

export function spawnHelicopter(world) {
  const pad = world.base;
  const surface = { land: true, y: pad.y + CONFIG.padHeight, pad };
  return {
    x: pad.x, z: pad.z, alt: surface.y + CONFIG.clearance,
    heading: -Math.PI / 2, speed: 0, level: 0, vertical: 0,
    rotorRps: 0, rotorAngle: 0,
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
  const target = h.landed || state.status === 'crashed' ? 0 : cruise * wobble;
  h.rotorRps = lerp(h.rotorRps, target, 1 - Math.exp(-dt * (target ? 10 : 5)));
  if (h.rotorRps < 0.01) h.rotorRps = 0;
  h.rotorAngle = (h.rotorAngle + h.rotorRps * TAU * dt) % (5 * TAU);
}

// Clockwise from north. Tap for one gear, hold to repeat. Space brakes
// independently of throttle so the pilot can line up a winch in one move.
export function fly(state, input, dt) {
  const h = state.heli;
  const turn = Number(input.down('KeyD', 'ArrowRight')) - Number(input.down('KeyA', 'ArrowLeft'));
  const ascend = input.down('KeyR');
  const descend = input.down('KeyF');
  const throttle = Number(input.down('KeyW', 'ArrowUp')) - Number(input.down('KeyS', 'ArrowDown'));
  if (h.landed) {
    if (!ascend || state.fuel <= 0) return;
    h.landed = false;
  }

  const yawRate = turn * CONFIG.turnDegPerSec * Math.PI / 180;
  h.heading += yawRate * dt;

  if (input.pressed('KeyL') && h.surface.land && h.height <= CONFIG.rope.maxHeight) h.landing = true;
  if (ascend || throttle) h.landing = false;
  h.repeat -= dt;
  if (input.down('Space') || h.landing) {
    h.level = 0;
    h.speed = 0;
  } else if (throttle && (throttle !== h.throttle || h.repeat <= 0)) {
    h.level = clamp(h.level + throttle, -CONFIG.speedLevels, CONFIG.speedLevels);
    h.repeat = h.throttle === throttle ? 0.19 : 0.36;
  }
  h.throttle = throttle;
  h.speed = lerp(h.speed, h.level * CONFIG.speedStep, 1 - Math.exp(-11 * dt));
  if (Math.abs(h.speed) < 0.02) h.speed = 0;
  h.x += Math.sin(h.heading) * h.speed * dt;
  h.z -= Math.cos(h.heading) * h.speed * dt;
  // A pilot holding descend to find the pickup height should not land
  // halfway through the lift. Release and press again after the rescue.
  if (!descend || ascend || throttle || h.landing) h.winchHold = false;
  else if (h.height <= 4.7 && winchTarget(state)) {
    h.winchHold = true;
    h.vertical = Math.max(0, h.vertical);
  }
  const lowering = (descend && !h.winchHold) || h.landing;
  const rate = ascend ? 10 : lowering ? (h.height < 4 && h.surface.land ? -4 : -9) : 0;
  h.vertical = lerp(h.vertical, rate, 1 - Math.exp(-15 * dt));
  h.alt = Math.min(CONFIG.maxAlt, h.alt + h.vertical * dt);
  // The nose points along local +Z, so positive roll lowers the right
  // skid (-X). Scale down the coordinated bank for the arcade turn rate.
  // Signed speed lets the craft yaw level in hover and bank into reverse arcs.
  const bank = 0.25 * Math.atan2(h.speed * yawRate, 9.81);
  h.roll = lerp(h.roll, bank, 1 - Math.exp(-7 * dt));
  h.pitch = lerp(h.pitch, h.speed * 0.007, 1 - Math.exp(-6 * dt));
}
