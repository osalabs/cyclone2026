import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { CONFIG } from '../src/config.js';
import { startLoop } from '../src/systems/GameLoop.js';
import { FlightMotion } from '../src/systems/FlightMotion.js';
import { CameraSystem } from '../src/systems/CameraSystem.js';
import { TAU } from '../src/systems/utils.js';

function cruise() {
  const heli = {
    x: 100, z: 0, alt: 17.04, heading: -Math.PI / 2, speed: CONFIG.speedStep * CONFIG.speedLevels,
    pitch: 0, roll: 0, rotorAngle: 0, tailAngle: 0,
  };
  return { heli, status: 'running', elapsed: 0 };
}

test('full-speed flight moves every frame and keeps a steady screen position', () => {
  let frame;
  const original = globalThis.requestAnimationFrame;
  globalThis.requestAnimationFrame = callback => { frame = callback; };
  try {
    for (const cadence of [[1000 / 120], [1000 / 60], [16, 17, 17], [9, 23, 15, 14, 21, 11, 37, 19]]) {
      const view = new CameraSystem();
      const camera = new THREE.PerspectiveCamera(42, 1440 / 900, 0.25, 520);
      const motion = new FlightMotion();
      const state = cruise(), h = state.heli;
      let now = 0, lastX, screenX, frames = 0;
      startLoop(() => {
        motion.capture(state);
        h.x -= h.speed * CONFIG.fixedDt;
        state.elapsed += CONFIG.fixedDt;
      }, (dt, fraction) => {
        const p = motion.sample(state, fraction);
        view.flight(camera, p, dt);
        if (now >= 1800) {
          const screen = new THREE.Vector3(p.x, p.alt, p.z).project(camera);
          screenX ??= screen.x;
          assert.ok(Math.abs(screen.x - screenX) * 720 < 0.01, 'camera jitter at ' + now);
          assert.ok(Math.abs((lastX - p.x) / dt - h.speed) < 1e-6, 'uneven travel at ' + now);
          frames++;
        }
        lastX = p.x;
      });
      for (let i = 0; now < 7000; i++) {
        frame(now);
        now += cadence[i % cadence.length];
      }
      assert.ok(frames > 250);
    }
  } finally {
    if (original) globalThis.requestAnimationFrame = original;
    else delete globalThis.requestAnimationFrame;
  }
});

test('rotors cross zero smoothly and a respawn never interpolates across the map', () => {
  const state = cruise(), motion = new FlightMotion();
  state.heli.rotorAngle = TAU - 0.4;
  state.heli.tailAngle = TAU - 1;
  motion.capture(state);
  Object.assign(state.heli, { rotorAngle: 0.4, tailAngle: 1 });
  state.elapsed += CONFIG.fixedDt;
  const pose = motion.sample(state, 0.5);
  assert.ok(Math.abs(pose.rotorAngle - TAU) < 1e-8);
  assert.ok(Math.abs(pose.tailAngle - TAU) < 1e-8);
  assert.equal(motion.delay, CONFIG.fixedDt / 2);
  assert.equal(state.heli.rotorAngle, 0.4);
  state.heli = { ...state.heli, x: 0 };
  assert.equal(motion.sample(state, 0.5), state.heli);
  assert.equal(motion.delay, 0);
});
