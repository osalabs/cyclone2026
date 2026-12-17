import { CONFIG } from '../config.js';
import { distance } from './utils.js';

export function rescueRadius(target) {
  return target.kind === 'crate' ? CONFIG.rope.crateRadius : CONFIG.rope.personRadius;
}

function heightAbove(h, site) {
  return h.alt - CONFIG.clearance - site.y;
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
  // A grazing first-gear pass can coast about 0.2 m outside the clearing
  // as the skids settle. Allow that motion only after acquiring the site.
  const eligible = site => {
    const slack = rope.approach === site || rope.target === site ? 0.3 : 0;
    return !site.saved && distance(site, heli) <= rescueRadius(site) + Math.max(margin, slack);
  };
  return world.crates.find(eligible) ?? world.refugees.find(eligible);
}

function winchTarget(state) {
  const { heli } = state;
  if (heli.level || Math.abs(heli.speed) > 1 || heli.vertical > 0.1) return;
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
  if (!site || site === heli.bypass) return false;
  // Leave the hook hanging clear of the load. Speed, height and precise
  // alignment are checked separately before any attachment or sound.
  const length = Math.min(previewLength, -cableOffset(heli, site).y - 0.85);
  if (length <= 0) return false;
  rope.phase = 'preview';
  moveHook(rope, { x: 0, y: -length, z: 0 }, dropSpeed * dt);
  return true;
}

export function updateWinch(state, dt) {
  const { heli, rope } = state;
  const { dropSpeed, retractSpeed, haulSpeed } = CONFIG.rope;
  const next = winchTarget(state);
  if (rope.target && rope.target !== next) {
    rope.target = null;
    heli.winchHold = false;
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

  const crate = next.kind === 'crate';
  const offset = cableOffset(heli, next);
  const { x, y: vertical, z } = offset;
  const cue = crate ? 'pickupCrate' : 'pickupRefugee';
  if (rope.phase === 'drop') {
    if (moveHook(rope, offset, dropSpeed * dt)) {
      rope.phase = 'haul';
      rope.progress = 0;
      rope.swing = 1;
      state.sounds.push(cue + 'Attach');
    }
  } else {
    const length = Math.hypot(x, vertical, z);
    rope.progress = Math.min(1, rope.progress + dt * haulSpeed / Math.max(3, length));
    // A hanging load swings underneath the pulley before it reaches the
    // cabin. Dampen its lateral offset faster than the vertical rise.
    const remaining = 1 - rope.progress;
    rope.swing = remaining ** 3;
    rope.offset.x = x * rope.swing;
    rope.offset.y = vertical * remaining;
    rope.offset.z = z * rope.swing;
    rope.length = Math.hypot(rope.offset.x, rope.offset.y, rope.offset.z);
    if (rope.progress === 1) {
      next.saved = true;
      if (crate) state.cratesCollected++;
      else state.refugeesSaved++;
      const points = crate ? 500 : 125;
      state.score += points;
      state.notice = (crate ? 'Medical crate' : 'Survivor rescued') + '  +' + points;
      state.noticeTime = 2.1;
      state.sounds.push(cue + 'Complete');
      rope.target = null;
      rope.phase = 'idle';
      rope.progress = 0;
    }
  }
}
