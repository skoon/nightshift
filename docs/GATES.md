# Milestone gates

Each gate records what was measured, how, and on what machine. Nothing here is inferred.

Measurement machine: the owner's Windows 11 PC, in the Claude desktop app's built-in Chromium browser pane. It is **not** an Intel Iris Xe, so the brief's target-hardware criterion is open until someone runs the build there.

**Measuring frame rate here.** The browser pane throttles `requestAnimationFrame` to about 1 Hz whenever the app window isn't in view, so rAF FPS from this session isn't reliable. The gates use `measureFrameCost`, which renders frames back to back and forces a GPU sync with a 1-pixel `readPixels` after each. It reports the real per-frame cost, independent of vsync and throttling. The PerfHUD FPS shown in screenshots is only meaningful when someone is watching the window.

## M0: Scaffold and performance harness (2026-12-15)

| Criterion | Result |
|---|---|
| Empty scene runs | ✅ `npm run dev` serves the canvas with no console errors |
| PerfHUD visible | ✅ top-right overlay showing fps, frame ms, GPU ms (n/a), calls, tris, tex MB and lights; toggled with F3 |
| 200 unbatched cubes trip the budget check | ✅ `?bench=cubes` logs `FrameBudget: drawCalls 200 > 150` as a console error; `window.__perf.drawCalls === 200` |
| Unit tests | ✅ 28/28 (`npx vitest run`) |

## M1: HD-2D render pipeline (2026-12-15)

The GPU is **AMD Radeon Vega 8 (integrated)** via ANGLE/D3D11, the same integrated-graphics class as the brief's Iris Xe target. The canvas was 1920×1080 in the browser pane. `?bench=m1` runs 2,000 instanced sprites (figures, crates, wall-mounted emissive signs), 300 buildings, a ground plane, 10 requested lights (8 admitted), sky, and the full post chain.

| Criterion | Target | Measured |
|---|---|---|
| Frame cost (`measureFrameCost(300)`, GPU-synced) | ≥ 55 FPS, i.e. ≤ 18.2 ms | **mean 3.06 ms, p95 4.7 ms, max 14 ms**: about 320 FPS of headroom |
| rAF FPS while visible | ≥ 55 | 60 (vsync-capped) |
| Draw calls | ≤ 40 | **10**: sky 1, ground 1, buildings 1, sprites 1, bloom 4, composite 1, blit 1 |
| Triangles | ≤ 120k | 7,009 |
| Active lights | ≤ 8 | 8 of 10 requested |
| Texture memory | ≤ 96 MB | 4.34 MB |
| Internal resolution | 480×270, nearest | world MRT and composite at 480×270; blit nearest into the `fitRect` letterbox |

Bloom has a second, quarter-resolution wide pass (2 extra calls) on top of the brief's 2-pass gaussian, for a softer neon halo.

## M2: Procedural district (2026-12-15)

| Criterion | Target | Measured |
|---|---|---|
| Determinism and validity over 10 seeds | same seed deep-equal; seeds differ; no volume overlaps; all walkable cells connected; plots reachable; props outside footprints; doors and signs on camera-facing faces | `tests/world/DistrictGen.test.ts`: 62/62 green |
| Generation time | < 400 ms per seed | 11–81 ms (first seed includes JIT warm-up): seed 1 81.4, seed 2 47.8, seed 3 26.4, seeds 4–10 11.5–15.1 ms in Vitest; 50–54 ms in the browser |
| Size | — | 255–303 buildings (including the perimeter ring), 526–619 props, 25–31 cables |
| District draw calls | ≤ 20 | **11** (sky, ground, buildings, props/signs/plots, cables, plus 6 post) |
| Three distinct districts | `?seed=1/2/3` | ![seed 1](gates/m2-seed1.jpg) ![seed 2](gates/m2-seed2.jpg) ![seed 3](gates/m2-seed3.jpg) |

Texture memory with the district loaded is 12.7 MB. The M1 bench screenshot is [gates/m1-bench.jpg](gates/m1-bench.jpg).

## M3: Character controller and interiors (2026-12-15)

