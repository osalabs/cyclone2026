import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { replayTouchFlight } from './touch-replay.js';

const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader'],
});
const images = '.playtest/screens';
await mkdir(images, { recursive: true });
const errors = [];

async function openPage(touch = false) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    hasTouch: touch, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(6000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  // Serve only local files. Substitute a controllable frame clock at the
  // browser boundary. Production code never exposes a test API.
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const file = url.pathname.slice(1) || 'index.html';
    if (url.origin !== 'http://cyclone.test' || !/^(index\.html|(?:styles|src|test|vendor)\/[A-Za-z0-9_./-]+)$/.test(file)) {
      errors.push(url.href);
      return route.abort();
    }
    if (file === 'src/systems/GameLoop.js') {
      return route.fulfill({ contentType: 'text/javascript', body: `
        export function startLoop(update, render) {
          window.tick = (n = 1) => { while (n-- > 0) update(); };
          window.draw = (dt = 1/30) => render(dt);
        }` });
    }
    if (file === 'src/main.js') {
      const source = await readFile(file, 'utf8');
      return route.fulfill({ contentType: 'text/javascript', body: source + `
        import { pilotKey } from '../test/pilot.js';
        window.qa = { pilotKey, audio, get map() { return hud.map; }, get state() { return state; }, get mode() { return mode; },
          get renderer() { return renderer; }, get scene() { return scene; } };
      ` });
    }
    return route.fulfill({ path: file });
  });
  await page.goto('http://cyclone.test/');
  await page.evaluate(() => document.fonts.ready);
  assert.deepEqual(errors, []);
  assert.ok(await page.locator('#start-btn').isEnabled());
  return page;
}

async function shot(page, name) {
  await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    window.draw();
  });
  await page.screenshot({ path: images + '/' + name + '.png' });
}

async function key(page, code, ticks = 1) {
  await page.keyboard.down(code);
  await page.evaluate(n => tick(n), ticks);
  await page.keyboard.up(code);
  await page.evaluate(() => { tick(); draw(); });
}

async function checkLayout(page, selector) {
  const problems = await page.evaluate(selector => {
    const elements = Array.from(document.querySelectorAll(selector)).filter(e => e.offsetWidth);
    const issues = [];
    for (const el of elements) {
      const a = el.getBoundingClientRect();
      if (a.left < -1 || a.right > innerWidth + 1 || a.top < -1 || a.bottom > innerHeight + 1) issues.push(el.id + ' outside screen');
      for (const other of elements.slice(elements.indexOf(el) + 1)) {
        const b = other.getBoundingClientRect();
        if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) issues.push(el.id + ' overlaps ' + other.id);
      }
    }
    return issues;
  }, selector);
  assert.deepEqual(problems, []);
}

async function checkRotor(page, fast = false) {
  const { rms, peak, rate } = await page.evaluate(async () => {
    const { ctx, heli } = qa.audio;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 16384;
    heli.master.connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    await new Promise(resolve => setTimeout(resolve, 700));
    analyser.getFloatTimeDomainData(data);
    heli.master.disconnect(analyser);
    return {
      rms: Math.sqrt(data.reduce((sum, x) => sum + x * x, 0) / data.length),
      peak: data.reduce((max, x) => Math.max(max, Math.abs(x)), 0),
      rate: heli.source.playbackRate.value,
    };
  });
  console.log(fast ? 'Cruise' : 'Hover', Math.round(20 * Math.log10(rms)), 'dBFS, peak', peak, 'rate', rate);
  assert.ok(rms > 0.035 && peak < 0.9);
  assert.ok(fast ? Math.abs(rate - 2) < 0.03 : Math.abs(rate - 1) < 0.02);
}

