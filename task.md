# NIGHTSHIFT (Claude entry): task checklist

Tracks `implementation_plan.md`. A gate is checked only when its criteria are measured and logged in `docs/GATES.md`.

## Planning
- [x] Set up `D:\source\nightshiftclaude` on orphan branch `claude`
- [x] Design doc (`docs/superpowers/specs/2026-12-15-nightshift-claude-design.md`)
- [x] Implementation plan
- [x] Plan approved by Scott

## M0: Scaffold and performance harness
- [x] 0.1 Scaffold (Vite, TS strict, three, howler, vitest, no-`any` check, DECISIONS.md)
- [x] 0.2 FrameBudget and budget.json
- [x] 0.3 TextureRegistry and PerfHUD
- [x] 0.4 Loop, EventBus, GameClock
- [x] 0.5 **Gate M0:** 200 unbatched cubes trip the budget check

## M1: HD-2D render pipeline
- [x] 1.1 Renderer (480×270 world target, MRT, fitRect blit)
- [x] 1.2 IsoCamera (35°/45°, PPM 16, snapping, follow)
- [x] 1.3 Atlas, pixel helpers, bitmap font
- [x] 1.4 SpriteBatch (instanced Y-billboards)
- [x] 1.5 BuildingBatch (instanced facades, cutaway)
- [x] 1.6 LightPool (≤8, LRU)
- [x] 1.7 PostFX (bloom, height fog, vignette/CA, grain, blit)
- [x] 1.8 **Gate M1:** 2,000 sprites + 300 boxes + post at ≥55 FPS, ≤40 draw calls

## M2: Procedural district
- [x] 2.1 Rng (sfc32)
- [x] 2.2 NavGrid (A*, sliding)
- [x] 2.3 DistrictGen (streets, lots, plots, props, cables, connectivity)
- [x] 2.4 District rendering (ground, cables, signs, props)
- [x] 2.5 **Gate M2:** 10 seeds distinct, walkable, no overlaps, <400 ms

## M3: Character controller
- [x] 3.1 PlayerController
- [x] 3.2 Character art (8-dir idle/walk)
- [x] 3.3 Interiors and SceneManager
- [x] 3.4 **Gate M3:** traverse, no clipping, three interiors, budget met

## M4: Simulation core
- [x] 4.1 Conditions and balance.json
- [x] 4.2 Resources and upkeep
- [x] 4.3 DicePool and bands
- [x] 4.4 Clocks and Drives
- [x] 4.5 Slots, Cycle, Sim over EventBus
- [x] 4.6 **Gate M4:** headless 20-cycle run and import boundary test

## M5: Slots and interaction
- [x] 5.1 Locations and interaction prompts
- [x] 5.2 HUD
- [x] 5.3 SlotView
- [x] 5.4 CycleView and **Gate M5:** full cycle played end to end

## M6: Dialogue and content
- [x] 6.1 Dialogue schema and build-time validation
- [x] 6.2 Dialogue runtime
- [x] 6.3 DialogueView and portraits
- [x] 6.4 SaveGame
- [x] 6.5 Write the district (~4,000 words)
- [x] 6.6 **Gate M6:** threads reachable, one completable, bad file rejected, mid-conversation save/load

## M7: Ambient LLM layer
- [x] 7.1 Static barks and sanitizer
- [x] 7.2 LLMClient
- [x] 7.3 AmbientPool
- [x] 7.4 Bark proxy
- [x] 7.5 Pedestrians, bark display, and **Gate M7:** playable offline, no refill hitch

## M8: Atmosphere and audio
- [x] 8.1 Rain and wet ground
- [x] 8.2 Time-of-day grade
- [x] 8.3 Neon pass
- [x] 8.4 Audio (generated WAVs, Howler)
- [x] 8.5 **Gate M8:** budget met with weather, audio doesn't block load

## M9: Ship
- [x] 9.1 Title, end states, map/fast travel
- [x] 9.2 Balance pass
- [x] 9.3 Production build and ship checks
- [x] 9.4 Final review
