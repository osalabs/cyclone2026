import { CONFIG } from '../config.js';
import { clamp, distance } from '../systems/utils.js';

export function nearestIsland(world, pos) {
  return world.islands.reduce((a, b) => distance(pos, a) < distance(pos, b) ? a : b);
}

// Same diagonal and triangle interpolation as the terrain buffer and chart.
export function groundAt(world, x, z) {
  const { n, size, h } = world;
  const u = clamp((x / size + 0.5) * (n - 1), 0, n - 1);
  const v = clamp((z / size + 0.5) * (n - 1), 0, n - 1);
  const i = Math.min(n - 2, Math.floor(u));
  const j = Math.min(n - 2, Math.floor(v));
  const p = j * n + i;
  const a = u - i, b = v - j;
  return a + b <= 1
    ? h[p] * (1 - a - b) + h[p + 1] * a + h[p + n] * b
    : h[p + n + 1] * (a + b - 1) + h[p + 1] * (1 - b) + h[p + n] * (1 - a);
}

export function surfaceAt(world, pos) {
  const pad = world.helipads.find(p => distance(pos, p) <= p.radius);
  const ground = groundAt(world, pos.x, pos.z);
  return { pad, land: ground > 0, y: pad ? pad.y + CONFIG.padHeight : Math.max(0, ground) };
}
