# Flight review · 16 December 2026

## Tablet flight and pickup review

The independent reviewer rated the revised flight controls **9.90/10** after retesting three fixes. The tests used Chrome touch emulation, synthetic flight inputs and Web Audio measurements. Safari performance, the feel of the controls in hand and sound through the iPad speakers still need a physical device.

| Area | Score | Observation |
| --- | ---: | --- |
| Flight, rescue and progression | 3.00 / 3 | The full touch replay covered both views, five crates, one rescue and two fuel stops. All three lives remained. |
| World generation and hazards | 2.00 / 2 | Extended stretches without visible land make the map and fuel gauge useful in transit. |
| Models and feedback | 2.00 / 2 | The shadow falls directly under the skids. Rotor output measured silent on the pad and increased from hover to cruise. |
| Interface and controls | 1.45 / 1.5 | The layout passed 16 simulated viewport sizes. Thumb reach and prolonged use still need testing on hardware. |
| Reliability and verification | 1.45 / 1.5 | Physical phone frame timing and first-time player evidence are missing. |

### What changed after testing

The earlier code at `940bbe5` could acquire a target in motion. The next build required a full stop while a slanted shadow made alignment misleading. The [Spectrum game notes](https://www.zx-spectrum-archive.uk/titles/830-cyclone) describe the shadow and hovering over supplies. The [X-Plane Helicopter mobile controls](https://toucharcade.com/games/x-plane-helicopter) informed the choice to put height under the left thumb.

The new flight model has six airborne levels. A slow pass at ±1 at either of the two lowest levels brakes into a hover for pickup. A pilot hovering higher can follow the shadow and hold Lower. The test flight used separate left and right touches, slid from Forward through the center to a turn without applying the brake, then tapped Hover and verified the glide.

- **Braking.** At +4 the aircraft travels about 8.38 m after Hover. The alignment message used to invite the pilot to descend while still moving past the target. It now waits until the glide ends.
- **Landing.** The reviewer reproduced a collision during assisted landing from level 1 at +4. The assist now completes the glide before lowering the skids to the pad.
- **Pickup edges.** On a grazing pass the last part of the glide could carry the helicopter just out of reach. The winch now allows 0.30 m of extra movement once a target has been acquired. All 7,296 reviewer simulations at 96%, 99% and 99.9% of the capture radius succeeded. Another 608 checks covered near misses and deliberate departures. No targeting rings or map markers were added.

The full `THUNDER` touch replay earned 3,840 points with 3:03 left. The route was originally planned from screenshots. Its braking points and height inputs have been adjusted for the new flight model.

## Previous geography review

The following results are from the 840 m world revision at `521da6e`, before the tablet flight changes.

The previous tests measured route lengths and the number of islands near home. They missed two problems. Most islands had nearly the same area because all needed room for a village, and the next shoreline was usually already on screen. The [archived Spectrum map](https://maps.speccy.cz/map.php?id=Cyclone) and [flight screenshots](https://thekingofgrabs.com/2018/01/25/cyclone-zx-spectrum/) informed the spacing and scale of this revision. The new generator still creates original layouts from the seed.

These figures compare the same 50 first-round seeds in three builds. Each column summarizes a typical map. Land area is estimated by counting dry terrain samples after site placement.

| Measurement | Git `940bbe5` | Previous build | New build |
| --- | ---: | ---: | ---: |
| World width | 420 m | 420 m | 840 m |
| Median land coverage | 14.7% | 19.8% | 3.9% |
| Median largest-to-smallest area ratio | 26.8× | 2.4× | 24.1× |
| Typical nearest island center | 95 m | 76 m | 139 m |
| Median share of desktop samples with no visible land | 2.6% | 0% | 25.7% |

The reviewer flew from each island center to its nearest unvisited neighbor at +4 and 18.5 m, projecting dry terrain through the current camera every 4 m. The median longest continuous stretch without visible land was about 10 seconds on desktop and 12 seconds in portrait. The sample used `ZXRESCUE`, `THUNDER`, `COVE`, `GULL` and `T4` through `T49`. These are simulated views. Flight direction, altitude, screen shape and search order affect the result.

## Pacing and fuel

The reviewer found that waiting for a 20% warning could leave too little fuel to return at +3. The warning now starts at 30%. The clock remains six minutes. `TEMPEST` is the new starting seed because the reviewer found `ZXRESCUE` unusually demanding even among the more open layouts.

A simulated search pilot finished 352 of 360 attempts across three speeds (+3, +4, +5), two storm speeds (rounds 1 and 7) and 60 seeds. It checked both camera views, approximated occlusion, slowed near stops and reacted every 200 ms. It topped up when passing a pad under 60% fuel and diverted to a known pad under 30%. It refueled on 341 flights. Eight ran out of time and none ran out of fuel. The pilot assumes immediate recognition of visible cargo, so its completion rate is only a check on feasibility.

## Findings that changed the score

The reviewer revised the earlier 9.65 estimate to 9.45 after checking skid positions, foundation corners and low approaches. The corrected flight passed at 9.80. The side hoist and a complete touch flight planned from screenshots brought the rating to 9.85. The new geography earned the final 0.05 increase.

- **Banking.** At forward speed 2 the right skid used to rise about 40 cm in a right turn. The browser now measures the inside skid about 55 cm lower in either direction after a quarter turn. The aircraft stays level while pivoting in hover.
- **Exploration.** The ground cursor, pickup circles and proximity hints are gone. The winch starts only in hover at 1.5–7 m. A fast pass no longer collects cargo or plays a false attachment sound. Holding Lower at the lower limit no longer stalls the rescue.
- **Scenery and navigation.** On the earlier map generator, the reviewer found significant terrain errors on 232 of 10,809 foundations. After reserving room for each foundation and its supporting triangles, the same 250 seeds had zero significant errors on 10,786 buildings. The location footer now uses the land surface at the aircraft.
- **Final checks.** The hook cleared terrain in 58 sampled frames from four canceled pickups. No takeoff guidance remained behind the win or loss dialog.

## Device checks still open

- Compare the same first-round seed on desktop and phone. Check steering and hovering during a low pass over a busy village, especially in strong wind or with an aircraft overhead.
- Watch a first-time player look for a crate beyond the center of an island. Check whether they try the opposite camera view, recognize the start of the lift and find the home pad again.

## Reproduce the automated checks

Run `npm test` and `npm run test:browser` as described in the [README](../README.md). The latter rebuilds the standalone game. The [touch replay](../test/touch-replay.js) uses seed `THUNDER` at 375 × 667 and a controlled clock. The [browser tests](../test/browser.js) also run a separate tablet flight and staged pickup at 1024 × 768, with layout checks in portrait and landscape.

The independent search and route comparisons above were separate experiments. The [camera regression test](../test/crossing.test.js) checks for continuous stretches of clear water using the entire bounding box of each island on both desktop and portrait screens. The automated suites cover terrain integrity, normal flight, keyboard and touch controls, and the offline build.
