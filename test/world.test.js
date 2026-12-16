import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { generateWorld } from '../src/world/WorldGen.js';
import { groundAt, nearestIsland, surfaceAt } from '../src/world/Surface.js';
import { distance, TAU } from '../src/systems/utils.js';
import { rescueRadius } from '../src/systems/PickupSystem.js';
import { createMission } from '../src/systems/Mission.js';
import { stormPosition } from '../src/systems/CycloneSystem.js';

test('seed and round reproduce the complete world, with different later rounds', () => {
  const world = generateWorld('ZXRESCUE');
  assert.deepEqual(generateWorld('ZXRESCUE'), world);
  assert.notDeepEqual(generateWorld('ZXRESCUE', 2).crates, world.crates);
  assert.notDeepEqual(generateWorld('another').h, world.h);
});

test('seeds vary the number, spacing and relief of the islands', () => {
  const patterns = new Set(), profiles = new Set(), counts = new Set();
  let isolated = 0, grouped = 0, extended = 0;
  for (let i = 0; i < 60; i++) {
    const w = generateWorld('coasts' + i);
    patterns.add(w.pattern);
    counts.add(w.islands.length);
    const gaps = w.islands.map(p => Math.min(...w.islands.filter(q => p !== q).map(q => distance(p, q))));
    if (Math.min(...gaps) > 150) isolated++;
    if (Math.min(...gaps) < 110) grouped++;
    for (const p of w.islands.slice(1)) {
      profiles.add(p.profile);
      const summits = [];
      for (let z = -15; z <= 15; z += 3) {
        for (let x = -15; x <= 15; x += 3) summits.push(groundAt(w, p.x + x, p.z + z));
      }
      if (p.profile === 'spit') assert.ok(Math.max(...summits) < 3);
      if (p.profile === 'mesa' && p.radius > 28) assert.ok(Math.max(...summits) > 4);
    }
    const targets = [...w.crates, ...w.refugees];
    if (targets.some(t => distance(t, w.islands[t.islandId]) > 17)) extended++;
  }
  assert.equal(patterns.size, 4);
  assert.equal(profiles.size, 6);
  assert.equal(counts.size, 4);
  assert.ok(isolated >= 6 && grouped >= 12, 'Varied spacing between neighboring islands');
  assert.ok(extended >= 20, 'Crews should have to check the headlands');
});

test('finished coastlines form separate islands with dry centers and open water at the edges', () => {
  for (let i = 0; i < 80; i++) {
    const seed = i ? 'T' + i : 'ZXRESCUE';
    const { n, h, islands, size } = generateWorld(seed);
    const land = Uint8Array.from(h, y => Number(y > 0));
    const areas = [];
    const grid = x => Math.round((x / size + 0.5) * (n - 1));
    assert.ok(islands.length >= 12 && islands.length <= 15);
    for (const island of islands) {
      const start = grid(island.z) * n + grid(island.x);
      assert.equal(land[start], 1, seed + ' missing or merged ' + island.name);
      const stack = [start];
      land[start] = 0;
      let area = 0;
      while (stack.length) {
        area++;
        const p = stack.pop();
        const col = p % n, row = Math.floor(p / n);
        assert.ok(Math.min(col, n - col - 1, row, n - row - 1) >= 4, seed);
        // The rendered mesh splits cells along the northeast diagonal.
        for (const next of [p + 1, p - 1, p + n, p - n, p + n - 1, p - n + 1]) {
          if (!land[next]) continue;
          stack.push(next);
          land[next] = 0;
        }
      }
      areas.push(area);
    }
    assert.ok(!land.includes(1), seed + ' unclaimed land');
    // Measure actual connected shorelines after grading. Radii alone
    // missed the previous regression where all islands had a large core.
    const share = areas.reduce((a, b) => a + b) / land.length;
    assert.ok(share > 0.012 && share < 0.075, seed + ' land fraction ' + share);
    assert.ok(Math.max(...areas) / Math.min(...areas) >= 8, seed + ' similar island areas');
  }
});

test('crowded islands still have room for a building at each fuel stop', () => {
  for (const seed of ['T520', 'T715', 'T759', 'T844', 'T970']) {
    const { helipads, buildings } = generateWorld(seed);
    for (const pad of helipads.slice(1)) {
      assert.ok(buildings.some(b => b.islandId === pad.islandId), seed + ' ' + pad.islandName);
    }
  }
});