async function checkMap(page) {
  const box = await page.locator('#radar').boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await key(page, 'm');
  assert.equal(await page.evaluate(() => qa.mode), 'play');
  assert.equal(await page.locator('#chart, #waypoint, #destination, [data-key=KeyE]').count(), 0);
  assert.ok(await page.evaluate(() => {
    const { world } = qa.state;
    const names = qa.map.labels.map(label => label.name);
    const canvas = document.querySelector('#minimap-canvas');
    const image = canvas.toDataURL();
    // If anything secret were drawn, taking it away would change pixels.
    const empty = { ...world, crates: [], refugees: [], helipads: [] };
    const testMap = new qa.map.constructor(empty);
    testMap.draw(canvas, { ...qa.state, world: empty }, qa.renderer.view.north);
    return image === canvas.toDataURL() && world.islands.every(p => names.includes(p.name));
  }));
}

// Fly from west to north or south. Face the camera down the tail in
// both views and measure the actual model, independent of Euler signs.
async function checkBank(page, right) {
  if (!right) await key(page, 'v');
  await key(page, 'r', 182);
  await key(page, 'w', 8);
  await key(page, 'w', 8);
  const turn = right ? 'd' : 'ArrowLeft';
  await page.keyboard.down(turn);
  await page.evaluate(() => { tick(52); draw(); });
  await shot(page, right ? 'bank-right' : 'bank-left');
  const skids = await page.evaluate(() => {
    const { camera } = qa.renderer;
    const { body } = qa.scene.aircraft;
    const at = x => body.localToWorld(body.position.clone().set(x, -0.96, 0));
    const left = at(1), right = at(-1);
    const heightDelta = left.y - right.y;
    left.project(camera);
    right.project(camera);
    return { heightDelta, screenDelta: left.y - right.y, facingAway: right.x > left.x };
  });
  console.log(turn, 'left minus right skid height in meters', skids.heightDelta);
  assert.ok(skids.facingAway);
  const inside = right ? 1 : -1;
  assert.ok(inside * skids.heightDelta > 0.25 && inside * skids.screenDelta > 0,
    'The inside skid should be lower in both world and camera space');
  await page.keyboard.up(turn);
  await key(page, 'Space', 55);
  assert.ok(await page.evaluate(() => Math.abs(qa.scene.aircraft.body.rotation.z) < 0.001));
}

async function checkNoPickupRings(page) {
  const rings = await page.evaluate(() => {
    let count = 0;
    qa.scene.root.traverse(mesh => {
      if (mesh.geometry?.type === 'RingGeometry') count++;
    });
    return count;
  });
  assert.equal(rings, 0, 'No marker meshes around the pilot or rescue sites');
}

async function checkEmptyHook(page) {
  // Climb away while the empty hook is reaching toward the pickup.
  const passed = await page.evaluate(async () => {
    const { CONFIG } = await import('/src/config.js');
    const { surfaceAt } = await import('/src/world/Surface.js');
    const { world, heli, rope } = qa.state;
    const { cable, hook } = qa.scene;
    for (const site of [world.crates[0], world.refugees[0]]) {
      const radius = site.kind === 'crate' ? CONFIG.rope.crateRadius : CONFIG.rope.personRadius;
      const lift = CONFIG.heights.findIndex(altitude => altitude >= site.y + CONFIG.rope.minHeight);
      Object.assign(heli, { x: site.x + radius - 0.08, z: site.z, heading: 0,
        alt: CONFIG.heights[lift] + CONFIG.clearance, lift, level: 0, speed: 0, vertical: 0 });
      tick(6);
      draw();
      if (rope.phase !== 'drop' || !hook.visible) return false;
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
      tick();
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR' }));
      if (rope.phase !== 'retract') return false;
      for (let i = 0; i < 40 && rope.phase === 'retract'; i++) {
        draw();
        if (hook.position.y < surfaceAt(world, hook.position).y + 0.125) return false;
        tick();
      }
      draw();
      if (site.saved || hook.visible || cable.visible) return false;
    }
    return true;
  });
  assert.ok(passed, 'An aborted lift should reel the hook in above the terrain');
}

