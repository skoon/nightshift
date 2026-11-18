# Fit and finish

Deferred polish. These are known problems with the current build that are **not** part of
the milestone gates. They get worked after the simulation, narrative and atmosphere
milestones land, because both of them change the look of the district and would have to be
redone if the content underneath moved.

Status values: `open`, `in progress`, `done`.

---

## 1. Buildings that block the player

**Status:** done

**Problem.** The camera was fixed at a 35° pitch. A building between the camera and the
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

**What shipped.** The camera now uses a 50° pitch (was 35°), so the isometric view opens the
street between blocks instead of filling the frame with facades. Buildings cut a screen-space
circle around the player's torso: a clear core out to 0.29 in half-height NDC and a per-pixel
stochastic dissolve to 0.315. Only fragments at least 0.35 m closer to the camera than the
player are eligible. The cut is still discard-only, not a transparent material: one opaque
building draw call, normal depth writes, and nothing sorted against sprites or fog. The focus
is refreshed every frame and the same test runs in the emissive pass so window glow cannot sit
over the character.

The visual review also gave roofs solid concrete panel treatment instead of the facade window
texture, enlarged and thinned the facade windows, added kerbs around every footprint, dashed
road centre lines and brighter asphalt, and moved spawn to the nearest crossing.

Sprites take part in the same cut, from one shared shader snippet, so a sign or a cable in
front of the character dissolves like a facade instead of covering them. Wall signage became
wall-aligned panels rather than camera-facing billboards: each panel carries its wall's basis
and sits 0.34 m proud of the facade, and it is only placed where a 3x3 grid of sightlines to
the lens is clear. A panel that would be sliced is not drawn at all, so the triangular
slivers are gone rather than hidden.

**Verified.** A four-render sweep of 737 walkable positions checks the player's own pixels
against a props-hidden reference and a player-hidden reference. With every prop and sign
hidden, the player was visible at all 737 positions (0 cases where a building still covered
them); with props restored, the player's silhouette survived everywhere except four positions
where 5-8 of ~140 pixels shifted, traced to a street lamp's bloom over the character. The
final scene costs 11 draw calls and 4,106 triangles. Screenshot review covered the crossing and
the cutaway at 2x; the close-up confirms the player inside the cleared disc and whole sign
panels on the facades around it.

**Acceptance.** The player is visible at every walkable point in the district; draw calls
stay within budget; no transparency sorting artefacts against sprites or fog.

---

## 2. The palette reads dismal

**Status:** done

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

**What shipped.** Ambient rose from `0.52/0.57/0.68` to `0.62/0.68/0.82`; fog colours were
lifted roughly 20-35% with lower density, bloom rose to `0.95-1.25`, and the grade gained a
`1.12` saturation stage. Building windows now choose one of four stable per-block colours
(sodium, ad white, magenta, cyan) instead of all-amber glass. Facade signs are denser, larger,
and joined by big screens on tall walls and rooftop holo-ad columns. The wet asphalt base and
speckles were lifted, with a few magenta reflection streaks.

**Verified.** The late-evening lighting probe measured mean luminance `0.1366 -> 0.1594`
(+16.8%) and crushed-black pixels `3.20% -> 1.99%`; that probe predates the street-surface
pass, so it is a floor rather than a final maximum. The finished frame costs 11 draw calls and
4,106 triangles, with 391 sprites / 372 props and four window colours. The title, crossing,
cutaway and ending were screenshot-reviewed at 1280x720; the text and whole sign panels are
readable, and kerbs plus lane paint carry the street through the cutaway. A
warm 60-frame manual render averaged 0.58 ms with `gl.finish`; this is local render cost, not a
sustained-FPS or integrated-GPU certification.

**Acceptance.** Street reads clearly at a glance while still being night; the neon is doing
the work, not the ambient; bloom and draw-call budgets intact; the 16-colour sprite palette
still describes every sprite.
