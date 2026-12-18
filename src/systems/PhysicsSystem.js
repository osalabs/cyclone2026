import { CONFIG } from '../config.js';
import { surfaceAt } from '../world/Surface.js';
import { clamp } from './utils.js';

function hitsBuilding(b, h) {
  const dx = h.x - b.x, dz = h.z - b.z;
  const c = Math.cos(b.rotation), s = Math.sin(b.rotation);
  const x = Math.max(0, Math.abs(c * dx - s * dz) - b.width / 2);
  const z = Math.max(0, Math.abs(s * dx + c * dz) - b.depth / 2);
  return x * x + z * z < 1;
}

// Check the same footprint at skid height for impact and at ground
// height before suggesting a landing.
export function obstacleAt(world, h, bottom) {
  for (const b of world.buildings) {
    if (bottom < b.y + b.height && hitsBuilding(b, h)) return 'Building collision';
  }
  for (const t of world.trees) {
    if (bottom > t.y + t.height) continue;
    const r = 0.85 + t.scale * (t.kind === 'pine' ? 0.85 : 1.1);
    if ((h.x - t.x) ** 2 + (h.z - t.z) ** 2 < r * r) return 'Tree collision';
  }
}

export function resolveFlight(state, dt) {
  const { heli: h, world } = state;
  const limit = world.size / 2;
  const edge = Math.max(Math.abs(h.x), Math.abs(h.z));
  state.edge = edge > limit - 12;
  if (edge >= limit) {
    h.x = clamp(h.x, -limit, limit);
    h.z = clamp(h.z, -limit, limit);
    h.speed = h.level = 0;
  }
  h.surface = surfaceAt(world, h);
  const bottom = h.alt - CONFIG.clearance;
  h.height = Math.max(0, bottom - h.surface.y);
  if (h.landed) return;
  if (!h.surface.land) h.landing = false;

  const impact = obstacleAt(world, h, bottom);
  if (impact) return impact;
  if (h.height > 0.001) return;
  if (!h.surface.land) return 'Sea impact';
  if (h.lift || Math.abs(h.speed) > 2.5) return 'Terrain collision';
  if ((state.previousAlt - h.alt) / dt > 8.5) return 'Hard landing';
  Object.assign(h, { landed: true, landing: false,
    speed: 0, level: 0, pitch: 0, roll: 0, vertical: 0, throttle: 0, brake: null,
    lift: 0, liftInput: 0, liftRepeat: 0, winchHold: false,
    alt: h.surface.y + CONFIG.clearance, height: 0 });
}
