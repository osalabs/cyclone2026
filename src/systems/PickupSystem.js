import { CONFIG } from '../config.js';
import { clamp, distance } from './utils.js';

const points = { crate: 500, person: 125 };

export function rescueRadius(target) {
  return target.kind === 'crate' ? CONFIG.rope.crateRadius : CONFIG.rope.personRadius;
}

function heightAbove(h, site) {
  return h.alt - CONFIG.clearance - site.y;
}

// Allow first gear in either direction, including the last part of a
// glide. Selecting hover while still moving fast doesn't bypass the limit.
export function canWinchAtSpeed(heli) {
  return Math.abs(heli.level) <= 1 && Math.abs(heli.speed) <= CONFIG.speedStep + 0.1;
}

// Keep the pickup area centered on the skids while the outboard hoist
// rotates around them. The offset is in world axes, relative to the hoist.
function cableOffset(heli, site) {
  const { sideOffset, mountY, hookHeight } = CONFIG.rope;
  return {
    x: site.x - heli.x - sideOffset * Math.cos(heli.heading),
    y: site.y + hookHeight[site.kind] - heli.alt - mountY,
    z: site.z - heli.z - sideOffset * Math.sin(heli.heading),
  };
}

// The shadow, approach assist and cable all use the same ground position.
export function siteBelow({ heli, world, rope }, margin = 0) {
  if (heli.landed || heli.landing) return;
  // Start only inside the clearing. Let the hook finish reaching across
  // a grazing pass while the load is still within preview distance.
  const eligible = site => {
    const slack = rope.target === site ? CONFIG.rope.previewMargin : margin;
    return !site.saved && distance(site, heli) <= rescueRadius(site) + slack;
  };
  return world.crates.find(eligible) ?? world.refugees.find(eligible);
}

function winchTarget(state) {
  const { heli } = state;
  if (!canWinchAtSpeed(heli) || heli.vertical > 0.1) return;
  const site = siteBelow(state);
  if (!site) return;
  const height = heightAbove(heli, site);
  if (height >= CONFIG.rope.minHeight - 1e-6 && height <= CONFIG.rope.maxHeight + 1e-6) return site;
}

// Move the unloaded hook in world axes relative to the hoist. This lets
// it swing from the vertical preview toward the load without snapping.
function moveHook(rope, goal, step) {
  const p = rope.offset;
  const dx = goal.x - p.x, dy = goal.y - p.y, dz = goal.z - p.z;
  const remaining = Math.hypot(dx, dy, dz);
  if (remaining <= step) Object.assign(p, goal);
  else {
    p.x += dx * step / remaining;
    p.y += dy * step / remaining;
    p.z += dz * step / remaining;
  }
  rope.length = Math.hypot(p.x, p.y, p.z);
  return remaining <= step;
}

const stowed = { x: 0, y: 0, z: 0 };

function preview(state, dt) {
  const { heli, rope } = state;
  const { previewMargin, previewLength, dropSpeed } = CONFIG.rope;
  const site = siteBelow(state, previewMargin);
  if (!site) return false;
  // Leave the hook hanging clear of the load. Speed, height and precise
  // alignment are checked separately before any attachment or sound.
  const length = Math.min(previewLength, -cableOffset(heli, site).y - 0.85);
  if (length <= 0) return false;
  rope.phase = 'preview';
  moveHook(rope, { x: 0, y: -length, z: 0 }, dropSpeed * dt);
  return true;
}

function attach(state) {
  const { rope } = state;
  const site = rope.target;
  const crate = site.kind === 'crate';
  // Contact secures the load, even if the aircraft crashes during haul.
  site.saved = true;
  if (crate) state.cratesCollected++;
  else state.refugeesSaved++;
  state.score += points[site.kind];
  state.sounds.push(crate ? 'pickupCrateAttach' : 'pickupRefugeeAttach');
  rope.phase = 'haul';
  rope.haulStart = { ...rope.offset, length: rope.length };
}

function haul(state, dt) {
  const { heli, rope } = state;
  // Reel in the cable that was paid out at contact. The load follows
  // the hoist from here on, independent of its old ground position.
  const start = rope.haulStart;
  rope.progress = Math.min(1, rope.progress + dt * CONFIG.rope.haulSpeed / Math.max(3, start.length));
  const remaining = 1 - rope.progress;
  const swing = remaining ** 3;
  const lag = clamp(heli.speed * 0.08, -1.4, 1.4) * 4 * rope.progress * remaining;
  rope.offset.x = start.x * swing - Math.sin(heli.heading) * lag;
  rope.offset.z = start.z * swing + Math.cos(heli.heading) * lag;
  rope.offset.y = start.y * remaining;
  rope.length = Math.hypot(rope.offset.x, rope.offset.y, rope.offset.z);
  if (remaining) return;

  const crate = rope.target.kind === 'crate';
  state.notice = (crate ? 'Medical crate' : 'Survivor rescued') + '  +' + points[rope.target.kind];
  state.noticeTime = 2.1;
  const cue = crate ? 'pickupCrateComplete' : 'pickupRefugeeComplete';
  state.sounds.push(crate && state.cratesCollected === CONFIG.crateCount ? 'cargoReady' : cue);
  rope.target = rope.haulStart = null;
  rope.phase = 'idle';
  rope.progress = 0;
}

export function updateWinch(state, dt) {
  const { heli, rope } = state;
  if (rope.phase === 'haul') return haul(state, dt);
  const { dropSpeed, retractSpeed } = CONFIG.rope;
  const next = winchTarget(state);
  if (rope.target && rope.target !== next) {
    rope.target = null;
    rope.phase = 'retract';
    rope.progress = 0;
  }
  if (!next && rope.phase !== 'retract') {
    if (preview(state, dt) || rope.phase === 'idle') return;
    rope.phase = 'retract';
  }
  if (rope.phase === 'retract') {
    if (moveHook(rope, stowed, retractSpeed * dt)) rope.phase = 'idle';
    return;
  }
  if (!rope.target) {
    rope.target = next;
    rope.phase = 'drop';
    rope.progress = 0;
  }

  if (moveHook(rope, cableOffset(heli, next), dropSpeed * dt)) attach(state);
}
