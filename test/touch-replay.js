import assert from 'node:assert/strict';

// Based on a sight-only route flown with the small map and the 3D view.
// Braking points account for the glide distance at each speed.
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
    // Settle the camera after the skipped render frames at each stop.
    await page.evaluate(() => draw(0.35));
  }

  // Search both sides of Ember, then cross to the western fuel stop.
  await fly('t110 r82 t18 a12 w70 t346 b53 v a41 w25 t47 b33 f33 v t7');
  await shot(page, 'touch-rescue');
  assert.match(await page.innerText('#guide'), /Lifting survivor/);
  await fly('t89 r40 d59 w27 t120 b33 a71 w7 t103 b26');
  assert.equal(await page.innerText('#rescued'), '1');
  await shot(page, 'touch-approach');
  await fly('f42 t17');
  await shot(page, 'touch-winch');
  assert.match(await page.innerText('#guide'), /Lifting crate/);
  await fly('t70 r41 d76 w55 t178 b46 a24 w28 t85 b33 w26 t49 b33 v a20 w43 t236 b40');
  assert.equal(await page.innerText('#crates'), '1/5');
  assert.equal(await page.locator('#cargo .aboard').count(), 1);
  await fly('w28 t164 b33 f67');
  await shot(page, 'touch-winch-south');
  assert.match(await page.innerText('#guide'), /Lifting crate/);
  await fly('t69 r41 v a91 w27 t63 b33 f210');
  assert.equal(await page.innerText('#crates'), '2/5');
  assert.equal(await page.innerText('#location'), 'Fern');
  assert.equal(await page.innerText('#fuel'), '100%');

  // Shelter on Fern for 58 seconds while the cyclone crosses the route,
  // then fly northeast across the channel and up the northern chain.
  await fly('t720');
  await shot(page, 'touch-shelter');
  assert.match(await page.innerText('#warning'), /Wait on the ground/);
  assert.doesNotMatch(await page.innerText('#guide'), /lift off/);
  await fly('t2760 r81 a2 w70 t924 b53 a11 w27 t157 b33 v v a11 w55 t196 b46 d11 w27 t118 b33');
  await fly('f130 r42 a65 w26 t83 b33 f210');
  assert.equal(await page.innerText('#crates'), '3/5');
  assert.equal(await page.innerText('#location'), 'Pandan');
  assert.equal(await page.innerText('#fuel'), '100%');
  await fly('r80 d43 w55 t187 b46 d56 w42 t242 b40 d18 w28 t90 b33 v');

  // Reverse the view for Anise and Umbra, then turn northwest for home.
  await fly('d32 w71 t720 b53 a7 w27 t82 b33 w6 t16 b26 f144');
  assert.equal(await page.innerText('#crates'), '4/5');
  await fly('r42 a5 w55 t153 b46 a3 w55 t207 b46 a22 w54 t170 b46 d14 w28 t119 b33 w7 t16 b26 f143');
  assert.equal(await page.innerText('#crates'), '5/5');
  assert.equal(await page.locator('#cargo .aboard').count(), 5);
  assert.match(await page.innerText('#guide'), /Land on Port Aurora/);
  await shot(page, 'touch-return');
  await fly('r42 d98 v w70 t659 b53 a4 w41 t123 b40 d24 w28 t87 b33 f194');
  await shot(page, 'touch-complete');
  assert.equal(await page.textContent('#heading'), 'Mission complete');
  assert.match(await page.innerText('#summary'), /Five crates delivered to Port Aurora/);
  assert.equal(await page.textContent('#guide'), '');
  assert.equal(await page.textContent('#lives'), '3');
  await session.detach();
}
