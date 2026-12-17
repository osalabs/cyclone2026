const flightCodes = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF',
  'KeyL', 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space']);

export class Input {
  held = new Set();
  taps = new Set();
  pointers = new Map();

  constructor(active) {
    window.addEventListener('keydown', e => {
      if (!active() || !flightCodes.has(e.code) || e.altKey || e.ctrlKey || e.metaKey) return;
      // Space must still brake after a button click. Focused buttons
      // remain keyboard-operable with Enter while in flight.
      e.preventDefault();
      if (e.repeat) return;
      this.held.add(e.code);
      this.taps.add(e.code);
    });
    window.addEventListener('keyup', e => this.held.delete(e.code));
    for (const button of document.querySelectorAll('[data-key]')) {
      button.addEventListener('pointerdown', e => {
        if (!active()) return;
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        this.hold(e.pointerId, button);
      });
      button.addEventListener('pointermove', e => {
        if (!this.pointers.has(e.pointerId) || button.dataset.key === 'Space') return;
        // Slide between directions without lifting the thumb. Crossing
        // the center releases steering. Only a direct tap applies Hover.
        const next = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key]');
        const valid = next?.parentNode === button.parentNode && next.dataset.key !== 'Space';
        this.hold(e.pointerId, valid ? next : null);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
        button.addEventListener(type, e => this.release(e.pointerId));
      }
      button.addEventListener('contextmenu', e => e.preventDefault());
    }
  }

  hold(id, button) {
    if (this.pointers.get(id) === button) return;
    this.release(id);
    this.pointers.set(id, button);
    if (!button) return;
    button.classList.add('held');
    this.taps.add(button.dataset.key);
  }

  release(id) {
    const button = this.pointers.get(id);
    this.pointers.delete(id);
    if (button && !Array.from(this.pointers.values()).includes(button)) button.classList.remove('held');
  }

  down(...codes) {
    for (const button of this.pointers.values()) if (button && codes.includes(button.dataset.key)) return true;
    return codes.some(code => this.held.has(code) || this.taps.has(code));
  }

  pressed(code) { return this.taps.has(code); }
  endTick() { this.taps.clear(); }
  clear() {
    this.taps.clear();
    this.held.clear();
    this.pointers.clear();
    document.querySelectorAll('.held').forEach(button => button.classList.remove('held'));
  }
}
