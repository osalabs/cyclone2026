import { CONFIG } from '../config.js';
import { RNG } from '../engine/RNG.js';
import { clamp, distance, lerp, TAU } from '../systems/utils.js';
import { groundAt, nearestIsland } from './Surface.js';
import { connectCoasts, hasVillage, isCay, layout, opposite, remote, sculpt } from './Geography.js';

function offset(center, angle, r) {
  return { x: center.x + Math.cos(angle) * r, z: center.z + Math.sin(angle) * r };
}

// Grade the entire footprint, feather the edge and keep all consumers
// (ground physics, placed objects and scenery) on that same height field.
function grade(world, site, radius, finish = false) {
  const { n, size, h } = world;
  const step = size / (n - 1);
  const col = (site.x + size / 2) / step, row = (site.z + size / 2) / step;
  const reach = radius + Math.SQRT2 * step;
  const span = Math.ceil((reach + 2.5) / step);
  const level = site.y ?? Math.max(0.85, groundAt(world, site.x, site.z));
  for (let j = Math.max(0, Math.floor(row) - span); j <= Math.min(n - 1, row + span); j++) {
    for (let i = Math.max(0, Math.floor(col) - span); i <= Math.min(n - 1, col + span); i++) {
      const d = Math.hypot(i - col, j - row) * step;
      const p = j * n + i;
      if (finish) {
        if (d <= reach) h[p] = level;
      } else if (d <= reach + 2.5) {
        h[p] = lerp(level, h[p], clamp((d - reach) / 2.5));
      }
    }
  }
  site.y = groundAt(world, site.x, site.z);
}

// Dimensions are shared by placement, collision checks and the models.
const footprints = {
  tower: [3, 3, 8.6],
  hangar: [7, 5, 4.7],
  cottage: [3.1, 3, 2.95],
  house: [4.6, 3.6, 3.9],
  lodge: [5.3, 4, 6.15],
};
const homes = ['cottage', 'house', 'lodge'];

function populate(world, island, rng, cargo, pad, people) {
  const reservations = [];
  const clearings = [];
  const clearing = (site, radius) => {
    grade(world, site, radius);
    clearings.push({ site, radius });
  };
  const reserve = (site, radius) => reservations.push({ ...site, radius });
  const clear = (p, radius) => reservations.every(q => distance(p, q) >= q.radius + radius);
  const site = (p, kind) => ({ ...p, kind, islandId: island.id, islandName: island.name });
  const home = island.id === 0;
  const axis = rng.range(0, TAU);
  const compact = !hasVillage(island);
  const paired = people + Number(cargo) === 2;
  // Follow an arm of the island when there's room for a whole clearing.
  // Pull back toward the village when this bearing opens into a cove.
  function searchSite(angle, min) {
    if (compact) {
      const d = paired ? 6.45 : rng.range(0, isCay(island) ? 0.8 : 4.5);
      return offset(island, angle, d);
    }
    const reach = rng.range(min, Math.min(23, island.radius * 0.61));
    for (let d = reach; d > 13; d -= 2) {
      const p = offset(island, angle, d);
      if (Math.max(Math.abs(p.x), Math.abs(p.z)) > world.size / 2 - 17) continue;
      if (groundAt(world, p.x, p.z) >= 2) return p;
    }
    return offset(island, angle, Math.min(reach, 13));
  }
  if (pad) {
    const p = site(offset(island, axis, cargo ? 6 : 0), home ? 'base' : 'pad');
    p.radius = home ? 5 : 4;
    clearing(p, p.radius);
    reserve(p, p.radius + 2);
    world.helipads.push(p);
  }
  if (cargo) {
    const c = site(searchSite(axis + Math.PI, pad ? 6 : 3), 'crate');
    clearing(c, CONFIG.rope.crateRadius);
    reserve(c, 5.4);
    world.crates.push(c);
  }
  // People occupy opposite clearings away from fuel pads and cargo.
  for (let i = 0; i < people; i++) {
    const phi = compact && cargo ? axis : axis + (i ? -1 : 1) * Math.PI / 2;
    const person = site(searchSite(phi, 13), 'person');
    person.style = rng.int(0, 7);
    clearing(person, CONFIG.rope.personRadius);
    reserve(person, 6.2);
    world.refugees.push(person);
  }
  const buildingCount = home ? 4 : isCay(island) ? 0 : compact ? rng.int(0, 1) : rng.int(2, 4);
  const orientation = home ? 0.12 : rng.range(-0.65, 0.65);
  // Each graded footprint needs the vertices of every triangle it
  // touches. Reserve a grid diagonal on both sides of the gap.
  const gap = 2 * Math.SQRT2 * world.size / (world.n - 1);
  const village = [];
  for (let i = 0; i < 124 && village.length < buildingCount; i++) {
    // If a small island is crowded, try the gaps between rescue sites
    // on the guaranteed dry interior before giving up on a village.
    const fallback = i >= 120 && village.length === 0 && !compact;
    const p = fallback ? offset(island, axis + (i - 120 + 0.5) * TAU / 4, 16.5)
      : home && i < 3 ? [{ x: -12, z: -7 }, { x: 10, z: -8 }, { x: -12, z: 5 }][i]
      : offset(island, rng.range(0, TAU), rng.range(8, island.radius * 0.84));
    if (!clear(p, 4.2) || groundAt(world, p.x, p.z) < (fallback ? 0.5 : 1.67)) continue;
    if (nearestIsland(world, p) !== island) continue;
    const kind = home ? ['hangar', 'tower', 'lodge', 'cottage'][village.length]
      : fallback || compact ? 'cottage' : homes[(village.length + island.style) % homes.length];
    const b = site(p, kind);
    [b.width, b.depth, b.height] = footprints[kind];
    const radius = Math.hypot(b.width, b.depth) * 0.5;
    if (clearings.some(c => distance(c.site, b) <= radius + c.radius + gap)) continue;
    b.rotation = orientation + (home ? 0 : rng.range(-0.12, 0.12));
    b.style = (island.style + village.length) % 4;
    clearing(b, radius);
    reserve(b, 4.4);
    village.push(b);
    world.buildings.push(b);
  }
  // Restore all flat surfaces after blending the surrounding slopes.
  for (const { site, radius } of clearings) grade(world, site, radius, true);
  const target = Math.floor(island.radius * rng.range(0.58, 0.96) * (compact ? 0.5 : 1));
  for (let i = 0, count = 0; i < 260 && count < target; i++) {
    const p = offset(island, rng.range(0, TAU), island.radius * Math.sqrt(rng.next()));
    const y = groundAt(world, p.x, p.z);
    if (y < 0.45 || !clear(p, 1.85) || nearestIsland(world, p) !== island) continue;
    const kind = y < 1.7 || (island.style === 0 && y < 3) ? 'palm' : island.style === 2 ? 'pine' : 'broad';
    const scale = rng.range(0.72, 1.24);
    const tree = { ...site(p, kind), scale, rotation: rng.range(0, TAU), y };
    tree.height = scale * (kind === 'palm' ? 5.1 : kind === 'pine' ? 5 : 3.8);
    world.trees.push(tree);
    reserve(tree, 1.55);
    count++;
  }
}

