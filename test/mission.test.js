import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import { createMission, stepMission } from '../src/systems/Mission.js';
import { updatePlanes } from '../src/systems/PlaneSystem.js';
import { updateStorm, stormPosition } from '../src/systems/CycloneSystem.js';
import { updateWinch } from '../src/systems/PickupSystem.js';
import { surfaceAt } from '../src/world/Surface.js';
import { pilotKey } from './pilot.js';

function controls(state) {
  let previous = [];
  return (frames, ...held) => {
    const input = {
      down: (...codes) => codes.some(code => held.includes(code)),
      pressed: code => held.includes(code) && !previous.includes(code),
    };
    for (let i = 0; i < frames; i++) {
      stepMission(state, input);
      previous = held;
    }
  };
}

function hover(state, t, height = 5) {
  state.status = 'running';
  state.fuel = 100;
  state.refueling = false;
  const surface = surfaceAt(state.world, t);
  Object.assign(state.heli, { x: t.x, z: t.z, alt: surface.y + CONFIG.clearance + height,
    height, landed: false, surface, level: 0, speed: 0, vertical: 0 });
}

test('five synchronized fuel ticks before takeoff, even with Rise held', () => {
  const s = createMission('fuel'), run = controls(s);
  const steps = [];
  assert.equal(s.fuel, 0);
  for (let i = 0; i < 102; i++) {
    const before = s.fuel;
    run(1, 'KeyR');
    assert.equal(s.heli.rotorRps, 0);
    assert.ok(s.heli.landed);
    if (before !== s.fuel) steps.push([s.fuel, s.sounds.shift()]);
    assert.equal(s.sounds.length, 0);
    assert.equal(s.timeLeft, CONFIG.timeLimitSec);
  }
  assert.deepEqual(steps, [20, 40, 60, 80, 100].map(value => [value, 'fuelTick']));
  assert.equal(s.status, 'ready');
  run(100, 'KeyR');
  assert.ok(Math.abs(s.heli.rotorRps - CONFIG.rotor.hoverRps) < 0.001);
  run(115, 'KeyW');
  assert.ok(s.heli.rotorRps > CONFIG.rotor.hoverRps * 2.2);
  run(60, 'Space');
  assert.ok(Math.abs(s.heli.rotorRps - CONFIG.rotor.hoverRps) < 0.001);
});

test('bank follows lateral acceleration, levels when released and stays neutral in hover', () => {
  for (const dir of [-1, 1]) {
    const s = createMission('bank'), run = controls(s);
    const key = dir === 1 ? 'KeyD' : 'KeyA';
    hover(s, s.world.base, 14);
    run(20, key);
    assert.equal(s.heli.roll, 0);
    run(20, key, 'KeyW');
    const gentle = dir * s.heli.roll;
    assert.ok(gentle > 0);
    run(75, key, 'KeyW');
    assert.ok(dir * s.heli.roll > gentle);
    run(60, 'Space');
    assert.ok(Math.abs(s.heli.roll) < 0.001);
    run(25, key, 'KeyS');
    assert.ok(dir * s.heli.roll < 0);
  }
});

test('no clock on apron, tap and hold gears, brake, turn, reverse, land, refuel', () => {
  const s = createMission('ZXRESCUE'), run = controls(s), h = s.heli;
  run(600);
  assert.equal(s.timeLeft, CONFIG.timeLimitSec);
  assert.equal(s.fuel, CONFIG.fuelMax);
  run(100, 'KeyR');
  assert.ok(h.height > 12);
  const initial = h.heading;
  run(10, 'KeyD');
  assert.ok(h.heading > initial);
  run(1, 'KeyW');
  run(9);
  assert.equal(h.level, 1);
  run(100, 'ArrowUp');
  assert.equal(h.level, 5);
  run(1, 'Space');
  assert.equal(h.speed, 0);
  run(1, 'ArrowDown');
  assert.equal(h.level, -1);
  hover(s, s.world.helipads[1]);
  s.fuel = 25;
  run(1, 'KeyL');
  s.sounds.length = 0;
  run(93);
  assert.ok(s.sounds.includes('fuelTick'));
  assert.ok(h.landed && s.refueling && s.fuel > 25);
  run(225);
  assert.equal(s.fuel, 100);
  assert.equal(s.status, 'running');
});

