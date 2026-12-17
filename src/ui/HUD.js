import { CONFIG } from '../config.js';
import { clamp, formatTime } from '../systems/utils.js';
import { siteBelow } from '../systems/PickupSystem.js';
import { nearestIsland } from '../world/Surface.js';
import { Minimap } from './Minimap.js';

const get = id => document.getElementById(id);
const touch = matchMedia('(pointer:coarse), (max-width:700px)');
const controls = { R: 'Rise', F: 'Lower', W: 'Forward', Space: 'Hover' };

function text(id, value) {
  const el = get(id);
  if (el.textContent !== String(value)) el.textContent = value;
}

function gauge(name, value, fraction, danger = false) {
  text(name, value);
  const bar = get(name + '-bar');
  bar.style.transform = 'scaleX(' + clamp(fraction).toFixed(3) + ')';
  bar.parentElement.parentElement.classList.toggle('danger', danger);
}

function guide(state) {
  const { heli: h, status, rope } = state;
  if (status === 'complete' || status === 'lost') return '';
  if (status === 'crashed') return state.reason + (state.lives ? ' · Returning to base' : '');
  if (status === 'ready') return 'Hold R to climb to level 4';
  if (h.spinUp) return 'Rotors starting';
  if (h.landed) {
    if (state.cratesCollected === CONFIG.crateCount && h.surface.pad === state.world.base) return 'Lift off with R · Land again to finish';
    if (state.refueling) return 'Refueling · ' + Math.ceil(state.fuel) + '%';
    return h.surface.pad ? 'Fueled · R to lift off' : 'Landed · R to lift off';
  }
  if (h.brake) return h.landing ? 'Braking to land · R to cancel' : 'Slowing to hover';
  if (h.landing) return 'Landing · R to cancel';
  if (rope.target) return rope.phase === 'drop' ? 'Lowering winch · Hold position' : 'Lifting ' + (rope.target.kind === 'crate' ? 'crate' : 'survivor') + ' · Hold position';
  if (h.height < CONFIG.rope.minHeight && siteBelow(state)) return 'Too low · Tap R to winch';
  if (rope.phase === 'preview') {
    if (h.level) return 'Space to hover over pickup';
    const site = siteBelow(state);
    if (!site) return 'Center the shadow on the pickup';
    if (h.alt - CONFIG.clearance - site.y > CONFIG.rope.maxHeight) return 'Shadow aligned · Hold F to winch';
    return 'Hold position for winch';
  }
  if (state.noticeTime > 0) return state.notice;
  const home = state.cratesCollected === CONFIG.crateCount;
  if (h.surface.pad && (home ? h.surface.pad === state.world.base : state.fuel < 80) && h.vertical < 0.1) {
    if (Math.abs(h.speed) > 1) return touch.matches ? 'Tap Hover to brake' : 'Space to brake';
    return h.height <= CONFIG.rope.maxHeight && !touch.matches ? 'L to land · Hold F to lower' : 'Hold F to land on pad';
  }
  if (home) return 'Land at Port Aurora · Orange pad';
  if (state.elapsed < 10 && !h.level && state.wind < 0.43 && !state.trafficAlert) {
    if (h.lift < 4) return 'Hold R to clear trees · Level 4';
    return 'W to fly · Space to brake';
  }
  return '';
}

function warning(state) {
  if (state.status !== 'running') return '';
  const h = state.heli;
  if (state.trafficAlert) return 'Aircraft overhead · Descend';
  if (state.wind > 0.43) return 'Cyclone · Climb and steer away';
  if (state.edge) return 'Map edge · Turn back';
  if (!h.surface.land && h.height < 2.8) return 'Low over water · Climb';
  if (state.fuel <= CONFIG.fuelWarning && !state.refueling) return 'Low fuel · Land on an H pad';
  if (state.timeLeft <= 30) return 'Less than 30 seconds left';
  return '';
}

export class HUD {
  constructor(state) {
    this.map = new Minimap(state.world);
    text('round', state.round);
    const cargo = get('cargo');
    const box = cargo.querySelector('svg');
    this.boxes = Array.from({ length: CONFIG.crateCount }, () => box.cloneNode(true));
    cargo.replaceChildren(get('crates'), ...this.boxes);
    this.steps = CONFIG.heights.slice(1).map(() => document.createElement('b'));
    get('alt-bar').replaceChildren(...this.steps);
  }

  draw(state, renderer) {
    const { heli, fuel, wind } = state;
    const island = heli.surface.land ? nearestIsland(state.world, heli) : null;
    text('location', island?.name ?? 'Open sea');
    text('time', formatTime(state.timeLeft));
    get('timer').classList.toggle('bad', state.timeLeft < 45);
    if (this.collected !== state.cratesCollected) {
      this.collected = state.cratesCollected;
      text('crates', this.collected + '/' + CONFIG.crateCount);
      this.boxes.forEach((box, i) => box.classList.toggle('aboard', i < this.collected));
    }
    text('rescued', state.refugeesSaved);
    text('lives', state.lives);
    text('score', state.score + ' pts');
    text('view', renderer.view.north ? 'N ↑' : 'S ↑');
    text('alt', heli.lift);
    this.steps.forEach((step, i) => step.classList.toggle('lit', i < heli.lift));
    text('speed', heli.level > 0 ? '+' + heli.level : heli.level);
    gauge('fuel', Math.ceil(fuel) + '%', fuel / CONFIG.fuelMax, fuel <= CONFIG.fuelWarning && !state.refueling);
    gauge('wind', wind > 0.68 ? 'Severe' : wind > 0.34 ? 'High' : wind > 0.05 ? 'Light' : 'Calm', wind, wind > 0.45);
    const hint = guide(state);
    text('guide', touch.matches ? hint.replace(/\b(R|F|W|Space)\b/g, key => controls[key]) : hint);
    text('warning', warning(state));
    this.map.draw(get('minimap-canvas'), state, renderer.view.north);
  }
}
