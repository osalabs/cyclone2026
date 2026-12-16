import { CONFIG } from '../config.js';
import { distance } from './utils.js';

export function updatePlanes(state, dt) {
  const { world, heli, planes, traffic } = state;
  const edge = world.size * 0.55;
  state.planeTimer -= dt;
  if (state.planeTimer <= 0) {
    state.planeTimer = traffic.range(12, 20) / Math.min(1.65, 1 + state.round * 0.08);
    const dir = traffic.pick([-1, 1]);
    planes.push({
      x: -edge * dir, z: traffic.range(-edge * 0.8, edge * 0.8),
      vx: traffic.range(21, 29) * dir, y: CONFIG.maxAlt,
    });
  }
  state.nearestPlane = null;
  state.trafficAlert = false;
  for (let i = planes.length - 1; i >= 0; i--) {
    const p = planes[i];
    p.x += p.vx * dt;
    if (Math.abs(p.x) > edge) {
      planes.splice(i, 1);
      continue;
    }
    p.distance = distance(p, heli);
    if (!state.nearestPlane || state.nearestPlane.distance > p.distance) state.nearestPlane = p;
    if (heli.landed) continue;
    const gap = p.y - heli.alt;
    if (gap < 5 && p.distance < CONFIG.plane.warningDistance) state.trafficAlert = true;
    if (gap < CONFIG.plane.altitudeBuffer && p.distance <= CONFIG.plane.radius) return 'Aircraft collision';
  }
}
