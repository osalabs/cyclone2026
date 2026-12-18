import { CONFIG } from '../config.js';

export function startLoop(update, render) {
  let previous, accumulator = 0;
  function frame(now) {
    const dt = Math.min(0.2, (now - (previous ?? now)) / 1000);
    previous = now;
    accumulator += dt;
    while (accumulator >= CONFIG.fixedDt) {
      update();
      accumulator -= CONFIG.fixedDt;
    }
    // Paint between the two most recent simulation steps, even on
    // displays that present several frames during a single step.
    render(dt, accumulator / CONFIG.fixedDt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
