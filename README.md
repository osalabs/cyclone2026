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

1. **Fuel and lift off.** The tank fills in five audible 20% steps. Hold **R** to climb to about 12 m above the home pad. The clock starts at takeoff. You always start facing west.
2. **Search by sight.** Hold **W** for speed +4 or +5 over open water. Release to cruise and tap **S** to slow down as the coast comes into view. Turn with **A** and **D**. The helicopter banks into a turn as it picks up speed and pivots level in a hover. Search each island for gold medical crates and waving survivors. Check both shores and fly past the island center. Flip the view with **V** to see behind ridges. Brake with **Space** directly above a crate or survivor. Use the terrain and the helicopter’s shadow to judge your approach.
3. **Winch.** Hold **F** while hovering above the site. The winch engages only in hover, 1.5–7 m above the clearing. Keep the skids centered over the pickup. The hoist lowers from the right side and descent stops during the lift. Stay in range until the score appears. An interrupted lift returns the target to its original location.
4. **Return.** After five crates fly back to Port Aurora at the center of the map. Stop over the orange H and hold **F** until the skids touch down. Two outlying islands also have fuel pads. Top up at any H. The fuel warning starts at 30% to give you time to get back to a pad. A fast moving touchdown, sea impact, obstacle, aircraft collision or empty tank costs a life. Collected items survive a crash.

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
| R / F | Rise / descend |
| Space | Brake to hover |
| L | Stop and land over land at or below 7 m. Rise to cancel. |
| V | Flip the camera and radar between north and south |
| Mouse wheel | Adjust camera tilt |
| Esc | Pause or resume. Switching away also pauses the mission. |

On a touch screen, hold **Rise** or **Lower**, steer with the curved arrows and adjust speed with **Faster** and **Slower**. Tap **View** to reverse the camera and **Hover** to stop. Use **Lower** to land. Camera tilt and assisted landing are mouse and keyboard extras.

The small, noninteractive map shows island names, your heading, passing planes and the moving storm. Supplies, survivors and helipads are only visible in the world. The cyclone itself is invisible from the cockpit. Look for the red swirl on the map, watch the wind gauge and steer clear if the helicopter starts shaking. Avoid aircraft near the flight ceiling.

The speaker button toggles sound. Each of the four blades produces a beat, from six beats per second in hover to fourteen at full speed in clear air. The engine spools down after touchdown.

## Project structure

- `src/world/Geography.js` chooses island sizes, leaves open-water passages between them and shapes the terrain. `Surface.js` interpolates the same triangles as the rendered terrain.
- `src/world/WorldGen.js` distributes supplies by distance, selects two widely separated fuel stops, grades clearings and reserves space for settlements and trees.
- `src/systems/Mission.js` runs the fixed 60 Hz simulation independently of WebGL, the DOM and audio. Seed and round determine coastlines, placements, weather and traffic. Old versions used a different map generator.
- `src/world/FlightScene.js` renders the simulation. The meshes are built in code, with batched rigid parts, instanced trees, and separate moving joints. [Helicopter preview](http://127.0.0.1:8000/?debug=heli) supports drag and wheel zoom.
- `src/ui/` contains the flight display and named minimap. `src/main.js` manages menus, lifecycle, input and sound.

## Verification

See the [independent flight review and remaining playtest questions](docs/flight-review.md).

Use Node.js 22+ to run the headless simulation suite. It checks island size, land coverage, shoreline connectivity and sea-only views through the flight camera, samples 169 points across each rotated building footprint on 250 maps and checks storm motion, rotor speed, bank direction, fuel ticks, 100 flights using ordinary controls and known crate coordinates, landing and pickup rules, collisions, recovery and progression.

```sh
npm test
```

The browser suite also needs the locked development dependency and an installed Chrome browser. Set `CHROME_PATH` to use another Chromium executable.

```sh
npm ci
npm run test:browser
```

The Playwright suite serves files directly from the checkout, replaces the frame scheduler with a controlled clock, and sends keyboard events through a complete mission. It checks the actual skid heights in both turns, the cable during interrupted lifts, touch layouts, map contents, rotor levels via Web Audio, pause, retry, WebGL resource counts and console errors. The 375 × 667 touch replay in `test/touch-replay.js` repeats a flight planned from screenshots of the THUNDER seed. It uses touch inputs for a survivor rescue, five crates, two fuel stops and the final landing. This verifies the route under a controlled clock. Physical phone performance and first-time player experience need separate testing. Storm and crash screenshots use separately staged scenarios. A final pass opens the packaged copy offline with the real frame scheduler and flies from the home pad. Captures go to `.playtest/screens/`.

## Credits

An unofficial, original rescue game inspired by classic 1980s flight games. No original Cyclone assets, ROM, or code are used. See [LICENSE](LICENSE) for project terms.

The local `vendor/` directory contains [Three.js 0.160.0](vendor/three-LICENSE.txt) (MIT) and Latin WOFF2 subsets of [Barlow](vendor/barlow-LICENSE.txt), [Barlow Condensed](vendor/barlow-condensed-LICENSE.txt) and [Archivo Black](vendor/archivo-black-LICENSE.txt) from Fontsource (SIL Open Font License).
