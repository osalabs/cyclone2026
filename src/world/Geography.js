import { CONFIG } from '../config.js';
import { clamp, distance, lerp, TAU } from '../systems/utils.js';

const names = ['Anise', 'Beacon', 'Cobalt', 'Dune', 'Ember', 'Fern', 'Gull', 'Haven',
  'Ibis', 'Jade', 'Kestrel', 'Lagoon', 'Mango', 'Nautilus', 'Opal', 'Pandan', 'Quartz',
  'Reef', 'Saffron', 'Tern', 'Umbra', 'Vela', 'Willow', 'Yucca', 'Zephyr'];
// Draw sizes before fitting the islands. A cay has room for one rescue,
// a small island for two. Only full villages can support a fuel stop.
function islandSizes(rng, count) {
  const sizes = [];
  function add(number, lo, hi) {
    for (let i = 0; i < number; i++) sizes.push(rng.range(lo, hi));
  }
  add(count > 12 ? rng.int(2, 3) : 2, 9, 13.5);
  add(rng.int(2, 4), 18, 26);
  add(rng.int(1, 3), 49, 67);
  add(count - 1 - sizes.length, 29, 42);
  const villages = sizes.filter(radius => radius >= 28);
  const anchors = Array.from({ length: 2 }, () => villages.splice(rng.int(0, villages.length - 1), 1)[0]);
  const other = [...villages, ...sizes.filter(radius => radius < 28)];
  const near = other.splice(rng.int(0, other.length - 1), 1)[0];
  return [...anchors, near, ...other.sort((a, b) => b - a)];
}

export const isCay = island => island.radius < 16;
export const hasVillage = island => island.radius >= 28;
export const remote = island => Math.hypot(island.x, island.z) >= 268;
export const opposite = (a, b) => distance(a, b) >= 532;

// Costs describe the stretches of sea we want to leave open. A low cost
// attracts islands. The open ocean instead favors wide gaps in all directions.
function preference(pattern, u, v) {
  switch (pattern) {
    case 'strait': return Math.abs(Math.abs(u + 65 * Math.sin(v / 125)) - 235);
    case 'gulf': return Math.max(0, u - 0.48 * Math.abs(v) + 94);
    case 'chains': return Math.abs(Math.sin(1.5 * Math.atan2(v, u))) * Math.hypot(u, v);
    default: return 0;
  }
}

function centers(rng, pattern, radii) {
  const angle = rng.range(0, TAU);
  const c = Math.cos(angle), s = Math.sin(angle);
  const half = CONFIG.worldSize / 2;
  const sites = [];
  for (let i = 0; i < 1400; i++) {
    const x = rng.range(-half, half), z = rng.range(-half, half);
    const d = Math.hypot(x, z);
    if (d < 128 || d > 490) continue;
    const cost = preference(pattern, x * c + z * s, z * c - x * s);
    sites.push({ x, z, d, rank: cost + rng.range(0, 108) });
  }
  sites.sort((a, b) => a.rank - b.rank);

  // The first two sites guarantee a feasible fuel pair. The fuel draw
  // later considers every qualifying pair, independent of cargo.
  const spacing = { ocean: rng.range(178, 212), strait: 118, gulf: 105, chains: 94 }[pattern];
  for (const gap of [spacing, spacing * 0.85, 90]) {
    const chosen = [{ x: 0, z: 0, radius: 43 }];
    for (const radius of radii) {
      const site = sites.find(p => {
        if (Math.max(Math.abs(p.x), Math.abs(p.z)) + radius > half - 14) return false;
        if (chosen.length <= 2 && !remote(p)) return false;
        if (chosen.length === 2 && !opposite(chosen[1], p)) return false;
        if (chosen.length === 3 && p.d > 244) return false;
        return chosen.every(q => distance(p, q) >= Math.max(gap, radius + q.radius + 20));
      });
      if (!site) break;
      chosen.push({ x: site.x, z: site.z, radius });
    }
    if (chosen.length === radii.length + 1) return chosen;
  }

  // Bounded fallback for a pathological draw. Even the largest two
  // headlands fit in adjacent cells, with room for open water between.
  const points = [[0, 0], [2, -1], [-2, 1], [0, 1], [1, 2], [-1, -2], [2, 2], [-2, -2],
    [1, -1], [-1, 1], [1, 0], [-2, 0], [-1, 2], [1, -2], [2, 0]];
  return [43, ...radii].map((radius, i) => ({ x: points[i][0] * 164, z: points[i][1] * 164, radius }));
}

export function layout(rng) {
  const pattern = rng.pick(['strait', 'ocean', 'chains', 'gulf']);
  const count = pattern === 'ocean' ? rng.int(12, 13) : rng.int(12, 15);
  const points = centers(rng, pattern, islandSizes(rng.fork('sizes'), count));
  const pool = [...names];
  const islands = points.map((point, id) => {
    const name = id ? pool.splice(rng.int(0, pool.length - 1), 1)[0] : 'Port Aurora';
    const profiles = isCay(point) ? ['spit', 'ridge', 'reef'] : ['bay', 'ridge', 'spit', 'mesa', 'hook'];
    const profile = id ? rng.pick(profiles) : 'harbor';
    return { ...point, id, name, profile, style: rng.int(0, 3), rotation: rng.range(0, TAU) };
  });
  return { islands, pattern };
}

