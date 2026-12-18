import { CONFIG } from './config.js';
import { Renderer } from './engine/Renderer.js';
import { Input } from './engine/Input.js';
import { AudioSystem } from './engine/Audio.js';
import { createMission, stepMission } from './systems/Mission.js';
import { startLoop } from './systems/GameLoop.js';
import { clamp, formatTime } from './systems/utils.js';
import { FlightScene } from './world/FlightScene.js';
import { HUD } from './ui/HUD.js';

const get = id => document.getElementById(id);
const canvas = get('game-canvas');
const dialog = get('briefing');
const seedInput = get('seed-input');
const audio = new AudioSystem();
const defaultSeed = seedInput.defaultValue;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let mode = 'title', titleTime = 0, dirty = true;
let renderer, scene, state, hud;
const input = new Input(() => mode === 'play');
const orbit = { pitch: 0.31, yaw: 1.06, distance: 11 };

function read(key, fallback) {
  try { return localStorage.getItem(key) ?? fallback; }
  catch { return fallback; }
}

function write(key, value) {
  try { localStorage.setItem(key, String(value)); }
  catch { /* Keep the current session playable with storage disabled. */ }
}

let best = Number(read('zxrescue_hs', 0)) || 0;
function record() {
  if (state.score > best) {
    best = state.score;
    write('zxrescue_hs', best);
  }
}

function sound(muted) {
  audio.setMuted(muted);
  const btn = get('sound-btn');
  btn.setAttribute('aria-pressed', String(!muted));
  btn.title = muted ? 'Enable sound' : 'Mute sound';
  btn.querySelector('use').setAttribute('href', muted ? '#muted' : '#sound');
}

function change(next) {
  mode = next;
  scene.motion.reset();
  input.clear();
  dirty = true;
  if (dialog.open) dialog.close();
  get('menu').hidden = !['title', 'help'].includes(mode);
  get('hud').hidden = !['play', 'pause', 'result'].includes(mode);
  get('sound-btn').hidden = mode === 'preview';
  if (mode !== 'play') audio.stopWorldAudio();
  else document.activeElement?.blur();
}

function build(mission) {
  scene?.dispose();
  state = mission;
  scene = new FlightScene(renderer, state);
  hud = new HUD(state);
  renderer.view.initialized = false;
}

function title() {
  record();
  get('best-score').textContent = best.toLocaleString();
  build(createMission(defaultSeed));
  change('title');
  get('start-btn').focus({ preventScroll: true });
}

function launch(previous = null) {
  const seed = previous?.seed || seedInput.value.trim() || defaultSeed;
  seedInput.value = seed;
  audio.enable();
  if (previous || state.seed !== seed || state.status !== 'fueling') build(createMission(seed, previous));
  if (!previous) {
    renderer.view.tilt = CONFIG.camera.tilt;
    renderer.view.north = true;
  }
  change('play');
}

function briefing(next) {
  change(next);
  const result = next === 'result';
  const help = next === 'help';
  const won = state.status === 'complete';
  const loaded = state.cratesCollected === CONFIG.crateCount;
  const home = state.world.base.islandName;
  const outcome = won ? 'Mission complete' : loaded ? 'Delivery incomplete' : 'Game over';
  get('manual').hidden = result;
  get('secondary').hidden = help;
  dialog.querySelector('.close').hidden = result;
  get('kicker').textContent = help ? 'Flight manual' : 'Round ' + state.round + ' / ' + state.seed;
  get('heading').textContent = result ? outcome : help ? 'How to fly' : 'Flight paused';
  get('summary').textContent = result
    ? (won ? 'Five crates delivered to ' + home + '\nTime and lives bonus  +' + state.bonus : state.reason)
      + '\n' + state.cratesCollected + ' crates · ' + state.refugeesSaved + ' rescued · ' + formatTime(state.timeLeft) + ' left'
      + '\nScore ' + state.score + '   /   Best ' + best
    : help ? '' : (loaded ? 'All five crates aboard. Land on ' : 'Recover five crates and land on ') + home + '. Your timer is stopped.';
  get('continue').textContent = result ? (won ? 'Next round' : 'Try again') : help ? 'Got it' : 'Resume';
  get('secondary').textContent = result ? 'Main menu' : 'End mission';
  dialog.showModal();
  dialog.scrollTop = 0;
  if (next !== 'pause') get('continue').focus({ preventScroll: true });
}

function resume() {
  if (mode === 'result') return launch(state.status === 'complete' ? state : null);
  if (mode === 'pause') audio.enable();
  change(mode === 'help' ? 'title' : 'play');
}

