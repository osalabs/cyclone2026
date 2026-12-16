import { CONFIG } from '../config.js';
import { clamp, formatTime } from '../systems/utils.js';
import { nearestIsland } from '../world/Surface.js';
import { Minimap } from './Minimap.js';

const get = id => document.getElementById(id);
const touch = matchMedia('(pointer:coarse), (max-width:700px)');
const controls = { R: 'Rise', F: 'Lower', W: 'Faster', Space: 'Hover' };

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
  if (status === 'ready') return 'Hold R to lift off · Climb to 12 m';
  if (h.landed) {
    if (state.cratesCollected === CONFIG.crateCount && h.surface.pad === state.world.base) return 'Lift off with R · Land again to finish';
    if (state.refueling) return 'Refueling · ' + Math.ceil(state.fuel) + '%';
    return h.surface.pad ? 'Fueled · Hold R to lift off' : 'Landed · Hold R to lift off';
  }
  if (h.landing) return 'Landing · R to cancel';
  if (rope.target) return rope.phase === 'drop' ? 'Lowering winch · Hold position' : 'Lifting ' + (rope.target.kind === 'crate' ? 'crate' : 'survivor') + ' · Hold position';
  if (state.noticeTime > 0) return state.notice;
  const home = state.cratesCollected === CONFIG.crateCount;
  if (h.surface.pad && (home ? h.surface.pad === state.world.base : state.fuel < 80) && h.vertical < 0.1) {
    if (Math.abs(h.speed) > 1) return touch.matches ? 'Tap Hover over pad' : 'Space to hover over pad';
    return h.height <= CONFIG.rope.maxHeight && !touch.matches ? 'L to land · Hold F to lower' : 'Hold F to land on pad';
  }
  if (home) return 'Land at Port Aurora · Orange pad';
  if (state.elapsed < 10 && !h.level && state.wind < 0.43 && !state.trafficAlert) {
    if (h.height < 9) return 'Climb above the trees · Hold R';
    return 'Hold W for speed · Space to stop';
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
  }

  draw(state, renderer) {
    const { heli, fuel, wind } = state;
    const island = heli.surface.land ? nearestIsland(state.world, heli) : null;
    text('location', island?.name ?? 'Open sea');
    text('time', formatTime(state.timeLeft));
    get('timer').classList.toggle('bad', state.timeLeft < 45);
    text('crates', state.cratesCollected + '/' + CONFIG.crateCount);
    text('rescued', state.refugeesSaved);
    text('lives', state.lives);
    text('score', state.score + ' pts');
    text('view', renderer.view.north ? 'N ↑' : 'S ↑');
    gauge('alt', heli.height.toFixed(1) + ' m', heli.height / CONFIG.maxAlt);
    gauge('speed', heli.level > 0 ? '+' + heli.level : heli.level, Math.abs(heli.level) / CONFIG.speedLevels);
    gauge('fuel', Math.ceil(fuel) + '%', fuel / CONFIG.fuelMax, fuel <= CONFIG.fuelWarning && !state.refueling);
    gauge('wind', wind > 0.68 ? 'Severe' : wind > 0.34 ? 'High' : wind > 0.05 ? 'Light' : 'Calm', wind, wind > 0.45);
    const hint = guide(state);
    text('guide', touch.matches ? hint.replace(/\b(R|F|W|Space)\b/g, key => controls[key]) : hint);
    text('warning', warning(state));
    this.map.draw(get('minimap-canvas'), state, renderer.view.north);
  }
}
