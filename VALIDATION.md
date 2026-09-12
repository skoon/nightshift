# Validation

The user authorized advancing on local checks while hardware and external playtests remain unverified.

## M0
- Production build passed.
- FrameBudget rejects 200 calls (console error observed).
- Browser verification pending: the in-app browser tool failed to initialize.
- Dependencies installed successfully; no audit findings.

## M1
- Build passed. Headless Chromium rendered 2,000 sprites + 300 buildings with the complete post chain: 8 draw calls, 11.6k triangles, no JavaScript/shader errors.
- Headless frame times were 100–133 ms; the frame-time alarm correctly fired. This environment does NOT validate the 55 FPS hardware gate. Hardware performance remains a release blocker, per the user-authorized local-check substitution.
- Captured local evidence in work/m1.png and work/m1-results.json (not committed).

## M2
- Ten seeds pass determinism, uniqueness, footprint separation, door accessibility, and flood-fill connectivity tests.
- Combined generation/navigation checks for all ten seeds took 77 ms, below 400 ms per seed.
- Default preview now displays the generated district. Stress mode retained.

## M3
- Collision and entry/exit tests pass for all three interiors, preserving doorway return position.
- Fixed a travel cooldown that initially prevented entry; regression covered.
- Production build passes. Eight-direction idle/walk atlas driven by fixed simulation steps.

## M4
- Six tests pass: all 18 dice bands, pool boundaries, upkeep ordering, death, clock fill/regress, snapshot isolation, and deterministic twenty-cycle play.
- Simulation imports no renderer or UI modules. All mutations use typed event buses.
- Balance parameters reside in JSON; production build passes.

## M5
- Browser completed four actions across Kudo and Night Freight, then advanced to cycle 2; energy changed to 3, cred to 19, clocks visibly advanced, and a fresh dice pool appeared.
- No browser JavaScript or shader errors. Gameplay measured 12 draws / 0.6k triangles.
- GPU identification confirms headless Chromium uses SwiftShader software rendering. Its 20 FPS result is not a hardware performance measurement.
- Visual inspection caught an atlas shader replacement targeting an unexpanded include and missing output gamma correction. Both fixed before proceeding.

## M6
- Authored 4,409 words, 10 dialogue graphs, three reachable threads, one complete housing ending.
- Validator rejects deliberately malformed graph edges; verifies references, reachable nodes, termination, effects, and content volume.
- Ten tests pass, including complete housing playthroughs using real slots across ten starting seeds.
- Browser conversation save/reload restored the exact node without repeating a one-shot resource charge. No page errors.
- Build passes at 148.43 KB gzipped JavaScript.

## M7
- Twelve tests pass; fallback availability, malformed response handling, caching, refill cadence, and the eight-request ceiling are covered.
- Chromium with networking disabled completed actions and upkeep with static barks present and no page errors. The API is optional and disabled by default.
- Build passes. Live Anthropic enrichment is not exercised without credentials/model configuration.

## M8
- Browser cycle test passes with rain, lit sprites, depth-occluded bloom, color grading, and audio initialization; no JavaScript/shader errors.
- Atmosphere scene: 21 draw calls, 1.3k triangles, 2 dynamic lights. SwiftShader measured 20 FPS; hardware target remains unverified.
- Generated original WAV ambience and UI tick locally; Howler loads them only after interaction.
- Production build and all twelve tests pass.
