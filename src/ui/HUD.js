import { CONFIG } from '../config.js';
import { clamp, formatTime } from '../systems/utils.js';
import { losingControl } from '../systems/CycloneSystem.js';
import { canWinchAtSpeed, siteBelow } from '../systems/PickupSystem.js';
import { obstacleAt } from '../systems/PhysicsSystem.js';
import { nearestIsland } from '../world/Surface.js';
import { Minimap } from './Minimap.js';

const get = id => document.getElementById(id);
const touch = matchMedia('(pointer:coarse), (max-width:700px)');
const controls = { R: 'Rise', F: 'Lower', W: 'Forward', Space: 'Hover' };
const windWarning = 0.43;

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

function guide(state, overHome) {
  const { heli: h, status, rope } = state;
  if (status === 'complete' || status === 'lost') return '';
  if (status === 'crashed') return state.reason + (state.lives ? ' · Returning to base' : '');
  if (status === 'ready') return 'Hold R to climb to level 4';
  // Don't advise a descent or a stationary hover while telling the pilot
  // to turn away. A grounded pilot can still shelter and refuel.
  if (!h.landed && state.wind > windWarning) return '';
  const loaded = state.cratesCollected === CONFIG.crateCount;
  const home = state.world.base.islandName;
  if (loaded && h.landed) {
    if (overHome) return 'Lift off with R · Land again to finish';
    if (state.wind > windWarning) return '5/5 aboard · Next stop ' + home;
    return (state.refueling ? 'Refueling' : '5/5 aboard') + ' · Return to ' + home;
  }
  if (h.spinUp) return 'Rotors starting';
  if (h.landed) {
    if (state.refueling) return 'Refueling · ' + Math.ceil(state.fuel) + '%';
    if (state.wind > windWarning) return '';
    return h.surface.pad ? 'Fueled · R to lift off' : 'Landed · R to lift off';
  }
  if (h.brake) return h.landing ? 'Braking to land · R to cancel' : 'Slowing to hover';
  if (h.landing) return 'Landing · R to cancel';
  if (rope.phase === 'haul') return rope.target.kind === 'crate' ? 'Lifting crate' : 'Lifting survivor';
  if (rope.phase === 'drop') return 'Lowering hook · Stay slow';
  if (h.height < CONFIG.rope.minHeight && siteBelow(state)) return 'Too low · Tap R to winch';
  if (rope.phase === 'preview') {
    if (!canWinchAtSpeed(h)) return h.level < 0 ? 'Slow to −1 or hover' : 'Slow to +1 or hover';
    const site = siteBelow(state);
    if (!site) return 'Center the shadow on the pickup';
    if (h.alt - CONFIG.clearance - site.y > CONFIG.rope.maxHeight) {
      return h.level ? 'Approach lower or hover' : 'Shadow aligned · Hold F to winch';
    }
    return 'Hook ready';
  }
  if (loaded && overHome) {
    if (Math.abs(h.speed) > 1) return home + ' · Space to brake';
    if (obstacleAt(state.world, h, h.surface.y)) return home + ' · Find clear ground';
    return home + ' · Hold F to deliver';
  }
  if (!loaded && state.noticeTime > 0) return state.notice;
  if (h.surface.pad && state.fuel < 80 && h.vertical < 0.1) {
    if (loaded) return (Math.abs(h.speed) > 1 ? 'Space to brake' : 'Hold F for fuel') + ' · Then ' + home;
    if (Math.abs(h.speed) > 1) return touch.matches ? 'Tap Hover to brake' : 'Space to brake';
    return h.height <= CONFIG.rope.maxHeight && !touch.matches ? 'L to land · Hold F to lower' : 'Hold F to land on pad';
  }
  if (loaded) return '5/5 aboard · Land on ' + home;
  if (state.elapsed < 10 && !h.level && state.wind < windWarning && !state.trafficAlert) {
    if (h.lift < 4) return 'Hold R to clear trees · Level 4';
    return 'W to fly · Space to brake';
  }
  return '';
}

function warning(state, overHome) {
  if (state.status !== 'running') return '';
  const h = state.heli;
  if (h.landed && state.wind > windWarning) return 'Cyclone · Wait on the ground';
  if (losingControl(state)) return 'Cyclone · Losing control';
  if (state.trafficAlert) return 'Aircraft overhead · Descend';
  if (state.wind > windWarning) return 'Cyclone · Turn away now';
  if (state.edge) return 'Map edge · Turn back';
  if (!h.surface.land && h.height < 2.8) return 'Low over water · Climb';
  if (state.fuel <= CONFIG.fuelWarning && !state.refueling) {
    if (overHome && state.cratesCollected === CONFIG.crateCount) return 'Low fuel · Land on clear ground';
    return 'Low fuel · Land on an H pad';
  }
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
    // Read the map's layout before writing to the gauges and text.
    this.map.draw(get('minimap-canvas'), state, renderer.view.north);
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
    const forcedDown = state.status === 'running' && losingControl(state) && heli.alt < state.previousAlt;
    get('alt').classList.toggle('falling', forcedDown);
    this.steps.forEach((step, i) => step.classList.toggle('lit', i < heli.lift));
    text('speed', heli.level > 0 ? '+' + heli.level : heli.level);
    gauge('fuel', Math.ceil(fuel) + '%', fuel / CONFIG.fuelMax, fuel <= CONFIG.fuelWarning && !state.refueling);
    const windLabel = wind > 0.68 ? 'Severe' : wind > 0.34 ? 'High' : wind > 0.05 ? 'Light' : 'Calm';
    gauge('wind', losingControl(state) ? 'Danger' : windLabel, wind, wind > windWarning);
    const overHome = island?.id === state.world.base.islandId;
    const hint = guide(state, overHome);
    get('guide').classList.toggle('returning', state.status === 'running' && this.collected === CONFIG.crateCount);
    text('guide', touch.matches ? hint.replace(/\b(R|F|W|Space)\b/g, key => controls[key]) : hint);
    text('warning', warning(state, overHome));
  }
}
