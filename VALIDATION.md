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
