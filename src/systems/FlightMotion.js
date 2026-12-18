import { angleDelta, lerp } from './utils.js';

const fields = ['x', 'z', 'alt', 'heading', 'speed', 'pitch', 'roll', 'rotorAngle', 'tailAngle'];

// Only the renderer sees interpolated poses. Collision, pickup, input and
// sound all stay on the fixed simulation clock.
export class FlightMotion {
  before = {};
  pose = {};

  reset() {
    this.aircraft = null;
  }

  capture({ heli, elapsed }) {
    this.aircraft = heli;
    this.time = elapsed;
    for (const field of fields) this.before[field] = heli[field];
  }

  sample({ heli, status, elapsed }, fraction) {
    this.delay = 0;
    if (fraction === 1 || status === 'crashed' || this.aircraft !== heli) return heli;
    this.delay = (elapsed - this.time) * (1 - fraction);
    const { before, pose } = this;
    for (const field of fields) {
      // Heading is continuous, but the two rotor phases wrap at 2π.
      pose[field] = field === 'rotorAngle' || field === 'tailAngle'
        ? before[field] + angleDelta(before[field], heli[field]) * fraction
        : lerp(before[field], heli[field], fraction);
    }
    return pose;
  }
}
