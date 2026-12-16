# Flight review · 16 December 2026

The independent reviewer rated the 840 m world **9.90/10**. This is the reviewer's judgment based on code inspection, browser checks and simulated flights. Physical device performance and first-time player feedback remain open.

| Area | Score | Observation |
| --- | ---: | --- |
| Flight, rescue and progression | 3.00 / 3 | The new touch replay covered both views and finished with three lives. |
| World generation and hazards | 2.00 / 2 | Extended stretches without visible land make the map and fuel gauge useful in transit. |
| Models and feedback | 2.00 / 2 | The side hoist makes the lift easier to follow. |
| Interface and controls | 1.45 / 1.5 | Touch controls can cover a pickup until the player moves or flips the view. |
| Reliability and verification | 1.45 / 1.5 | Physical phone frame timing and first-time player evidence are missing. |

## Geography review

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

Run `npm test` and `npm run test:browser` as described in the [README](../README.md). The latter rebuilds the standalone game. The [touch replay](../test/touch-replay.js) uses seed `THUNDER` at 375 × 667 and a controlled clock. It earned 3,860 points, collecting five crates and one survivor with three lives and 3:07 remaining after visiting both remote pads. Decisions for the original flight were made between still frames.

The independent search and route comparisons above were separate experiments. The [camera regression test](../test/crossing.test.js) checks for continuous stretches of clear water using the entire bounding box of each island on both desktop and portrait screens. The automated suites cover terrain integrity, normal flight, keyboard and touch controls, and the offline build.