// A tapered headland runs from the interior to a rounded tip. Combining
// these in local island coordinates leaves real inlets between the arms.
function headland(u, v, x, z, width, tip) {
  const t = clamp((u * x + v * z) / (x * x + z * z));
  return lerp(width, tip, t) - Math.sqrt((u - x * t) ** 2 + (v - z * t) ** 2);
}

function coast(profile, u, v) {
  switch (profile) {
    case 'bay':
      return Math.max(headland(u + 0.21, v - 0.34, 0.84, 0.17, 0.35, 0.16),
        headland(u + 0.21, v + 0.33, 0.78, -0.24, 0.34, 0.21),
        headland(u, v, -0.43, 0, 0.44, 0.46));
    case 'ridge':
      return Math.max(headland(u, v, 0.79, 0.14, 0.38, 0.19),
        headland(u, v, -0.77, -0.11, 0.37, 0.17));
    case 'spit':
      return Math.max(headland(u, v, 0.86, -0.09, 0.42, 0.12),
        headland(u, v, -0.53, 0.54, 0.53, 0.17), headland(u, v, -0.34, -0.68, 0.43, 0.19));
    case 'hook':
      return Math.max(headland(u, v, 0.52, 0.48, 0.46, 0.27),
        headland(u - 0.52, v - 0.48, 0.25, -0.86, 0.19, 0.11),
        headland(u, v, -0.62, -0.14, 0.58, 0.31));
    case 'reef':
      return 0.87 - Math.sqrt(u * u + 1.3 * v * v) + 0.08 * Math.sin(6 * v - u);
    case 'mesa':
      return 0.8 - Math.sqrt(u * u + 1.18 * v * v) + 0.12 * Math.cos(v * 6 + u);
    default:
      return Math.max(headland(u, v, 0.35, -0.27, 0.73, 0.5),
        headland(u, v, -0.39, -0.21, 0.6, 0.48), headland(u, v, -0.18, 0.54, 0.67, 0.41));
  }
}

function relief(profile, inland, u, v, height, hills) {
  if (inland <= 0) return 0.34 * inland;
  const beach = Math.min(1.7, inland * (profile === 'spit' ? 0.25 : 0.38));
  const slope = clamp((inland - 4) / 9);
  switch (profile) {
    case 'mesa': return beach + height * clamp((inland - 6 + 4 * u) / 5) * (0.92 + 0.08 * hills);
    case 'ridge': return beach + height * slope * clamp(1 - 2.2 * Math.abs(v - u * 0.18)) * hills;
    case 'spit': return beach + slope * hills * 1.1;
    case 'bay': return beach + height * slope * clamp(0.55 - 1.2 * u) * hills;
    default: return beach + height * slope * hills;
  }
}

export function sculpt(world, island, rng) {
  const { n, h, size } = world;
  const step = size / (n - 1);
  const { radius: r, profile, rotation } = island;
  const c = Math.cos(rotation), s = Math.sin(rotation);
  const core = isCay(island) ? 0.71 * r : hasVillage(island) ? 20 : Math.min(15, 0.74 * r);
  const roughness = Math.min(1, r / 32);
  const phase = rng.range(0, TAU), swell = rng.range(0, TAU);
  const height = island.id ? rng.range(4.2, 7.3) * roughness : 2.5;
  const half = Math.ceil((r + 20) / step);
  const col = Math.round(island.x / step + (n - 1) / 2);
  const row = Math.round(island.z / step + (n - 1) / 2);
  for (let j = Math.max(0, row - half); j <= Math.min(n - 1, row + half); j++) {
    for (let i = Math.max(0, col - half); i <= Math.min(n - 1, col + half); i++) {
      const x = i * step - size / 2 - island.x;
      const z = j * step - size / 2 - island.z;
      const d = Math.sqrt(x * x + z * z);
      if (d > r + 18) continue;
      const u = (x * c + z * s) / r, v = (z * c - x * s) / r;
      const wave = roughness * (1.45 * Math.sin(0.29 * x + phase) + 1.2 * Math.cos(0.34 * z + swell)
        + 0.75 * Math.sin(0.53 * x + 0.39 * z));
      const inland = Math.min(r - d, Math.max(core - d + wave * 0.34, r * coast(profile, u, v) + wave));
      const hills = 0.7 + 0.17 * Math.sin(x * 0.24 + swell) + 0.13 * Math.cos(z * 0.31 + phase);
      const p = j * n + i;
      h[p] = Math.max(h[p], relief(profile, inland, u, v, height, hills));
    }
  }
}

// A noisy sandbar can be cut off by a single submerged triangle. Keep
// only the land connected to the named islands before assigning sites.
export function connectCoasts({ n, size, h, islands }) {
  const seen = new Uint8Array(h.length);
  const queue = new Int32Array(h.length);
  const grid = x => Math.round((x / size + 0.5) * (n - 1));
  const neighbors = [-1, 1, -n, n, 1 - n, n - 1];
  let end = 0;
  for (const island of islands) {
    const p = grid(island.x) + grid(island.z) * n;
    queue[end++] = p;
    seen[p] = 1;
  }
  for (let i = 0; i < end; i++) {
    for (const offset of neighbors) {
      const p = queue[i] + offset;
      if (h[p] > 0 && !seen[p]) {
        seen[p] = 1;
        queue[end++] = p;
      }
    }
  }
  for (let i = 0; i < h.length; i++) {
    if (h[i] > 0 && !seen[i]) h[i] = -0.2;
  }
}
