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
        button.classList.add('held');
        this.pointers.set(e.pointerId, button.dataset.key);
        this.taps.add(button.dataset.key);
      });
      button.addEventListener('lostpointercapture', e => {
        this.pointers.delete(e.pointerId);
        button.classList.remove('held');
      });
      button.addEventListener('contextmenu', e => e.preventDefault());
    }
  }

  down(...codes) {
    return codes.some(code => this.held.has(code) || this.taps.has(code)
      || (this.pointers.size && Array.from(this.pointers.values()).includes(code)));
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