async function checkMovingPickups(page) {
  for (const level of [1, -1]) {
    const direction = level === 1 ? 'w' : 's';
    await page.evaluate(level => {
      const { heli, world } = qa.state;
      const site = level === 1 ? world.crates[1] : world.refugees[0];
      Object.assign(heli, { x: site.x + 1.5, z: site.z + level * 6, heading: 0,
        alt: 9.04, lift: 2, speed: 0, level: 0, vertical: 0 });
      qa.renderer.view.initialized = false;
    }, level);
    await key(page, direction);
    await page.evaluate(() => {
      for (let i = 0; i < 100 && qa.state.rope.phase !== 'haul'; i++) tick();
      draw();
    });
    assert.match(await page.innerText('#guide'), level === 1 ? /^Lifting crate$/ : /^Lifting survivor$/);
    assert.equal(await page.evaluate(() => qa.state.heli.level), level);
    // Accelerate, turn and climb during the lift. The visible load must
    // stay on the moving hook until the cable is wound in.
    for (const key of [direction, 'd', 'r']) await page.keyboard.down(key);
    await page.evaluate(() => { tick(12); draw(); });
    await shot(page, level === 1 ? 'moving-crate' : 'moving-survivor');
    assert.ok(await page.evaluate(async level => {
      const { CONFIG } = await import('/src/config.js');
      const { heli, rope } = qa.state;
      const { hook, cable, slings, rescues } = qa.scene;
      const load = rescues.find(item => item.site === rope.target);
      if (!load || heli.level !== 2 * level || heli.lift !== 3 || heli.heading <= 0) return false;
      for (let i = 0; i < 65 && rope.phase === 'haul'; i += 3) {
        draw();
        const sling = slings[load.site.kind];
        const tip = load.body.position.clone();
        tip.y += CONFIG.rope.hookHeight[load.site.kind];
        if (!load.body.visible || !sling.visible || !cable.visible || !hook.visible
          || hook.position.distanceTo(sling.position) > 0.001 || hook.position.distanceTo(tip) > 0.001) return false;
        tick(3);
      }
      draw();
      return rope.phase === 'idle' && load.site.saved && !load.body.visible && !hook.visible && !cable.visible;
    }, level));
    for (const key of [direction, 'd', 'r']) await page.keyboard.up(key);
  }
  assert.equal(await page.evaluate(() => qa.state.score), 625);
}

