# Build Prompt: **NIGHTSHIFT** — HD-2D Cyberpunk Survival Slice

> Hand this document to a coding agent as its complete brief. It is written to be executed top-to-bottom. Milestones are gated: **do not begin milestone N+1 until every acceptance criterion in milestone N passes.**

---

## 1. What you are building

A browser game: a cyberpunk **cycle-based survival RPG** rendered in HD-2D. The player is a broke synthetic contractor working jobs in one dense city district, managing a decaying body and a dice pool, pursuing a handful of authored story threads.

**Reference points, in priority order:**
1. **Citizen Sleeper** — the core loop. Cycles, dice allocation, resource decay, progress clocks, drives.
2. **Octopath Traveler / HD-2D** — the render style. Pixel sprites inside a real 3D scene, orthographic camera, dynamic light, heavy depth-of-field and bloom.
3. **Disco Elysium** — the writing register. Dense, wry, second-person-adjacent prose.

**This is not a Cyberpunk 2077 clone.** If you find yourself building gunplay, vehicles, a skill tree with damage numbers, or a 50km² map, you have gone wrong. The cyberpunk here is economic, not ballistic.

### Non-goals (explicitly out of scope)
- Combat of any kind. No weapons, no health-as-damage, no enemies.
- Vehicles or driving.
- Multiplayer or any backend beyond a single LLM proxy endpoint.
- More than **one district**.
- Character creation, inventory grids, crafting trees, romance systems.
- Mobile touch controls (desktop keyboard/mouse only for this slice).

### Definition of done
One district. ~30 minutes of first playthrough. Three authored story threads, one of which can be completed. **Sustained 30 FPS minimum on integrated graphics** (target: Intel Iris Xe, 1080p browser window). Playable start to finish without a crash or softlock.

---

## 2. Hard technical constraints

| Constraint | Value |
|---|---|
| Language | TypeScript, `strict: true`, no `any` in committed code |
| Renderer | Three.js (r160+), WebGL2. Hand-rolled — **no game engine, no React** |
| Build | Vite |
| Frame budget | **33.3ms hard ceiling**; target 16ms typical |
| Draw calls | ≤ 150 per frame |
| Triangles | ≤ 120k per frame |
| Active dynamic lights | ≤ 8 |
| Texture memory | ≤ 96 MB |
| Initial bundle | ≤ 3 MB gzipped excluding textures |
| Time to interactive | ≤ 5s on a 20 Mbps connection |
| Dependencies | three, inkjs (optional), howler. Justify anything else in writing before adding it. |

### The single most important performance decision

**Render the entire game to a low-resolution render target and upscale it.**

Internal resolution is **480×270**, `NearestFilter`, no mipmaps, upscaled to the canvas as a fullscreen quad. This is not a compromise — it is simultaneously the art style *and* the reason the game hits frame rate. You are pushing ~130k pixels per frame instead of ~2M. Post-processing at this resolution is nearly free.

Everything downstream depends on this. Establish it in Milestone 1 and never render the world at native resolution.

### The second most important decision

**Neon is emissive texture + bloom, not lights.** A district has hundreds of glowing signs. Almost none of them are real lights. Author them as emissive material channels that feed a selective bloom pass. Reserve the ≤8 real dynamic lights for things that must cast onto the player sprite: a flickering doorway, a passing drone, the player's own rig glow.

---

## 3. Architecture

```
src/
  core/
    Loop.ts            # fixed-timestep sim (60Hz) decoupled from render
    Clock.ts
    EventBus.ts
    SaveGame.ts        # localStorage, versioned schema
  render/
    Renderer.ts        # low-res RT + upscale blit
    Camera.ts          # orthographic, fixed pitch/yaw, smoothed follow
    SpriteBatch.ts     # InstancedMesh + per-instance UV offsets
    Atlas.ts
    PostFX.ts          # selective bloom, fog, vignette, grain
    Lighting.ts        # dynamic light pool with LRU eviction
  world/
    DistrictGen.ts     # seeded procedural block layout
    Block.ts
    Interior.ts        # authored, loaded from JSON
    NavGrid.ts         # coarse 2D collision + pathing
    Props.ts
  sim/
    Cycle.ts           # cycle advance, upkeep resolution
    DicePool.ts
    Resources.ts       # Condition, Energy, Cred
    Clocks.ts          # progress tracks
    Drives.ts
    Slots.ts           # location action slots + risk tiers
  narrative/
    DialogueGraph.ts   # authored spine runtime
    DialogueSchema.ts
    Ambient.ts         # LLM bark layer
    LLMClient.ts       # with cache, budget, and fallback
  ui/
    HUD.ts
    DialogueView.ts
    CycleView.ts
    MapView.ts         # fast-travel between districts (stubbed to one)
  content/
    district-01/       # authored JSON: interiors, dialogue, slots
  debug/
    PerfHUD.ts
    FrameBudget.ts
```