function fuelSites(islands, rng) {
  // A shared cargo site can move a pad up to 6 m off center.
  const options = islands.filter(p => hasVillage(p) && remote(p));
  const pairs = [];
  for (const a of options) {
    for (const b of options) {
      if (b.id > a.id && opposite(a, b)) pairs.push([0, a.id, b.id]);
    }
  }
  return rng.pick(pairs);
}

function cargoSites(islands, rng) {
  const candidates = islands.slice(1);
  const nearby = candidates.filter(p => distance(p, islands[0]) <= 244);
  const chosen = [rng.pick(nearby)];
  while (chosen.length < CONFIG.crateCount) {
    // Favor exploring new stretches of the map without guaranteeing
    // cargo on the outermost islands or on either fuel island.
    const remaining = candidates.filter(p => !chosen.includes(p));
    const weights = remaining.map(p => Math.min(...chosen.map(q => distance(p, q))));
    let roll = rng.range(0, weights.reduce((sum, w) => sum + w, 0));
    const next = weights.findIndex(w => (roll -= w) < 0);
    chosen.push(remaining[next]);
  }
  return chosen.map(p => p.id);
}

export function generateWorld(seedText, round = 1) {
  const rng = new RNG(seedText + '/round/' + round);
  const n = CONFIG.terrainResolution;
  const { islands, pattern } = layout(rng.fork('layout'));
  const world = {
    seed: rng.seedText, n, size: CONFIG.worldSize, h: new Float32Array(n * n).fill(-6),
    islands, pattern, crates: [], refugees: [], helipads: [], trees: [], buildings: [],
  };
  for (const island of islands) sculpt(world, island, rng.fork('coast' + island.id));
  connectCoasts(world);
  const crates = cargoSites(islands, rng.fork('cargo'));
  const pads = fuelSites(islands, rng.fork('fuel'));
  const people = rng.fork('people');
  // A cay may hold a person or supplies. A small island can take a
  // second pickup on its opposite shore. Leave the villages unconstrained.
  const eligible = islands.slice(1).filter(p => !isCay(p) || !crates.includes(p.id));
  function sample(pool, count) {
    const ids = pool.map(p => p.id);
    return Array.from({ length: Math.min(count, ids.length) },
      () => ids.splice(people.int(0, ids.length - 1), 1)[0]);
  }
  const occupied = sample(eligible, people.int(9, 11));
  const double = eligible.filter(p => !isCay(p) && (hasVillage(p) || !crates.includes(p.id)));
  const pairs = sample(double.filter(p => occupied.includes(p.id)), people.int(3, 5));
  // When a lot of the occupied islands are tiny, spread the remaining
  // rescues to unused islands instead of grading two overlapping sites.
  const missing = 12 - occupied.length - pairs.length;
  if (missing > 0) occupied.push(...sample(eligible.filter(p => !occupied.includes(p.id)), missing));
  for (const island of islands) {
    const id = island.id;
    const count = Number(occupied.includes(id)) + Number(pairs.includes(id));
    populate(world, island, rng.fork('sites' + id), crates.includes(id), pads.includes(id), count);
  }
  world.base = world.helipads[0];
  return world;
}