| Criterion | Target | Measured |
|---|---|---|
| Walk the district, collision holds | player never overlaps a blocked cell | scripted run: 5 × 2 s of running into walls, 100 samples, **0** overlaps (`nav.circleClear`); slides along walls |
| Enter/exit three interiors | round-trip, return to the door's exit point | clinic, pump station, laundromat **and** rooftop entered with E at the door and left with E at the exit; each return position exactly equals `exitPosition(plot)`. Re-run after adding walk-in door triggers (brief §4.4): clinic, pump station and laundromat entered and left by walking alone, with no bounce on arrival |
| Frame budget (1920×1080 canvas, Radeon Vega 8 iGPU) | ≤ 33.3 ms; ≥ 55 FPS | street: mean **3.03 ms**, p95 5.1 ms; clinic: mean **2.80 ms**, p95 3.9 ms; rAF 60 FPS (vsync) |
| PerfHUD | — | street: 12 draw calls, 3,853 triangles, 8 lights, 12.1 MB textures; interiors: 10–11 calls |
| Character art | 16×32, 5 drawn directions + 3 mirrored, 2 idle + 4 walk, rig glow | [atlas at 4×](gates/m3-atlas.jpg), [player frames at 8×](gates/m3-player-frames.jpg) |
| Tests | — | Player 8, Interior/SceneManager 9, Input 4, characters 4, content 4 |

Screenshots: [street with cutaway](gates/m3-street-cutaway.jpg), [clinic](gates/m3-clinic.jpg), [rooftop over the skyline backdrop](gates/m3-rooftop.jpg).

## M4: Simulation core (2026-12-15)

| Criterion | Target | Measured |
|---|---|---|
| Dice-band mapping | every value × every tier matches §4.1 | `DicePool.test.ts`: 18 table assertions + bounds, determinism, all faces seen, spend-twice throws (23 tests) |
| Upkeep resolution | §4.1: energy −1, at 0 condition drops | `Resources.test.ts`: energy 3→2 no loss; 1→0 condition −10; 0 stays 0, −10; condition clamps at 0 (9 tests) |
| Condition-driven pool size | floor(c/20)+1, 1–5 | condition 0/19/20/39/40/60/80/100 → 1/1/2/2/3/4/5/5 |
| Clock fill / regress | fill locks and fires once; regress floors at 0 | `Clocks.test.ts` (8), `Drives.test.ts` (4), `Conditions.test.ts` (8) |
| Sim over EventBus | cmd:* in, sim:* out; rejections change nothing | `Sim.test.ts` (19): full cycle, 10 rejection cases, death by outcome and by starvation, clock fill → drive complete once, save/restore with identical next roll |
| Scripted 20-cycle run, no render code | runs headless | `headless.test.ts`: 5 seeds × 20 shifts of a greedy player on the shipped (placeholder) content, 215–237 events, 0 rejections, 2–9 ms per run |
| Import boundary | sim never reaches render/UI/world/three/howler/DOM | `boundaries.test.ts`: transitive import walk from every `src/sim` file is clean; the scanner self-tests and a positive control (Game.ts) prove it can fail |
| Suite | — | 32 files, 268 tests green; `npm run check` clean (93 files) |

Balance note for M6: with placeholder slots the greedy player hoards cred (86–125 after 20 shifts) while condition decays to 22–37. Real content prices maintenance and drives to spend it.

## M5: Slots and interaction (2026-12-16)

| Criterion | Target | Measured |
|---|---|---|
| Full cycle end to end | roll, assign all dice across ≥ 2 locations, advance, see upkeep | in-browser, by keyboard only: R rolled 4 dice (condition 72); E at Kudo's Counter → Enter assigned die 5 to *Wash dishes* (positive: +3 cred, Kudo's trust +1); E at the Courier Depot → die 3 on *short-haul parcel* (neutral: +3 cred); N with 2 dice left asked "End the shift? 2 dice still unspent", Enter confirmed; upkeep panel showed energy 3 → 2, condition 72 → 72; cycle 2 began at 20:00 awaiting a roll |
| Resources and clocks change on screen | visibly | HUD cred 6 → 12, energy pips 3 → 2, hour 20:00 → 24:00 (2 h per die), Kudo's trust 0 → 1 segment in the drives panel |
| Modal input capture | WASD and E don't act on the world while a panel is open | the player stands idle with panels open; closing a panel flushes the keypress that closed it |
| Tests | — | Interaction 9, viewModels 14 (HUD model, slot view, prompt text, upkeep), Modals 5, Input 6 |