**Rules:**
- `sim/` must not import from `render/` or `ui/`. Simulation is headless and unit-testable.
- All state mutation flows through `EventBus`. UI subscribes; it never reaches into sim objects.
- The fixed-timestep loop runs sim at 60Hz. Rendering interpolates. A dropped frame must never change simulation outcomes.

---

## 4. Core systems specification

### 4.1 Cycles and dice

Each **cycle** (one in-game day):
1. Player rolls a dice pool. Pool size = `floor(Condition / 20) + 1`, clamped to 1–5.
2. Dice are d6. Each die is spent on one **slot** at a location.
3. Die value maps to an outcome band: **1–2 negative, 3–4 neutral, 5–6 positive.** A slot's *risk tier* shifts these bands:
   - `Safe`: 1 negative, 2–4 neutral, 5–6 positive
   - `Standard`: as above
   - `Dangerous`: 1–3 negative, 4–5 neutral, 6 positive
4. When the player ends the cycle (or spends all dice), **upkeep resolves**: Energy −1. If Energy is 0, Condition −1. Condition at 0 is a run-ending state.
5. Energy is restored by food (costs Cred). Condition is restored by rare, expensive maintenance.

Advancing a cycle is a **deliberate player action**, not a timer. Walking around the district costs nothing. This is how free movement and cycle management coexist: *movement is free, action is scarce.*

### 4.2 Clocks and drives

- A **clock** is a progress track (e.g. 6 segments). Slots advance or regress clocks. Filling a clock fires a narrative event.
- A **drive** is a player goal that groups clocks and gates story content. Ship **three drives** in the slice; one must be completable in ~30 minutes.
- Clocks must be visible and legible in the HUD. The player should always be able to answer "what am I working toward and how close am I?"

### 4.3 Locations and slots

The district contains ~12 **locations**. Each exposes 1–3 slots. A slot has: a label, a risk tier, an outcome table per band, an optional clock reference, and optional unlock conditions.

Slots are data, not code. Schema:

```json
{
  "id": "noodle-stand-dishwash",
  "location": "kudo-noodle",
  "label": "Wash dishes for Kudo",
  "risk": "safe",
  "unlockIf": null,
  "outcomes": {
    "positive": { "cred": 3, "clock": "kudo-trust:+1", "text": "..." },
    "neutral":  { "cred": 1, "text": "..." },
    "negative": { "energy": -1, "text": "..." }
  }
}
```

### 4.4 Movement and navigation

Free walk within the district on a coarse nav grid (1 cell ≈ 0.5m). WASD, screen-relative to the fixed camera. Collision against block footprints only — do not build per-prop collision. Interiors are separate scenes entered by walking into a door trigger.

Fast-travel UI must exist and be functional even though the slice ships one district. Build the seam now.

---

## 5. Rendering specification

### Camera
Orthographic. Fixed 35° pitch, 45° yaw. No player-controlled rotation — this lets you author sprites for exactly one viewing angle, which cuts art requirements by ~4×. Smoothed follow with a small dead zone.

### Sprites
Every character, prop, and sign is a **billboard quad** in an `InstancedMesh`, one instance per sprite, with per-instance UV offset and scale attributes read from a single atlas. Do **not** use `THREE.Sprite` — it does not batch and will blow the draw-call budget by Milestone 3.

Billboards rotate on Y only (to face camera yaw), never on X. They write to the depth buffer with alpha-test cutout, not alpha blending, so they intersect building geometry correctly and sort for free.

### Buildings
Low-poly extruded boxes with pixel-art textures. No smooth shading — flat normals, `NearestFilter`, snapped UVs. Buildings are the 3D that makes the 2D read as HD-2D.

### Post-processing chain
In order, all at 480×270:
1. Emissive-only render target → 2-pass gaussian → additive selective bloom
2. Exponential height fog (this sells the depth more than anything else)
3. Vignette + subtle chromatic aberration at edges
4. Film grain, animated
5. Upscale blit to canvas, `NearestFilter`

### Weather / atmosphere
Rain as an instanced particle sheet with a scrolling texture, plus a wet-ground roughness variant on the ground material. Do not simulate individual raindrops.

---

## 6. Narrative specification

### Authored spine
Story content is a **directed dialogue graph** stored as JSON, validated against a schema at build time. Write your own runtime — do not take an Ink dependency unless you can justify it after building the schema.

```json
{
  "id": "kudo-first-meeting",
  "nodes": {
    "start": {
      "speaker": "Kudo",
      "text": "You're the one been sleeping behind the vents.",
      "choices": [
        { "text": "I'll be gone by morning.", "to": "deflect" },
        { "text": "I need work.", "to": "work", "requires": { "clock": "desperation", "min": 2 } }
      ]
    }
  }
}
```

Requirements: conditional choices gated on clocks/resources/drives, one-shot nodes, node entry effects (mutate clocks/resources), and speaker portraits. Save/restore must preserve graph position exactly.

**Content volume for the slice:** ~4,000 words of authored dialogue across three threads. Write it. Do not stub it with placeholder text and call the milestone done — the writing *is* the game.