async function desktop(page) {
  const mode = () => page.evaluate(() => qa.mode);
  await shot(page, 'title');
  assert.equal(await page.inputValue('#seed-input'), 'TEMPEST');
  await page.click('#random-btn');
  assert.notEqual(await page.inputValue('#seed-input'), 'TEMPEST');
  await page.fill('#seed-input', 'TEMPEST');
  await page.click('#help-btn');
  await page.keyboard.press('Escape');
  assert.equal(await mode(), 'title');
  await page.click('#sound-btn');
  assert.equal(await page.getAttribute('#sound-btn', 'aria-pressed'), 'false');
  await page.keyboard.press('Enter'); // focused sound toggle
  await page.locator('#seed-input').press('Enter');
  assert.equal(await mode(), 'play');
  await shot(page, 'base');
  assert.equal(await page.innerText('#fuel'), '0%');
  for (const value of [20, 40, 60, 80, 100]) {
    await page.evaluate(() => { tick(21); draw(); });
    assert.equal(await page.innerText('#fuel'), value + '%');
    if (value === 60) await shot(page, 'fueling');
  }
  assert.equal(await page.innerText('#wind'), 'CALM');
  await checkMap(page);
  assert.equal(await page.locator('#cargo svg').count(), 5);
  assert.equal(await page.locator('#cargo .aboard').count(), 0);
  assert.ok(await page.evaluate(() => {
    const before = qa.scene.aircraft.rotor.rotation.y;
    tick(20);
    draw();
    return Math.abs(qa.scene.aircraft.rotor.rotation.y - before) > 0.3 && qa.audio.heli.master.gain.value === 0;
  }), 'Spinning silently on the pad');
  await page.keyboard.down('r');
  await page.evaluate(() => { tick(8); draw(); });
  const beforeTakeoff = await page.evaluate(async () => {
    const { ctx, heli } = qa.audio;
    const probe = ctx.createAnalyser();
    probe.fftSize = 4096;
    heli.master.connect(probe);
    const samples = new Float32Array(probe.fftSize);
    await new Promise(resolve => setTimeout(resolve, 160));
    probe.getFloatTimeDomainData(samples);
    heli.master.disconnect(probe);
    return { grounded: qa.state.heli.landed && qa.state.heli.height === 0,
      rms: Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length) };
  });
  console.log('Before liftoff', beforeTakeoff);
  assert.ok(beforeTakeoff.grounded && beforeTakeoff.rms > 0.01);
  await page.evaluate(() => { tick(82); draw(); });
  await page.keyboard.up('r');
  await shot(page, 'flight');
  await checkRotor(page);
  // Take the westward crossing on the default seed at cruising height.
  await key(page, 'w', 115);
  await checkRotor(page, true);
  await shot(page, 'cruise');
  await page.evaluate(() => { tick(144); draw(); });
  await shot(page, 'open-sea');
  assert.equal(await page.innerText('#location'), 'Open sea');
  assert.equal(await page.evaluate(() => qa.state.heli.level), 5);
  await key(page, 'Space', 104);
  await checkRotor(page);
  await key(page, 'Escape');
  assert.equal(await mode(), 'pause');
  await shot(page, 'pause');
  const pausedTime = await page.evaluate(() => qa.state.timeLeft);
  await key(page, 'w', 100);
  assert.equal(await page.evaluate(() => qa.state.timeLeft), pausedTime);
  await key(page, 'Escape');
  assert.equal(await mode(), 'play');
  await key(page, 'v');
  assert.equal(await page.innerText('#view'), 'S ↑');
  await checkMap(page);
  await shot(page, 'flipped');
  await key(page, 'v');
  await key(page, 'w', 18);
  assert.equal(await page.evaluate(() => qa.state.heli.level), 1);
  await page.click('#sound-btn');
  const muted = await page.getAttribute('#sound-btn', 'aria-pressed');
  assert.equal(muted, 'false');
  await page.waitForFunction(() => qa.audio.ctx.state === 'suspended');
  await key(page, 'Space');
  assert.equal(await page.evaluate(() => qa.state.heli.level), 0);
  assert.equal(await page.getAttribute('#sound-btn', 'aria-pressed'), muted);
  await page.click('#sound-btn');
  await page.waitForFunction(() => qa.audio.ctx.state === 'running');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await mode(), 'pause');
  await page.click('#secondary');
  await page.click('#start-btn');

  // Run the full mission through key events. Pause only to capture the
  // first winch. No position, score, time or objective overrides.
  const pilot = stopAtWinch => page.evaluate(stop => {
    let previous = '';
    function change(code) {
      if (code === previous) return;
      if (previous) window.dispatchEvent(new KeyboardEvent('keyup', { code: previous }));
      if (code) window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      previous = code;
    }
    const s = qa.state;
    for (let i = 0; i < 22500 && qa.mode === 'play'; i++) {
      change(qa.pilotKey(s));
      tick();
      if (stop && s.rope.phase === 'haul') break;
    }
    change('');
    draw();
    return { phase: s.rope.phase, status: s.status, score: s.score, lives: s.lives, elapsed: s.elapsed };
  }, stopAtWinch);
  assert.equal((await pilot(true)).phase, 'haul');
  await page.evaluate(() => { tick(10); draw(); });
  await shot(page, 'winch');
  await checkNoPickupRings(page);
  assert.ok(await page.evaluate(() => {
    const { cable, hook, slings } = qa.scene;
    return cable.visible && hook.visible && slings.crate.visible && !slings.person.visible
      && hook.position.distanceTo(slings.crate.position) < 0.001;
  }));
  const completed = await pilot(false);
  console.log('Browser flight', completed);
  assert.equal(completed.status, 'complete');
  await shot(page, 'complete');
  await page.click('#continue');
  assert.equal(await page.evaluate(() => qa.state.round), 2);
  assert.equal(await page.evaluate(() => qa.state.score), completed.score);
  await shot(page, 'round-two');
  await key(page, 'r', 210);

  // Stage rare camera and failure cases separately from the pilot run.
  await page.evaluate(() => {
    const { heli, storm } = qa.state;
    heli.x = storm.x - 18;
    heli.z = storm.z + 13;
    qa.renderer.view.initialized = false;
    tick();
  });
  await shot(page, 'storm');
  await page.evaluate(() => {
    const { heli, storm } = qa.state;
    heli.x = storm.x;
    heli.z = storm.z - 18;
    qa.renderer.view.initialized = false;
    tick();
    draw();
  });
  assert.ok(await page.evaluate(() => qa.state.turbulence > 0.5 && !qa.scene.weather
    && qa.scene.aircraft.body.rotation.z !== qa.state.heli.roll));
  assert.match(await page.textContent('#warning'), /Losing control/);
  assert.equal(await page.textContent('#wind'), 'Danger');
  assert.equal(await page.locator('#alt.falling').count(), 1);
  await shot(page, 'storm-overhead');
  await page.evaluate(() => {
    const s = qa.state;
    const t = s.world.refugees[0];
    s.heli.x = t.x - 6;
    s.heli.z = t.z - 2;
    s.heli.alt = t.y + 6;
    s.heli.lift = 2;
    qa.renderer.view.initialized = false;
    tick();
  });
  await shot(page, 'survivor');
  assert.equal(await page.locator('#alt.falling').count(), 0);
  await checkNoPickupRings(page);
  await page.evaluate(() => {
    qa.state.heli.alt = 26;
    qa.state.lives = 1;
    qa.state.fuel = 0.001;
    tick(65);
  });
  await shot(page, 'crash');
  await page.evaluate(() => tick(90));
  assert.equal(await mode(), 'result');
  await shot(page, 'lost');
  assert.equal(await page.textContent('#guide'), '');
  await page.click('#continue');
  assert.equal(await page.evaluate(() => qa.state.round), 1);
  assert.equal(await page.evaluate(() => qa.state.lives), 3);
  await shot(page, 'retry');
  const memory = await page.evaluate(() => ({ ...qa.renderer.gl.info.memory }));
  await key(page, 'r', 30);
  await key(page, 'Escape');
  await page.click('#secondary');
  await page.click('#start-btn');
  await shot(page, 'repeat');
  const repeated = await page.evaluate(() => ({ ...qa.renderer.gl.info.memory }));
  assert.deepEqual(repeated, memory);
  console.log('After replay', repeated);
  await checkBank(page, true);
  await key(page, 'Escape');
  await page.click('#secondary');
  await page.click('#start-btn');
  await checkBank(page, false);
  // Fly over an inlet inside the island radius but off the actual coast.
  await page.evaluate(async () => {
    const { groundAt } = await import('/src/world/Surface.js');
    const { world, heli } = qa.state;
    const home = world.islands[0];
    for (let angle = 0; angle < 2 * Math.PI; angle += 0.1) {
      const x = Math.cos(angle) * home.radius * 0.93;
      const z = Math.sin(angle) * home.radius * 0.93;
      if (groundAt(world, x, z) > -0.5) continue;
      Object.assign(heli, { x, z, alt: 18 });
      tick();
      draw();
      return;
    }
    throw new Error('Expected open water inside the harbor bounds');
  });
  assert.equal(await page.evaluate(() => qa.state.heli.surface.land), false);
  assert.equal(await page.innerText('#location'), 'Open sea');
  await checkEmptyHook(page);
  await checkMovingPickups(page);
}