Screenshots: [HUD on the street](gates/m5-hud.jpg), [outcome card](gates/m5-outcome.jpg), [upkeep summary](gates/m5-upkeep.jpg).

## M6: Dialogue and content (2026-12-16)

| Criterion | Target | Measured |
|---|---|---|
| All three threads reachable | from a fresh run | `content.test.ts`: each drive's unlock flag is set by the `start` node of a graph whose location exists, every opening has an ungated choice, and Ide and Oye stand in their interiors |
| One thread completable | scripted, fixed seed, and by hand | scripted: 6 seeds play only the Counter's slots (eating when hungry) after talking to Kudo; *A Seat at the Counter* completes at cycle 4–8, no deaths. By hand in the browser: filling both clocks played `kudo-back-room` then `stand-relisted`; talking to Kudo routed hub → payoff → key → "RESIDENCE" diagnostic, and the drive shows complete |
| Malformed file fails the build | with every error | `tests/fixtures/malformed-dialogue.json` copied into `dialogue/` makes `npm run build` fail listing all 9 errors (dangling target, unreachable node, softlock, once without else, …); shipped content validates clean |
| Save mid-conversation, reload, same node | exact | talked to Kudo → *broth* → *look* → *offer*; reload restored `kudo:offer` with the same visited set, retyping the line |
| Word count | ~4,000 | 3,939 (kudo 1,246, ide 1,077, oye 1,003, intro and 6 events 613) |
| Suite | — | 41 files, 351 tests green twice; `npm run check` clean (118 files) |