### LLM ambient layer

Ambient NPC barks and flavor text come from the Anthropic API. **Strict rules:**

- **Never block gameplay on a network call.** Pre-generate a pool of ~40 barks at district load, in one batched request. Consume from the pool. Refill in the background when it drops below 10.
- **Always ship a static fallback table.** If the API is unavailable, slow, or errors, the game plays identically using ~30 hand-written barks. The LLM layer is enrichment, never a dependency.
- Barks are flavor only. They must never convey mechanical information, quest state, or anything the player needs. A bark cannot be load-bearing.
- Cap: one batched request per district load, one refill per 5 cycles. Hard ceiling of 8 requests per session.
- Prompt includes district mood, time-of-day, and NPC archetype; requests JSON array output; response is parsed defensively with a try/catch that falls back to the static table on any parse failure.

---

## 7. Milestones

Each milestone ends with a working, runnable build. Commit at each gate.

### M0 — Scaffold and performance harness
Vite + TS + Three. **Build `PerfHUD` and `FrameBudget` first, before any game code.** PerfHUD displays frame time, draw calls, triangles, texture memory, active lights. `FrameBudget` logs a console error the moment any budget in §2 is exceeded.

**Acceptance:** Empty scene runs. PerfHUD visible. Deliberately spawn 200 unbatched cubes and confirm the budget check fires.

### M1 — HD-2D render pipeline
Low-res render target + upscale. Orthographic camera. `SpriteBatch` with instanced billboards from an atlas. Flat-shaded building material. Full post-FX chain.

**Acceptance:** 2,000 instanced sprites + 300 building boxes + full post chain sustains **≥ 55 FPS** on the target machine. You need this headroom — gameplay will eat it. Verify draw calls ≤ 40 at this stage.

### M2 — Procedural district generation
Seeded generator producing a walkable district: street grid, block footprints, building extrusion with varied heights, prop scatter (signs, vents, crates, cables), and reserved plots where authored interiors attach. Same seed must produce an identical district.

**Acceptance:** Ten seeds produce ten distinct, fully walkable districts with no unreachable regions and no overlapping geometry. Generation completes in < 400ms.

### M3 — Character controller
Player sprite with 8-direction idle/walk animation. Nav grid collision. Camera follow. Door triggers that transition to interior scenes and back, preserving position.

**Acceptance:** Player traverses the district, cannot clip buildings, enters and exits three interiors. Frame budget still met.

### M4 — Simulation core
`Cycle`, `DicePool`, `Resources`, `Clocks`, `Drives`. Fully headless. **Unit tests required** — this is the one area where tests are non-negotiable, because balance bugs here are invisible until they ruin a playthrough.

**Acceptance:** Test suite covers dice-band mapping, upkeep resolution, condition-driven pool sizing, and clock fill/regress. A scripted 20-cycle simulation runs without the runtime touching any render code.

### M5 — Slots and interaction
Locations expose slots loaded from JSON. Player walks to a location, opens the slot UI, assigns a die, sees the outcome. Cycle advance UI.

**Acceptance:** A full cycle can be played end to end: roll, assign all dice across multiple locations, advance, see upkeep resolve. Resources and clocks visibly change.

### M6 — Dialogue engine and authored content
Graph runtime, schema validation, conditional choices, portraits, typewriter reveal with skip. Then **write the three story threads.**

**Acceptance:** All three threads reachable. One completable. Schema validator rejects a deliberately malformed content file. Save/load restores mid-conversation state.

### M7 — Ambient LLM layer
`LLMClient` with batching, pooling, background refill, budget ceiling, and the static fallback table.

**Acceptance:** Game is fully playable with the network disabled — verify by blocking the endpoint in devtools. Barks appear either way. No frame hitch on refill.

### M8 — Atmosphere and audio
Rain, emissive neon pass tuning, time-of-day color grade shifting per cycle, ambient audio bed, UI sounds. Howler for audio.

**Acceptance:** Frame budget still met with weather active. Audio does not block load.

### M9 — Slice content and ship
Balance pass on the 30-minute arc. Save/load. Title screen. Death/end states. Build and deploy as static files.

**Acceptance:** Three external playtesters complete a session without softlock. Sustained ≥30 FPS on integrated graphics throughout. Total load under 5s.

---

## 8. Standing instructions

- **Check the frame budget at every milestone gate, not at the end.** A game that hits 30 FPS at M9 was never in danger; a game that discovers its budget problem at M9 requires a rewrite.
- When a design detail is unspecified, choose the option that costs fewer draw calls and less authored content, then note the decision in `DECISIONS.md`.
- Do not add a dependency without writing down what it replaced and what it cost in bundle size.
- Prefer data-driven content over code. Anything a designer might tune — slot outcomes, clock sizes, dice bands, prop density — lives in JSON, not in a `.ts` file.
- Write the prose in the authored spine as if it matters, because it is the only thing here that a procedural system cannot replace.