async function tablet(page) {
  const hud = '#mission, #timer, #sound-btn, #pause-btn, #guide, #warning, #radar, #instruments, #touch>div';
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.tap('#start-btn');
  await page.evaluate(() => { tick(110); draw(); });
  await checkLayout(page, hud);
  await shot(page, 'ipad-ready');
  for (const level of [1, 2]) {
    await page.tap('[data-key=KeyR]');
    await page.evaluate(() => { tick(36); draw(); });
    assert.equal(await page.innerText('#alt'), String(level));
    assert.equal(await page.locator('#alt-bar .lit').count(), level);
  }

  const session = await page.context().newCDPSession(page);
  async function point(key, id) {
    const box = await page.locator('[data-key=' + key + ']').boundingBox();
    assert.ok(box.width >= 60 && box.height >= 54);
    return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  const rise = await point('KeyR', 1);
  const send = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', rise, await point('KeyW', 2));
  await page.evaluate(() => { tick(27); draw(); });
  assert.equal(await page.innerText('#alt'), '4');
  assert.equal(await page.innerText('#speed'), '+2');
  await shot(page, 'ipad-flight');
  await send('touchMove', rise, await point('Space', 2));
  await page.locator('[data-key=KeyW].held').waitFor({ state: 'detached' });
  await page.evaluate(() => tick(2));
  await send('touchMove', rise, await point('KeyD', 2));
  await page.locator('[data-key=KeyD].held').waitFor();
  await page.evaluate(() => tick(10));
  await send('touchEnd');
  assert.equal(await page.locator('#touch .held').count(), 0);
  assert.ok(await page.evaluate(() => qa.state.heli.heading > -1.3 && qa.state.heli.level === 2));
  await page.tap('[data-key=Space]');
  assert.ok(await page.evaluate(() => {
    tick();
    const h = qa.state.heli;
    if (!(h.speed > 9 && h.level === 0)) return false;
    const x = h.x;
    tick(45);
    return h.speed === 0 && h.x < x - 1;
  }));

  // Stage an aligned high hover separately from the full touch replay.
  await page.evaluate(() => {
    const { heli, world } = qa.state;
    const site = world.crates[0];
    Object.assign(heli, { x: site.x, z: site.z, alt: 17.04, heading: -Math.PI / 2, level: 1, speed: 5.6 });
    qa.renderer.view.initialized = false;
    tick();
    draw();
  });
  assert.match(await page.innerText('#guide'), /Approach lower or hover/);
  await page.tap('[data-key=Space]');
  await page.evaluate(() => { tick(2); draw(); });
  assert.match(await page.innerText('#guide'), /Slowing to hover/);
  await page.evaluate(() => {
    tick(40);
    draw(0.4);
  });
  assert.ok(await page.evaluate(() => {
    const { sun } = qa.renderer;
    const direction = sun.position.clone().sub(sun.target.position).normalize();
    return direction.y === 1 && direction.x === 0 && direction.z === 0;
  }), 'The ground shadow must stay directly beneath the skids');
  assert.match(await page.innerText('#guide'), /Lower/);
  assert.ok(await page.evaluate(() => {
    const { rope, heli } = qa.state;
    const { cable, hook, slings } = qa.scene;
    return rope.phase === 'preview' && !rope.target && rope.length > 5 &&
      cable.visible && hook.visible && !slings.crate.visible && !slings.person.visible &&
      hook.position.y < heli.alt - 4 && hook.position.y > heli.surface.y;
  }), 'The empty hook hangs below a high hover without connecting to the pickup');
  for (const [width, height] of [[768, 1024], [820, 1180], [1180, 820], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    await shot(page, 'ipad-' + width);
    await checkLayout(page, hud);
  }
  await send('touchStart', await point('KeyF', 1));
  await page.evaluate(() => { tick(46); draw(0.35); });
  await shot(page, 'ipad-winch');
  assert.match(await page.innerText('#guide'), /Lifting crate/);
  await page.evaluate(() => { tick(100); draw(0.35); });
  await send('touchEnd');
  assert.equal(await page.innerText('#alt'), '3'); // Elevated clearing on Gull
  assert.equal(await page.locator('#cargo .aboard').count(), 1);
  await shot(page, 'ipad-collected');
  // The ridge on Reef is so high that level 2 is below winch clearance.
  await page.evaluate(() => {
    const { heli, world } = qa.state;
    const site = world.refugees.find(p => p.y > 7 && p.y < 8);
    Object.assign(heli, { x: site.x, z: site.z, alt: 9.04, lift: 2 });
    tick(6);
    draw(0.4);
  });
  assert.match(await page.innerText('#guide'), /Too low.*Rise/);
  await page.tap('[data-key=KeyR]');
  await page.evaluate(() => { tick(130); draw(0.4); });
  assert.equal(await page.innerText('#rescued'), '1');
  await session.detach();

  // Stage the return leg. Fly the remote landing with the regular controls
  // and check that even a fully refueled helicopter still has a destination.
  await page.evaluate(() => {
    const s = qa.state;
    for (const crate of s.world.crates) crate.saved = true;
    s.cratesCollected = 5;
    s.score = 2625;
    s.fuel = 14;
    const tower = s.world.buildings.find(b => b.kind === 'tower');
    Object.assign(s.heli, { x: tower.x, z: tower.z, alt: 17.04, lift: 4 });
    tick();
    draw();
  });
  assert.match(await page.innerText('#guide'), /Find clear ground/);
  await page.evaluate(() => {
    Object.assign(qa.state.heli, { x: 6, z: 0 });
    tick();
    draw();
  });
  assert.match(await page.innerText('#guide'), /Hold Lower to deliver/);
  assert.match(await page.innerText('#warning'), /Land on clear ground/);
  await page.evaluate(() => {
    const s = qa.state, pad = s.world.helipads[1];
    Object.assign(s.heli, { x: pad.x, z: pad.z });
    tick();
    draw();
  });
  assert.match(await page.innerText('#guide'), /Lower for fuel.*Port Aurora/);
  await key(page, 'f', 145);
  assert.match(await page.innerText('#guide'), /Refueling.*Port Aurora/);
  await page.evaluate(() => { tick(180); draw(); });
  assert.equal(await page.innerText('#fuel'), '100%');
  assert.match(await page.innerText('#guide'), /5\/5 aboard.*Port Aurora/);
  await shot(page, 'ipad-return');
  await checkLayout(page, hud);
  await page.evaluate(() => { qa.state.timeLeft = 0.5; tick(32); draw(); });
  assert.equal(await page.textContent('#heading'), 'Delivery incomplete');
  assert.match(await page.innerText('#summary'), /Time ran out before delivery.*Port Aurora/);
  await shot(page, 'ipad-timeout');
}

async function mobile(page) {
  await shot(page, 'phone');
  await page.tap('#start-btn');
  const hud = '#mission, #timer, #sound-btn, #pause-btn, #guide, #radar, #instruments, #touch>div';
  await page.evaluate(() => tick(102));
  await shot(page, 'phone-flight');
  await checkLayout(page, hud);
  assert.match(await page.innerText('#guide'), /Rise/);
  await checkMap(page);
  await page.tap('#flip-btn');
  await page.evaluate(() => draw());
  assert.equal(await page.innerText('#view'), 'S ↑');
  await page.tap('[data-key=KeyR]');
  await page.evaluate(() => tick(25)); // Finish rotor spin-up before staging the approach.
  assert.equal(await page.evaluate(() => qa.state.status), 'running');
  assert.equal(await page.evaluate(() => qa.state.heli.landed), false);
  await page.setViewportSize({ width: 375, height: 667 });
  await shot(page, 'compact');
  // Low approach over a nearby island.
  await page.evaluate(() => {
    const { heli, world } = qa.state;
    const target = world.crates[0];
    heli.x = target.x + 5;
    heli.z = target.z - 17;
    heli.alt = target.y + 13;
    heli.lift = 4;
    qa.renderer.view.initialized = false;
    tick();
  });
  await shot(page, 'compact-flight');
  await checkLayout(page, hud);
  await page.setViewportSize({ width: 844, height: 390 });
  await shot(page, 'landscape');
  await checkLayout(page, hud);
  await checkMap(page);
  for (const width of [568, 720]) {
    await page.setViewportSize({ width, height: width === 568 ? 320 : 360 });
    await page.evaluate(() => {
      const s = qa.state;
      const target = s.world.refugees[0];
      s.heli.x = target.x;
      s.heli.z = target.z;
      s.heli.alt = target.y + 12;
      qa.renderer.view.initialized = false;
      tick();
      s.wind = 0.65;
    });
    await shot(page, 'wind-' + width);
    assert.equal(await page.evaluate(() => qa.state.rope.phase), 'preview');
    assert.equal(await page.textContent('#guide'), '');
    assert.match(await page.textContent('#warning'), /Turn away now/);
    await checkLayout(page, hud + ', #warning');
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.tap('#pause-btn');
  await page.tap('#secondary');
  await shot(page, 'landscape-title');
  await checkLayout(page, '#start-btn, #help-btn, .seed, .brand, .best, #sound-btn');
  await page.setViewportSize({ width: 320, height: 568 });
  await shot(page, 'small');
  await checkLayout(page, '#start-btn, #help-btn, .seed, .brand, .best, #sound-btn');
  await page.tap('#start-btn');
  await shot(page, 'small-flight');
  await checkLayout(page, hud);
  assert.ok(await page.evaluate(() => {
    const { camera } = qa.renderer;
    const center = qa.scene.aircraft.body.position.clone().project(camera);
    const mapTop = document.querySelector('#radar').getBoundingClientRect().top;
    return (1 - center.y) * innerHeight / 2 + 40 < mapTop;
  }), 'The minimap must clear the helicopter at lift-off');
}

// Run the actual packaged application with its native scheduler and no
// network. This pass deliberately has no route substitution or test hooks.
async function standalone() {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, offline: true });
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  await page.goto(pathToFileURL('dist/Cyclone-2026.html').href);
  await page.evaluate(() => document.fonts.ready);
  assert.ok(await page.locator('#start-btn').isEnabled());
  await page.screenshot({ path: images + '/offline.png' });
  await page.keyboard.press('Enter');
  await page.keyboard.down('r');
  await page.waitForFunction(() => Number(document.querySelector('#alt').textContent) >= 4);
  await page.keyboard.up('r');
  await page.keyboard.press('w');
  await page.waitForFunction(() => document.querySelector('#speed').textContent === '+1');
  await page.click('#sound-btn');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => document.querySelector('#speed').textContent === '0');
  await page.keyboard.press('Escape');
  await page.locator('#briefing').waitFor({ state: 'visible' });
  await page.keyboard.press('Escape');
  await page.locator('#briefing').waitFor({ state: 'hidden' });
  await page.close();
  console.log('Offline file launch, climb, cruise, hover and pause passed');
}

try {
  const page = await openPage();
  await desktop(page);
  await page.close();
  const phone = await openPage(true);
  await replayTouchFlight(phone, shot);
  await phone.reload();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.evaluate(() => document.fonts.ready);
  await mobile(phone);
  await phone.reload();
  await phone.evaluate(() => document.fonts.ready);
  await tablet(phone);
  await phone.close();
  await standalone();
  assert.deepEqual(errors, []);
  console.log('Browser checks passed. Screenshots in ' + images);
} finally {
  await browser.close();
}