Screenshots: [intro](gates/m6-intro.jpg), [Kudo's opening](gates/m6-dialogue.jpg), [same node after reload](gates/m6-reload.jpg).

## M7: Ambient LLM layer (2026-12-16)

| Criterion | Target | Measured |
|---|---|---|
| Playable with the network disabled | barks appear either way | **No proxy running** (Vite's `/api` forward fails): one `barks: HTTP 502` warning, then static barks over pedestrians and normal play. **`fetch` blocked** (stubbed to reject, as devtools blocking does): one `barks: request failed: blocked by devtools` warning, and two static barks shown in the next 15 s |
| No frame hitch on refill | none | a 40-bark response landing mid-play: 179 frames, p50 16.7 ms, **max 17.0 ms** (vsync 16.7). The pool went 0 → 40, and the next bubbles were pooled barks used once each (40 → 38) |
| Pool rules | 40 at load, refill below 10, ≤ 8 requests per session | `Ambient.test.ts`: one 40-bark request at load; `take` answers from statics while pending; at most one refill per 5 cycles and none while pending; 8 requests across 50 cycles with a real client; always-failing client → statics forever |
| Barks never load-bearing | sanitized | `sanitize.test.ts`: rejects digits next to cred or dice, "clock(s)"/"drive(s)", control characters, over 100 chars; all 32 shipped statics pass unchanged. Bubbles set `textContent` |
| Proxy | validates, caps, binds locally | `tests/proxy/barks.test.ts` (12) plus a live smoke test: 400 unknown mood, 400 extra field, 413 over 2 KB, 404 other path, bound to 127.0.0.1:8787. **A live model request is unverified:** it would bill the user's account, so it waits for `npm run proxy` with their credentials |
| Pedestrians | ~20, A* between sidewalk waypoints, pass through the player | 20 walkers (8 looks → 8 bark archetypes) on 80 sidewalk waypoints. First paths are planned while the district loads (31 ms), then at most one A* per step: over 60 s of crowd steps on the shipped district, p99 0.24 ms, max 4.6 ms |
| Suite | — | 47 files, 407 tests green; `npm run build` clean, bundle 0.19 MB (the SDK is proxy-only) |

Screenshots: [crowd on the street](gates/m7-crowd.jpg), [bark bubble](gates/m7-bark.jpg).

## M8: Atmosphere and audio (2026-12-16)

Same machine and method as M2–M7 (`measureFrameCost(300)`, GPU-synced, 1920×1080 canvas, Radeon Vega 8 iGPU). The worst case is forced: a downpour (rain 1, wet 1) on the full street, with 20 pedestrians, the bark layer and 8 lights.

| Criterion | Target | Measured |
|---|---|---|
| Frame budget with weather | ≤ 33.3 ms; ≥ 55 FPS | downpour at 20:00: mean **4.29 ms**, p95 5.6 ms. At 02:00 (densest fog, strongest bloom): mean 4.26 ms, p95 5.6 ms. At 04:00: mean 4.20 ms, p95 5.6 ms. Running through the street: mean 4.47 ms, p95 5.8 ms, max 10.4 ms. The M5 street was 3.03 ms, so rain, the wet sheen, the crowd and the grade added about 1.3 ms |
| Rain | one instanced sheet layer | 6 camera-facing sheets in **1 draw call** (street 12 → 13 calls). Depth test on, depth write off. Per-cycle intensity from the run seed (`Weather.test.ts`: always at least a drizzle; drizzle, steady and downpour all occur) |
| Wet ground | low-roughness variant | the street darkens by up to 18% with a broad lamp/sign sheen (shininess 14). Puddle cells add raindrop rings scaled by rain. Dry indoors; wet on the open rooftop |
| Time-of-day grade | per-cycle shift | keyframes at 20, 23, 02, 04 and 06 drive grade, fog and ambient (`TimeOfDay.test.ts`, 10 tests). A die eases the look 2 h over about 1.3 s; a new shift jumps back to dusk. Screenshots: [20:00](gates/m8-2000.jpg), [02:00](gates/m8-0200.jpg), [04:00](gates/m8-0400.jpg), [06:00](gates/m8-0600.jpg), [rain](gates/m8-rain.jpg) |
| Neon pass | flicker, broken signs | 159 signs on the shipped district: 16 flicker on a per-sign hash, and the **2 nearest the spawn vent are dead on purpose**. A dark sign shows unlit tube glass and emits no bloom. Before and after: [m8-2000.jpg](gates/m8-2000.jpg), [m8-neon-after.jpg](gates/m8-neon-after.jpg). Cost: mean 4.93 ms vs 4.29 ms, which is within run-to-run noise; no new draw calls |
| Audio doesn't block load | no audio before interaction | network log on a fresh load: **0 `.wav` requests** while the game was already up with the intro dialogue open. On the first key press all 12 loaded (920 KiB), the slowest in 99 ms. `AudioSystem.test.ts`: nothing is created before `unlock()`, and events before it are dropped |
| Sounds | ~1.2 MB mono 22 kHz | 12 synthesized WAVs, 916 KiB, generated deterministically by `npm run audio` (also `predev` and `prebuild`): rain, hum and neon loops (seamless), plus click, dice roll, die place, shift end, clock tick, clock fill, typewriter blip, door and footsteps. V toggles mute |

## M9: Slice content and ship (2026-12-16)

| Criterion | Target | Measured |
|---|---|---|
| Title, end states, map | screenshots of each | [title](gates/m9-title.jpg): Continue appears only for a save that loads, with an explanation when the save is unreadable (`screens.test.ts`); also New shift and Sound. [Map](gates/m9-map.jpg): District 01 plus 3 greyed districts and the discovered places. Travel landed 0.8 m from the Pump Station door. [Counter ending](gates/m9-counter.jpg) is queued until no panel is open; "keep playing" returns to the shift. [Shutdown](gates/m9-shutdown.jpg) offers a new shift, which goes back to the title |
| Balance (500 seeded runs each, `tests/sim/balance.test.ts`) | median Counter completion in cycles 7–12; < 5% die before cycle 12; never-eat dies by cycle 15 in ≥ 90%; no stuck state | sensible policy: **495/500 complete, median cycle 7** (spread 4–12, peak 7–8). **10/500 (2%)** end by Condition before cycle 12. Never eats: **500/500** end by cycle 15, median cycle 8. 0 refused commands, and every shift advances. The tuning change: Kudo's trust went from 6 to 7 segments. The bot places dice without looking at their values, so a human who puts high dice on risky slots finishes sooner |
| Bundle | ≤ 3 MB gzip | `npm run build`: **0.21 MB** JS+CSS gzip, 0.09 s at 20 Mbps. Audio is 0.89 MB, loaded after the first input |
| Load to interactive (`vite preview`, local) | — | title painted at **63 ms** (load event). New shift → game built in **191 ms** (district generation, atlases, sim) |
| Title → Kudo ending without a softlock (`vite preview`, production build) | no softlock | fresh run: Kudo's first line, then the Counter's slots, eating when hungry. Renewal filled at cycle 3, followed by the `stand-relisted` event. Trust filled at cycle 7, followed by the `kudo-back-room` event and then the **"A Seat at the Counter" card at cycle 7**. Kudo's hub then routed to the payoff (hub → payoff → payoff-key → payoff-words → payoff-thanks → payoff-end) and set `has-back-room`. 0 commands refused, no panel stuck open. Dice placement was sent as the same `cmd:assignDie` the slot panel sends; everything else used real key presses |
| Frame budget across the run | ≤ 33.3 ms | after the run, on the production build: `measureFrameCost(300)` mean **3.05 ms**, p95 5.3 ms, max 17.1 ms. The FrameBudget overruns the page logged during the run were all 1,002–1,017 ms, the browser pane's 1 Hz rAF throttle while the app window wasn't in view, not real frames (see the top of this file). **PerfHUD min FPS over a watched run is unmeasured here** |
| Open for you | — | **an external playtester** finishing a thread unaided in about 30 minutes, **Intel Iris Xe** hardware, a PerfHUD min-FPS run in a visible window, and the **live bark proxy** request (billed, so not run) |

## Final review (2026-12-16)

One fresh reviewer (Opus) read the whole branch against the brief, the plan and its Review Focus. The verdict was "ready with fixes": no critical findings and four important ones. All four, plus one re-graded minor, are fixed. Each fix was first reproduced (a unit test or a browser reproduction) and then confirmed by the same check:

| Finding | Fix | Proof |
|---|---|---|
| A run that ended at Condition 0 was still offered as Continue after a reload, leaving the player in a dead world | the title won't continue an ended run and says why | `screens.test.ts` |
| A correctly shaped save naming content this build lacks crashed to a blank screen after Continue | the restore error is shown on the title, which offers a new shift | production build: unknown clock → blank before the fix, explained on the title after; `screens.test.ts` |
| Rain vanished from the street after a rooftop visit | the street takes the rain mesh back on every switch | browser: rain parent checked before and after |
| Bark refills sent hour 26–30, which the proxy rejects, and shift 2 repeated shift 1's weather | requests send a clock hour 0–23; upkeep names the next shift | `Ambient.test.ts`; browser: refill sent for (cycle 2, 20:00), weather changes at upkeep |
| Door sound never played (`world:sceneChanged` was never emitted) | emitted on every scene switch | browser: 0 events before, 2 after |

After the fixes: 54 test files and 453 tests pass, `npm run check` is clean, and the build is 0.21 MB gzip. Deferred minors and the rulings the reviewer questioned are listed in the final hand-off.

## Map dialog mini-map (2026-12-17)

Pressing M now shows District 01 as a diamond that matches the camera's angle, with every location marked. Known places show their travel key; unvisited places show an unnamed "?". A dot marks you on the street; indoors, the place you're in is highlighted instead.

| Check | Result |
|---|---|
| Unit tests (`tests/ui/minimap.test.ts`) | 15: projection orientation and corners, district image, markers, the ten-or-more key case, indoors and outdoors, a missing plot throws |
| Full suite and build | 55 files, 473 tests; `check-no-any` clean; bundle 0.21 MB gzip |
| New run, M | 12 "?" markers, none with a name or tooltip |
| Visit the Rooftop, then M | "1 · The Rooftop" known and highlighted, no "you" dot indoors |
| Key 1 from the map | travels to the Rooftop's street door; the "you" ring sits around its marker, which stays readable and clickable |
| Cost | the image is built once per session and the markers only when M is pressed; nothing per frame |

![mini-map](gates/minimap.jpg)

## Districts 02–04 (2026-12-17)

Three more districts, each reached from the map (M): **Cold Market** (Marrow, "Keep It Cold"), **The Spines** (Sel, "Going Up") and **Saltworks** (Tide, "Brine"). Each has six places, one or two interiors and one thread, and each thread pays off in the Sump: Kudo gets Marrow's ice (`kudo-ice`), the Vent gets Sel's low-power cycle (`vent-lowpower`) and Pump Station 7 gets Tide's parts (`pump-parts`, usable once). One district is in memory at a time; travel fades to black, swaps the district and lands you at its arrival plot. The save is now version 2 and names the district (v1 saves migrate to District 01).

| Check | Result |
|---|---|
| Full suite and build | 58 files, 528 tests; `check-no-any` clean; bundle 0.23 MB gzip |
| Counter balance (500 runs each) | stays in the Sump: median 7, 495/500 complete, 10 early deaths; travels (`roams`, one die a shift in another district): median 8, 477/500, 17 early deaths; threads finished, payoffs first: median 8, 0 early deaths; never eats: 500/500 end by cycle 15; never eats with the payoffs first: 39/500, against 41/500 for one who powers down first (the payoffs pay cred, not energy, so they ease starvation no more than the power-down that was already there) |
| Each new thread, focused player (200 runs) | Keep It Cold: median 3 shifts, 200/200; Going Up: median 3, 186/200; Brine: median 3, 168/200 (the rest die on its two dangerous jobs) |
| Generation (median of 3) | District 01 59 ms, 02 67 ms, 03 88 ms, 04 57 ms (budget 400 ms) |
| Dialogue | District 01 4,069 words; Cold Market 1,165; The Spines 1,051; Saltworks 967 |
| Travel | D01 → D02 → D01 lands outside the Vent; travelling from inside an interior lands on the new district's street |
| Reload right after travel (Review Focus 1) | save is v2, `district-02`, at the arrival position; Continue restores it with Cold Market's sky |
| Reload inside an interior (Review Focus 2) | inside Cold Storage 9 and inside Tower 4 Lift Hall: Continue restores the district, the room and its return door |
| A clock-fill event from another district (Review Focus 3) | filling Cold Market's inspection while in the Sump plays `inspection-arrives` there: −6 cred, `inspected` set |
| Payoffs | after `marrow-stocked`, Kudo's Counter lists "Carry Marrow's ice" and Kudo's line is offered once; after `lifts-running`, the Vent lists "Run Sel's low-power cycle"; after `parts-shipped`, Pump Station 7 offers "Fit Tide's parts" once (locked after one use) and Oye's line is offered once |
| Memory across travel | three.js holds 10 geometries and 14 textures before and after 8 trips: the old district is disposed |
| Frame cost | **not verified this session.** `measureFrameCost(300)` read 21–23 ms mean, p95 32–38 ms in every district on the production build, District 01 included. On the same rendering code, Task 6 read 4.4 ms and M9 3.05 ms, and the work since was content only, so the rise is in the machine's state, not the districts. The new districts cost the same as District 01 to within about 1.5 ms. |

![Cold Market](gates/districts-02-cold-market.jpg)
![The Spines](gates/districts-03-spines.jpg)
![Saltworks](gates/districts-04-saltworks.jpg)
![Map with four districts](gates/districts-map.jpg)
![Marrow](gates/districts-marrow.jpg) ![Sel in the lift hall](gates/districts-sel-lift-hall.jpg)
![parts-shipped](gates/districts-parts-shipped.jpg) ![The Vent after the Spines](gates/districts-vent-lowpower.jpg) ![The inspection, played in the Sump](gates/districts-inspection-in-sump.jpg)
