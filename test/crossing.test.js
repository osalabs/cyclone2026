import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.module.min.js';
import { CameraSystem } from '../src/systems/CameraSystem.js';
import { bearing, distance } from '../src/systems/utils.js';
import { generateWorld } from '../src/world/WorldGen.js';

// Fly a survey line in the real camera model, sampling every metre at
// 18 m altitude. Count a view as clear only when even an island's full
// bounding box, including the tallest village roofs, is out of frame.
function crossing(world, end, aspect, bounds) {
  const camera = new THREE.PerspectiveCamera(42, aspect, 0.25, 520);
  const view = new CameraSystem();
  const clip = new THREE.Matrix4(), frustum = new THREE.Frustum();
  const d = distance(world.base, end);
  const h = { alt: 18, height: 17, speed: 11.2, heading: bearing(world.base, end) };
  let gap = 0, longest = 0;
  for (let step = 0; step <= d; step++) {
    h.x = end.x * step / d;
    h.z = end.z * step / d;
    view.flight(camera, h, 1 / h.speed);
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    gap = bounds.some(box => frustum.intersectsBox(box)) ? 0 : gap + 1;
    longest = Math.max(gap, longest);
  }
  return longest;
}

test('the camera keeps its framing over changing terrain at a fixed altitude', () => {
  for (const aspect of [4 / 3, 3 / 4]) {
    const camera = new THREE.PerspectiveCamera(42, aspect, 0.25, 520);
    const view = new CameraSystem();
    const h = { x: -52, z: -110, alt: 9.04, height: 8, speed: 11.2, heading: 0 };
    view.flight(camera, h, 2);
    const y = camera.position.y;
    const distance = camera.position.z - h.z;
    h.height = 1;
    h.z -= 20;
    view.flight(camera, h, 2);
    assert.ok(Math.abs(camera.position.y - y) < 1e-6);
    assert.ok(Math.abs(camera.position.z - h.z - distance) < 1e-6);
  }
});

test('open-ocean seeds have sustained sea-only views between home and other islands', () => {
  for (const seed of ['TEMPEST', 'ZXRESCUE', 'COVE', 'ZEPHYR']) {
    const w = generateWorld(seed);
    const bounds = w.islands.map(({ x, z, radius }) => {
      const r = radius + 4;
      return new THREE.Box3(new THREE.Vector3(x - r, 0, z - r), new THREE.Vector3(x + r, 17, z + r));
    });
    for (const aspect of [16 / 9, 375 / 667]) {
      const gaps = w.islands.slice(1).map(end => crossing(w, end, aspect, bounds));
      assert.ok(gaps.filter(m => m >= 85).length >= 2, seed + ' ' + aspect + ' ' + gaps);
      assert.ok(Math.max(...gaps) >= 140, seed + ' ' + aspect + ' ' + gaps);
    }
  }
});
