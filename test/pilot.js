import { CONFIG } from '../src/config.js';
import { brakeTime } from '../src/systems/HelicopterSystem.js';
import { angleDelta, bearing, distance } from '../src/systems/utils.js';

// The test knows the crate coordinates to check reachability. In the game
// there is no waypoint state. Every movement here is an ordinary key input.
export function pilotKey(state) {
  const { heli: h, world } = state;
  if (h.landed) return state.refueling ? '' : 'KeyR';
  const nearest = sites => sites.reduce((a, b) => distance(h, a) < distance(h, b) ? a : b);
  const pending = world.crates.filter(site => !site.saved);
  const target = !pending.length ? world.base
    : state.fuel <= CONFIG.fuelWarning ? nearest(world.helipads) : nearest(pending);
  const d = distance(h, target);
  // Lead the target by the distance traveled during a constant-deceleration flare.
  if (h.brake || (h.level && d < 0.7 + Math.abs(h.speed) * brakeTime(h.speed) / 2)) return 'Space';
  if (d < 2.6) {
    if (h.level) return 'Space';
    if (target.radius || h.lift > 2) return 'KeyF';
    return h.lift < 1 ? 'KeyR' : '';
  }
  if (h.lift < 5 || h.height < 10) return 'KeyR';
  const err = angleDelta(h.heading, bearing(h, target));
  if (h.level && Math.abs(err) > 0.55) return 'Space';
  if (Math.abs(err) > 0.016) return err > 0 ? 'KeyD' : 'KeyA';
  return 'KeyW';
}