test('winch cancels cleanly on departure at either phase and awards each pickup exactly once', () => {
  const s = createMission('winch');
  for (const site of [s.world.crates[0], s.world.refugees[0]]) {
    const original = { ...site };
    for (const phase of ['drop', 'haul']) {
      hover(s, site);
      for (let i = 0; i < 90 && s.rope.phase !== phase; i++) updateWinch(s, CONFIG.fixedDt);
      assert.equal(s.rope.phase, phase);
      s.heli.x += 6;
      for (let i = 0; i < 60; i++) updateWinch(s, CONFIG.fixedDt);
      assert.equal(s.rope.phase, 'idle');
      assert.deepEqual(site, original);
    }
    for (const height of [1, 8]) {
      hover(s, site, height);
      updateWinch(s, CONFIG.fixedDt);
      assert.equal(s.rope.phase, 'idle');
    }
    hover(s, site, 6);
    s.heli.x += site.kind === 'crate' ? 3.4 : 4;
    for (let i = 0; i < 200; i++) updateWinch(s, CONFIG.fixedDt);
    assert.ok(site.saved);
  }
  assert.equal(s.score, 625);
  assert.equal(s.cratesCollected, 1);
  assert.equal(s.refugeesSaved, 1);
});

test('cruising past a site never triggers a cable or an attachment sound', () => {
  const s = createMission('ZXRESCUE');
  for (const site of [s.world.crates[0], s.world.refugees[0]]) {
    for (const level of [-5, -2, -1, 1, 2, 5]) {
      hover(s, site, 3);
      Object.assign(s.heli, { level, speed: level * CONFIG.speedStep, heading: 0 });
      for (let i = -50; i <= 50; i++) {
        s.heli.z = site.z + i / 10;
        updateWinch(s, CONFIG.fixedDt);
        assert.equal(s.rope.phase, 'idle');
      }
      assert.equal(s.sounds.length, 0);
      assert.ok(!site.saved);
    }
    hover(s, site, 3);
    Object.assign(s.heli, { level: 2, speed: 11.2 });
    controls(s)(90, 'Space');
    assert.ok(site.saved);
    const cue = site.kind === 'crate' ? 'pickupCrate' : 'pickupRefugee';
    assert.deepEqual(s.sounds.splice(0), [cue + 'Attach', cue + 'Complete']);
  }
});

test('holding Lower at the bottom of either lift envelope cannot sink through it', () => {
  for (const height of [1.5, 1.55]) {
    const s = createMission('ZXRESCUE');
    for (const site of [s.world.crates[0], s.world.refugees[0]]) {
      hover(s, site, height);
      s.heli.vertical = -4;
      const run = controls(s);
      run(220, 'KeyF');
      assert.ok(site.saved && !s.heli.landed);
      assert.ok(s.heli.height >= CONFIG.rope.minHeight - 1e-6);
      run(2);
      run(80, 'KeyF');
      assert.ok(s.heli.landed);
    }
  }
});

test('holding lower through pickup levels off without an accidental landing', () => {
  const s = createMission('ZXRESCUE');
  hover(s, s.world.crates[0], 12);
  controls(s)(180, 'KeyF');
  assert.equal(s.cratesCollected, 1);
  assert.ok(s.heli.height >= 3 && !s.heli.landed);
});

test('air traffic warns, passes safely below the ceiling, collides at the ceiling and retires', () => {
  const s = createMission('traffic');
  hover(s, s.world.base);
  s.planes.push({ x: -39, z: 0, vx: 26, y: CONFIG.maxAlt });
  s.heli.alt = CONFIG.maxAlt - 4;
  assert.equal(updatePlanes(s, 1), undefined);
  assert.ok(s.trafficAlert);
  assert.equal(updatePlanes(s, 0.5), undefined);
  s.heli.alt = CONFIG.maxAlt;
  assert.equal(updatePlanes(s, CONFIG.fixedDt), 'Aircraft collision');
  s.planeTimer = 100;
  updatePlanes(s, s.world.size / 26);
  assert.equal(s.planes.length, 0);
  assert.equal(s.nearestPlane, null);
});

