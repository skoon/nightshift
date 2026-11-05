# Fit and finish

Deferred polish. These are known problems with the current build that are **not** part of
the milestone gates. They get worked after the simulation, narrative and atmosphere
milestones land, because both of them change the look of the district and would have to be
redone if the content underneath moved.

Status values: `open`, `in progress`, `done`.

---

## 1. Buildings that block the player

**Status:** open

**Problem.** The camera is fixed at a 35° pitch. A building between the camera and the
player hides them completely, so walking behind a block makes the character vanish. In a
game whose whole loop is walking between locations, losing sight of the player for a second
is the difference between "atmospheric" and "did I glitch through the floor".

**Options, to be decided when this is worked:**

- **Fade the occluder.** Per-instance opacity on the building batch for any block whose
  screen footprint covers the player. Costs a transparent pass or a dithered cutout, and
  the current batch is deliberately opaque with one draw call.
- **Cutaway.** Lower the roofline near the player's screen column, or clip the top few
  metres of the block in front of them. Keeps everything opaque.
- **Smaller buildings.** Reduce heights and footprints so fewer blocks can occlude at all.
  Cheapest to implement and cheapest at runtime, but it flattens the alley-tight district
  that the level generator is built around.

**Acceptance.** The player is visible at every walkable point in the district; draw calls
stay within budget; no transparency sorting artefacts against sprites or fog.

---

## 2. The palette reads dismal

**Status:** open

**Problem.** Sodium amber over wet cyan at low ambient is muddy rather than moody. The
target is a **corporate ad-driven dystopia**: bright, saturated, sale-of-the-century
signage bolted onto a decaying street. Right now the decay reads and the advertising does
not.

**Options, to be decided when this is worked:**

- Raise ambient and fill light, and lift the fog floor so distances stop going to black.
- Add a second accent colour for advertising (magenta / advertising white) next to the
  existing amber, and use it for emissive panels rather than for lighting.
- More signage as geometry: vertical sign columns, stacked banners on facades, screens
  that read as animated even at this resolution. This is the part that makes the district
  feel *ad-driven* rather than merely lit.
- Time-of-day grade per cycle (already planned for M8) can carry the brightness shift
  instead of a global palette change.

**Acceptance.** Street reads clearly at a glance while still being night; the neon is doing
the work, not the ambient; bloom and draw-call budgets intact; the 16-colour sprite palette
still describes every sprite.