test('250 archipelagos have dry, graded, separated sites, reachable fuel and clear approaches', () => {
  for (let i = 0; i < 250; i++) {
    const seed = i ? 'T' + i : 'ZXRESCUE';
    const world = generateWorld(seed);
    const { crates, refugees, base, helipads, buildings, trees, islands } = world;
    const targets = [...crates, ...refugees, ...helipads];
    assert.equal(crates.length, CONFIG.crateCount);
    assert.equal(new Set(crates.map(c => c.islandId)).size, CONFIG.crateCount);
    assert.ok(crates.every(c => c.islandId !== base.islandId));
    assert.ok(crates.some(c => distance(c, base) <= 267), seed);
    assert.equal(new Set(islands.map(s => s.name)).size, islands.length);
    assert.ok(refugees.length >= 12 && refugees.length <= 16);
    const inhabited = new Set(refugees.map(c => c.islandId)).size;
    assert.ok(inhabited >= 9 && inhabited <= 11);
    for (const kind of ['cottage', 'lodge', 'house', 'hangar', 'tower']) {
      assert.ok(buildings.some(b => b.kind === kind), seed + ': ' + kind);
    }
    assert.equal(helipads.length, 3);
    assert.ok(distance(helipads[1], helipads[2]) > 520);
    assert.ok(helipads.slice(1).every(p => distance(p, base) >= 262));
    for (const p of helipads) {
      assert.ok(buildings.some(b => b.islandId === p.islandId), seed);
      assert.equal(surfaceAt(world, p).pad, p);
    }
    for (const t of targets) {
      const r = t.radius ?? rescueRadius(t);
      assert.ok(t.y > 0 && Math.max(Math.abs(t.x), Math.abs(t.z)) + r < world.size / 2 - 12, seed);
      assert.ok(targets.every(o => o === t || distance(t, o) >= 11.9), seed);
      // A return from any site at +3 must fit the low-fuel reserve
      // with ten seconds left to line up the landing at home.
      const trip = distance(t, base) / (CONFIG.speedStep * 3) + 10;
      assert.ok(trip * 0.71 < CONFIG.fuelWarning, seed);
      assert.equal(nearestIsland(world, t).id, t.islandId);
      assert.ok(trees.every(o => distance(t, o) > r + 0.85 + o.scale * 1.1), seed);
      assert.ok(buildings.every(o => distance(t, o) > r + Math.hypot(o.width, o.depth) / 2 + 1), seed);
      for (let a = 0; a < 48; a++) {
        const angle = a * TAU / 48;
        const y = groundAt(world, t.x + Math.sin(angle) * r, t.z + Math.cos(angle) * r);
        assert.ok(Math.abs(y - t.y) < 0.001, seed + ' ' + t.kind);
      }
    }
    for (const t of trees) {
      assert.ok(Math.abs(groundAt(world, t.x, t.z) - t.y) < 0.001);
      assert.equal(nearestIsland(world, t).id, t.islandId);
    }
    for (const b of buildings) {
      assert.equal(nearestIsland(world, b).id, b.islandId);
      const c = Math.cos(b.rotation), s = Math.sin(b.rotation);
      // Include every rotated corner, edges and interior. Checking just
      // the center misses a slope cutting through a neighboring building.
      for (let i = -6; i <= 6; i++) {
        for (let j = -6; j <= 6; j++) {
          const x = i * b.width / 12, z = j * b.depth / 12;
          const y = groundAt(world, b.x + x * c + z * s, b.z - x * s + z * c);
          assert.ok(Math.abs(y - b.y) < 0.001, seed + ' ' + b.kind + ' on ' + b.islandName);
        }
      }
    }
  }
});

test('storm never covers base and stays continuous', () => {
  for (let i = 1; i <= 30; i++) {
    const { storm, world } = createMission('S' + i, { round: i, lives: 3 });
    let point = storm;
    for (let sec = 0; sec <= CONFIG.timeLimitSec; sec += 0.5) {
      const next = stormPosition(storm, sec);
      assert.ok(distance(world.base, next) > CONFIG.cyclone.mid + world.base.radius);
      assert.ok(distance(point, next) < 9);
      assert.ok(Math.abs(next.x) < world.size / 2 && Math.abs(next.z) < world.size / 2);
      point = next;
    }
  }
});