test('storm motion matches its path, displaces airborne craft and leaves landed craft alone', () => {
  const s = createMission('storm');
  const point = stormPosition(s.storm, 5);
  updateStorm(s, 5);
  assert.equal(s.storm.x, point.x);
  assert.equal(s.storm.z, point.z);
  Object.assign(s.heli, { x: point.x + 3, z: point.z, alt: 20 });
  updateStorm(s, CONFIG.fixedDt);
  assert.equal(s.heli.alt, 20);
  assert.equal(s.turbulence, 0);
  s.heli.landed = false;
  updateStorm(s, CONFIG.fixedDt);
  assert.ok(s.turbulence > 0.9 && s.wind > 0.9 && s.heli.alt < 20 && s.heli.z !== point.z);
  assert.equal(s.heli.level, 0);
});

test('sea, obstacle and fuel crashes cost one life each, preserve points and freeze at game over', () => {
  const s = createMission('emergency'), run = controls(s);
  s.score = 125;
  const edge = s.world.size / 2 - 5;
  hover(s, { x: edge, z: edge }, 0.01);
  run(2, 'KeyF');
  assert.equal(s.reason, 'Sea impact');
  run(120);
  assert.equal(s.lives, 2);
  assert.ok(s.heli.landed && s.heli.surface.pad === s.world.base);
  hover(s, s.world.buildings[0], 1);
  run(1);
  assert.equal(s.reason, 'Building collision');
  run(130);
  assert.equal(s.lives, 1);
  hover(s, s.world.base, 12);
  s.fuel = 0.001;
  run(130);
  assert.equal(s.status, 'lost');
  assert.equal(s.reason, 'Out of fuel');
  assert.equal(s.score, 125);
  const end = structuredClone(s.heli);
  run(300, 'KeyR', 'KeyW');
  assert.deepEqual(s.heli, end);
});

test('timeout preempts all other outcomes', () => {
  const s = createMission('clock');
  controls(s)(105);
  s.timeLeft = 0.001;
  s.fuel = 0.001;
  controls(s)(1, 'KeyR');
  assert.equal(s.reason, 'Time ran out');
  assert.equal(s.lives, CONFIG.livesMax);
  assert.equal(s.status, 'lost');
});

test('respawning after the last pickup does not count as landing at home', () => {
  const s = createMission('last-leg'), run = controls(s);
  for (const crate of s.world.crates) crate.saved = true;
  s.cratesCollected = CONFIG.crateCount;
  const edge = s.world.size / 2 - 5;
  hover(s, { x: edge, z: edge }, 0.01);
  run(2, 'KeyF');
  run(125);
  assert.equal(s.status, 'running');
  assert.equal(s.lives, 2);
  run(24, 'KeyR');
  run(65, 'KeyF');
  assert.equal(s.status, 'complete');
});

test('100 complete routes via controls alone, including recovery, score and next round', () => {
  let fastest = Infinity, slowest = 0, refueled = 0;
  for (let i = 0; i < 100; i++) {
    const s = createMission(i ? 'T' + i : 'ZXRESCUE');
    const run = controls(s);
    let stopped = false;
    for (let tick = 0; tick < 22500 && !['complete', 'lost'].includes(s.status); tick++) {
      run(1, pilotKey(s));
      if (s.status === 'running' && s.refueling) stopped = true;
      if (s.status === 'crashed') assert.notEqual(s.reason, 'Out of fuel', s.seed);
    }
    if (stopped) refueled++;
    assert.equal(s.status, 'complete', s.seed + ' ' + s.reason);
    assert.ok(s.heli.landed && s.heli.surface.pad === s.world.base);
    assert.equal(s.cratesCollected, CONFIG.crateCount);
    assert.ok(s.score >= 2500 + s.bonus);
    const score = s.score;
    run(200, 'KeyR');
    assert.equal(s.score, score);
    fastest = Math.min(fastest, s.elapsed);
    slowest = Math.max(slowest, s.elapsed);
    if (!i) {
      const next = createMission(s.seed, s);
      assert.equal(next.round, 2);
      assert.equal(next.score, score);
      assert.equal(next.lives, s.lives);
      assert.equal(next.cratesCollected, 0);
      assert.notDeepEqual(next.world.base, s.world.base);
    }
  }
  assert.ok(refueled > 0, 'Long crossings should exercise refueling');
  console.log('Simulated route times', Math.round(fastest), 'to', Math.round(slowest), 'seconds');
});
