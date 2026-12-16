import assert from 'node:assert/strict';

// Recorded from a sight-only flight, using the small map and the 3D view.
// Replay thumb inputs against the fixed simulation clock. No coordinates,
// flight state or seed-specific assistance are read from the simulation.
export async function replayTouchFlight(page, shot) {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.fill('#seed-input', 'THUNDER');
  await page.tap('#start-btn');
  const session = await page.context().newCDPSession(page);
  const buttons = { a: 'KeyA', d: 'KeyD', w: 'KeyW', s: 'KeyS', r: 'KeyR', f: 'KeyF', b: 'Space' };
  // Button followed by hold ticks at 60 Hz. t coasts, v flips the view.
  async function fly(sequence) {
    for (const token of sequence.split(' ')) {
      const code = token[0], ticks = Number(token.slice(1) || 1);
      if (code === 'v') await page.tap('#flip-btn');
      const key = buttons[code];
      if (key) {
        const box = await page.locator('[data-key=' + key + ']').boundingBox();
        const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
      }
      await page.evaluate(n => tick(n), ticks);
      if (key) await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await page.evaluate(() => draw());
  }

  // Search both sides of Ember, then cross to the western fuel stop.
  await fly('t110 r92 t20 a12 w70 t372 b7 v a41 w25 t63 b8 f50 v t27');
  await shot(page, 'touch-rescue');
  assert.match(await page.innerText('#guide'), /Lifting survivor/);
  await fly('t48 r49 d59 w27 t136 b8 a71 w7 t115 b7');
  assert.equal(await page.innerText('#rescued'), '1');
  await shot(page, 'touch-approach');
  await fly('f64 t23');
  await shot(page, 'touch-winch');
  assert.match(await page.innerText('#guide'), /Lifting crate/);
  await fly('t48 r55 d76 w55 t200 b9 a24 w28 t101 b9 w26 t65 b7 v a20 w43 t255 b8');
  assert.equal(await page.innerText('#crates'), '1/5');
  await fly('f18 w28 t180 b8 f82');
  await shot(page, 'touch-winch-south');
  assert.match(await page.innerText('#guide'), /Lifting crate/);
  await fly('t60 r57 v a91 w27 t79 b7 f193');
  assert.equal(await page.innerText('#crates'), '2/5');
  assert.equal(await page.innerText('#location'), 'Fern');
  assert.equal(await page.innerText('#fuel'), '100%');

  // Northeast across the channel, then up the northern chain.
  await fly('r87 a2 w70 t950 b8 a11 w27 t173 b8 v v a11 w55 t218 b8 d11 w27 t134 b8');
  await fly('f124 r52 a65 w26 t99 b8 f177');
  assert.equal(await page.innerText('#crates'), '3/5');
  assert.equal(await page.innerText('#location'), 'Pandan');
  assert.equal(await page.innerText('#fuel'), '100%');
  await fly('r78 d43 w55 t210 b8 d56 w42 t261 b7 d18 w28 t105 b7 v');

  // Reverse the view for Anise and Umbra, then turn northwest for home.
  await fly('d32 w71 t680 t66 b8 a7 w27 t98 b7 w6 t28 b8 f144');
  assert.equal(await page.innerText('#crates'), '4/5');
  await fly('r68 a5 w55 t175 b9 a3 w55 t230 b8 a22 w54 t192 b7 d14 w28 t135 b9 w7 t28 b8 f143');
  assert.equal(await page.innerText('#crates'), '5/5');
  await fly('r67 d98 v w70 t685 b8 a4 w41 t142 b9 d24 w28 t103 b7 f194');
  await shot(page, 'touch-complete');
  assert.equal(await page.textContent('#heading'), 'Mission complete');
  assert.equal(await page.textContent('#guide'), '');
  assert.equal(await page.textContent('#lives'), '3');
  await session.detach();
}