function flipView() {
  renderer.view.north = !renderer.view.north;
  dirty = true;
}

function bindControls() {
  get('start-btn').onclick = () => launch();
  get('random-btn').onclick = () => {
    const value = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
    seedInput.value = 'ZX-' + value;
  };
  get('sound-btn').onclick = () => {
    sound(!audio.muted);
    write('cyclone-muted', audio.muted);
    if (!audio.muted) audio.play('tick');
  };
  get('help-btn').onclick = () => briefing('help');
  get('pause-btn').onclick = () => briefing('pause');
  get('flip-btn').onclick = flipView;
  get('continue').onclick = dialog.querySelector('.close').onclick = resume;
  get('secondary').onclick = title;
  dialog.oncancel = e => {
    e.preventDefault();
    if (mode !== 'result') resume();
  };
  window.addEventListener('keydown', e => {
    if (e.repeat || e.altKey || e.metaKey || e.ctrlKey) return;
    if (mode === 'title' && e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      launch();
    } else if (mode === 'play') {
      if (e.code === 'Escape') {
        e.preventDefault();
        briefing('pause');
      }
      if (e.code === 'KeyV') flipView();
    }
  });
  const pauseOnBlur = () => {
    input.clear();
    if (mode === 'play') briefing('pause');
  };
  window.addEventListener('blur', pauseOnBlur);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseOnBlur(); });
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (mode === 'play') renderer.view.tilt = clamp(renderer.view.tilt - Math.sign(e.deltaY) * 3,
      CONFIG.camera.minTilt, CONFIG.camera.maxTilt);
    if (mode === 'preview') orbit.distance = clamp(orbit.distance + e.deltaY * 0.007, 5, 22);
    dirty = true;
  }, { passive: false });
  canvas.onpointerdown = e => { if (mode === 'preview') canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    orbit.yaw -= e.movementX * 0.01;
    orbit.pitch = clamp(orbit.pitch + e.movementY * 0.009, -0.62, 1.24);
    dirty = true;
  };
}

function update() {
  if (mode !== 'play') return;
  dirty = true;
  scene.motion.capture(state);
  stepMission(state, input);
  input.endTick();
  for (const event of state.sounds) audio.play(event);
  state.sounds.length = 0;
  if (state.status === 'lost' || state.status === 'complete') {
    record();
    briefing('result');
  }
}

function mixAudio() {
  const { heli, turbulence, rope, nearestPlane: p } = state;
  audio.setHelicopterRotor({ rps: heli.landed && !heli.spinUp ? 0 : heli.engineRps, load: Number(!!rope.target) });
  audio.setPickupWinch(rope.target ? (rope.target.kind === 'person' ? 'refugee' : 'crate') : null, 1 - rope.progress);
  audio.setCycloneBuffet(turbulence);
  audio.setAircraftFlyby(p?.distance, p ? (p.x - heli.x) * (renderer.view.north ? 1 : -1) : 0, Math.abs(p?.vx ?? 0));
}

function render(dt, fraction = 1) {
  const menu = mode === 'title' || mode === 'help';
  if (!dirty && mode !== 'play' && (mode !== 'title' || reducedMotion.matches)) return;
  if (menu && !reducedMotion.matches) titleTime += dt;
  // Interpolated frames only move the 3D scene. Audio controls, gauges
  // and the chart use the most recent simulation step.
  if (mode === 'play' && dirty) mixAudio();
  scene.draw(state, dt, menu ? titleTime : null, mode === 'preview' ? orbit : null, fraction);
  if (dirty && !get('hud').hidden) hud.draw(state, renderer);
  dirty = false;
}

function showError(message) {
  get('error').hidden = false;
  get('error').textContent = message;
}

try {
  renderer = new Renderer(canvas);
  renderer.resize(canvas.clientWidth, canvas.clientHeight);
  new ResizeObserver(([{ contentRect: rect }]) => {
    renderer.resize(rect.width, rect.height);
    dirty = true;
  }).observe(canvas);
  canvas.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    if (mode === 'play') briefing('pause');
    showError('Graphics paused. Waiting for WebGL to reconnect…');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    get('error').hidden = true;
    dirty = true;
  });
  build(createMission(defaultSeed));
  sound(read('cyclone-muted', 'false') === 'true');
  bindControls();
  get('best-score').textContent = best.toLocaleString();
  if (new URLSearchParams(location.search).get('debug') === 'heli') change('preview');
  render(0);
  get('start-btn').disabled = false;
  startLoop(update, render);
} catch (error) {
  console.error(error);
  showError('Unable to start the 3D scene. Check WebGL and hardware acceleration, then reload the page.');
}
