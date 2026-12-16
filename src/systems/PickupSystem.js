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

// Both the descent hold and the cable use the same hover envelope.
export function winchTarget({ heli, world }) {
  if (heli.landed || heli.landing || heli.level || Math.abs(heli.speed) > 1) return;
  const eligible = site => {
    if (site.saved || distance(site, heli) > rescueRadius(site)) return false;
    const height = heightAbove(heli, site);
    return height >= CONFIG.rope.minHeight - 1e-6 && height <= CONFIG.rope.maxHeight + 1e-6;
  };
  return world.crates.find(eligible) ?? world.refugees.find(eligible);
}

// Store rope progress separately from each immutable ground location.
// Interrupting the lift can never leave an objective in mid-air or at sea.
export function updateWinch(state, dt) {
  const { heli, rope } = state;
  const { dropSpeed, retractSpeed, haulSpeed } = CONFIG.rope;
  const next = winchTarget(state);
  if (rope.target && rope.target !== next) {
    // Retract along the diagonal the hook was following. Hanging the
    // same length vertically would bury the hook on a low approach.
    rope.release = cableOffset(heli, rope.target);
    if (rope.phase === 'haul') {
      rope.release.x *= rope.swing;
      rope.release.z *= rope.swing;
      rope.release.y *= 1 - rope.progress;
    }
    rope.target = null;
    heli.winchHold = false;
    rope.phase = 'retract';
    rope.progress = 0;
  }
  if (rope.phase === 'retract') {
    rope.length = Math.max(0, rope.length - retractSpeed * dt);
    if (!rope.length) rope.phase = 'idle';
    return;
  }
  if (!next) return;
  if (!rope.target) {
    rope.target = next;
    rope.phase = 'drop';
    rope.length = 0;
    rope.progress = 0;
  }

  const crate = next.kind === 'crate';
  const { x, y: vertical, z } = cableOffset(heli, next);
  const lateral = Math.hypot(x, z);
  const length = Math.hypot(lateral, vertical);
  const cue = crate ? 'pickupCrate' : 'pickupRefugee';
  if (rope.phase === 'drop') {
    rope.length = Math.min(length, rope.length + dt * dropSpeed);
    if (rope.length >= length) {
      rope.phase = 'haul';
      rope.progress = 0;
      rope.swing = 1;
      state.sounds.push(cue + 'Attach');
    }
  } else {
    rope.progress = Math.min(1, rope.progress + dt * haulSpeed / Math.max(3, length));
    // A hanging load swings underneath the pulley before it reaches the
    // cabin. Dampen its lateral offset faster than the vertical rise.
    const remaining = 1 - rope.progress;
    rope.swing = remaining ** 3;
    rope.length = Math.hypot(lateral * rope.swing, vertical * remaining);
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
