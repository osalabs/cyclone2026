# Cyclone 2026 · ZX Rescue

Fly a rescue helicopter across a seeded archipelago. Recover five medical crates and land at Port Aurora before the six-minute timer expires. Pick up survivors for extra points. A completed round carries your score and remaining aircraft into a new archipelago with a faster storm.

## Start a flight

For a standalone copy, run `npm ci` and `npm run build` with Node.js 22+ installed. Open `dist/Cyclone-2026.html` directly in a browser. The generated file contains the game, fonts and license notices, and can be copied to another machine.

### Run from source

Serve the project root over HTTP. No install, build step, CDN, account or API key is needed to play.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open [the game](http://127.0.0.1:8000/) in a browser with WebGL enabled. The title screen lets you edit or roll a map seed. The default is `TEMPEST`. Only the best score and mute preference are saved locally.

1. **Fuel and lift off.** The tank fills in five audible 20% steps. The blades turn silently while you wait. Tap **R** to rise one level or hold to climb. The motor starts as soon as you command takeoff. The skids leave the pad about a quarter of a second later. You start facing west. Use level 4 for cruising.
2. **Search by sight.** Hold **W** for speed +4 or +5 over open water. Release to cruise and tap **S** to slow down as the coast comes into view. Turn with **A** and **D**. Look for gold medical crates and waving survivors. Fly past the island center and flip the view with **V** to check behind ridges.
3. **Watch for the hook.** The empty hook drops as you pass near a survivor or crate, even high above it. Tap **Space** early to coast into a hover. Allow about 12 m to stop at +5 and just over 1 m at +1. Center the cabin’s shadow on the pickup, then hold **F**. Descent stops when the winch can reach the load. If you are already too low, tap **R**. A pass at speed +1 or −1 within reach also brakes for pickup when you release the speed control. Hold position until the score appears.
4. **Return.** Each crate you recover fills one gold box. When all five are full, fly back to Port Aurora at the center of the map. Hover over the orange H and hold **F** to touch down. Two outlying islands also have fuel pads. A low fuel warning appears at 30%. Striking water, an obstacle or an aircraft, landing too fast, or running out of fuel costs a life. You keep the supplies you have collected.

A crate earns 500 points and a survivor earns 125. Returning to base awards 5 points per remaining second, rounded up, plus 100 per remaining life.

## Islands to try

Each 840 × 840 m chart has 12–15 islands. Port Aurora is always at the center, with two distant fuel stops to discover. Even a tiny island can have supplies or a survivor. During long crossings you may lose sight of land entirely. Check your heading and the storm on the small map.

The same seed and round reproduce the same terrain and rescue sites in this build. Routes from earlier builds have changed.

| First-round seed | What to look for |
| --- | --- |
| `TEMPEST` | A spread-out first flight with short approaches and long crossings |
| `ZXRESCUE` | A more challenging open-ocean search with long legs between islands |
| `COVE` | A winding strait with islands on both banks |
| `THUNDER` | Several chains leading away from home |
| `GULL` | A broad gulf and groups of shorter crossings |

## Controls

| Input | Action |
| --- | --- |
| A / D or ← / → | Turn left / right |
| W / S or ↑ / ↓ | Step speed up / down. Hold to repeat. Negative levels reverse, zero hovers. |
| R / F | Rise / descend by one level. Hold to repeat. |
| Space | Coast to a hover. The faster you fly, the earlier you need to brake. |
| L | Brake and land within 7 m of the ground. Rise to cancel. |
| V | Flip the camera and radar between north and south |
| Mouse wheel | Adjust camera tilt |
| Esc | Pause or resume. Switching away also pauses the mission. |

On a touch screen, use your left thumb for **Rise** and **Lower**. Use your right thumb for **Forward**, **Back** and the turn arrows. Slide between directions to steer. Crossing the center releases the direction you were holding. Tap **Hover** directly to brake. Tap **View** to flip the camera and map. Hold **Lower** to land.

The height gauge shows the selected flight level. Levels 1–5 put the skids at 6, 8, 11, 16 and 19 m above sea level. Level 6 reaches the ceiling at about 25 m. Level 0 requests touchdown. When taking off from an elevated pad, the first step skips any levels that would leave too little room above it.

**The helicopter holds altitude across the shoreline.** Fly too low into rising terrain and you will crash. The winch works between 1.5 and 7 m above the pickup. A hillside can bring a crate within reach at level 3 even when level 2 would be too low. Strong downdrafts can still push you toward the ground.

The small, noninteractive map shows island names, your heading, passing planes and the moving storm. Supplies, survivors and helipads are only visible in the world. The cyclone itself is invisible from the cockpit. Look for the red swirl on the map, watch the wind gauge and steer clear if the helicopter starts shaking. Avoid aircraft near the flight ceiling.

The speaker button toggles sound. The main rotor uses the four plain blades and apparent rotation of the earlier build. At higher speeds it can appear to spin backward, depending on the frame rate. The tail rotor has its own speed curve to keep it moving visibly through second gear. The blade beat accelerates from 12 pulses per second in hover to 24 at full speed in calm air.

## Project structure

- `src/world/Geography.js` chooses island sizes, leaves open-water passages between them and shapes the terrain. `Surface.js` interpolates the same triangles as the rendered terrain.
- `src/world/WorldGen.js` distributes supplies by distance, selects two widely separated fuel stops, grades clearings and reserves space for settlements and trees.
- `src/systems/Mission.js` runs the fixed 60 Hz simulation independently of WebGL, the DOM and audio. Seed and round determine coastlines, placements, weather and traffic. Old versions used a different map generator.
- `src/world/FlightScene.js` renders the simulation. The meshes are built in code, with batched rigid parts, instanced trees, and separate moving joints. [Helicopter preview](http://127.0.0.1:8000/?debug=heli) supports drag and wheel zoom.
- `src/ui/` contains the flight display and named minimap. `src/main.js` manages menus, lifecycle, input and sound.

## Verification

See the [independent flight review and remaining playtest questions](docs/flight-review.md).

Use Node.js 22+ to run the headless simulation suite. It checks island size, land coverage, shoreline connectivity and sea-only views through the flight camera, samples 169 points across each rotated building footprint on 250 maps and checks storm motion, shoreline altitude, rotor motion at 30 and 60 Hz, bank direction, fuel ticks, 100 flights using ordinary controls and known crate coordinates, landing and pickup rules, collisions, recovery and progression.

```sh
npm test
```

The browser suite also needs the locked development dependency and an installed Chrome browser. Set `CHROME_PATH` to use another Chromium executable.

```sh
npm ci
npm run test:browser
```

The Playwright suite serves files directly from the checkout, replaces the frame scheduler with a controlled clock, and sends keyboard events through a complete mission. It checks the actual skid heights in both turns, the empty hook and interrupted lifts, touch layouts, map contents, motor audio before liftoff and during flight, pause, retry, WebGL resource counts and console errors. The 375 × 667 touch replay in `test/touch-replay.js` repeats a flight planned from screenshots of the THUNDER seed. It uses touch inputs for a survivor rescue, five crates, two fuel stops and the final landing. A separate tablet check uses simultaneous touches, slides a thumb across the steering pad, checks the shadow and lift guide, and holds Lower for a pickup. It checks both orientations at iPad screen sizes. This verifies the route under a controlled clock. Physical phone performance and first-time player experience need separate testing. Storm and crash screenshots use separately staged scenarios. A final pass opens the packaged copy offline with the real frame scheduler and flies from the home pad. Captures go to `.playtest/screens/`.

## Credits

An unofficial, original rescue game inspired by classic 1980s flight games. No original Cyclone assets, ROM, or code are used. See [LICENSE](LICENSE) for project terms.

The local `vendor/` directory contains [Three.js 0.160.0](vendor/three-LICENSE.txt) (MIT) and Latin WOFF2 subsets of [Barlow](vendor/barlow-LICENSE.txt), [Barlow Condensed](vendor/barlow-condensed-LICENSE.txt) and [Archivo Black](vendor/archivo-black-LICENSE.txt) from Fontsource (SIL Open Font License).
