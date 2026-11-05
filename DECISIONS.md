# DECISIONS

Every unspecified design detail resolves toward fewer draw calls and less authored
content, then gets recorded here. Every dependency records what it replaced.

## Art direction (interviewed with the owner before M1)

| Question | Decision |
|---|---|
| Sprite source | **Code-authored pixel sprites** — pixel maps as data strings, baked to an atlas at load. No external art assets, editable by a designer, and batchable into one draw call. |
| Colour grade | **Sodium amber + wet cyan** — amber light pools against cyan/violet signage on wet asphalt. The warm/cool split is what makes an orthographic scene read as deep at 480x270. |
| UI register | **Diegetic terminal** — 5x7 bitmap font, thin rules, flat dark panels, faint scanline grain. HUD reads as a rig display the character owns. |
| Dice | **Tactile pip dice in sockets** — physical-looking d6 tiles dropped into slot sockets, tinted green/amber/red by outcome band so risk is legible before committing. |
| Portraits | **Procedural pixel portraits** — per-speaker recipes (silhouette, visor glow, palette, cyberware flags) baked into the atlas. |
| District framing | **Alley-tight, fog-capped** — narrow streets, ~25 m sightlines, signs stacked vertically past frame top. Fewest objects on screen and the fog hides the district edge. |

## M0 — Scaffold and performance harness

- **`src/render/TextureRegistry.ts` exists outside the §3 tree.** `WebGLRenderer.info.memory`
  reports texture *count*, not bytes, so the §2 96 MB texture budget is unmeasurable
  without its own ledger. The atlas baker and facade bakes are its writers. Cost: ~30
  lines, no dependency.
- **`src/debug/DebugHandle.ts` exists outside the §3 tree.** A typed, `DEV`-only handle
  (`window.nightshift`) for inspecting live state from automation. Compiled out of
  production builds, so it cannot become load-bearing.
- **`core/Clock.ts` is deferred to M4.** A clock with no simulation to drive is dead code;
  `sim/Cycle.ts` and the in-game clock arrive together with the cycle model and its tests.
- **Bundle size (≤3 MB gz) and TTI (≤5 s) are build-time budgets, not runtime.** They are
  checked on `dist`; FrameBudget covers only the per-frame §2 ceilings.
- **Dependency: `three` only** (+ `@types/three`, `vite`, `typescript` dev-only). No engine,
  no React, per §2. `howler` is deferred to M8 (nothing to play yet) and `inkjs` is not
  taken — §6 says write the dialogue runtime, so the schema decides that at M6.
- **Vite dev server pinned to `127.0.0.1:5180`, `strictPort`.** Deterministic preview
  registration, no clash with another project on 5173.
- **Frame ceiling enforced at 33.3 ms** (the 30 FPS floor) rather than 16 ms, so the budget
  fires on genuine violations instead of every 60 Hz hiccup. The 16 ms typical target is a
  quality goal tracked by the HUD.

## M1 — HD-2D render pipeline

- **`src/render/Screen.ts` exists outside the §3 tree.** Render resolution, the pixels-per-
  metre scale and the layer IDs are needed by the camera, both batches and the post chain;
  a single module avoids an import cycle between Renderer and Camera. Cost: ~15 lines.
- **`InstancedBufferGeometry`, not `InstancedMesh`, for sprites.** §5 asks for InstancedMesh
  with per-instance UV offsets. `InstancedMesh` carries a 16-float matrix per instance and
  has no per-instance UV, and the lit and emissive passes must *share* one instance buffer.
  Going one level lower costs ~220 bytes/instance instead of ~600 and makes the two-pass
  bloom free. Deviation is deliberate; draw calls are unaffected (2 for the whole cast).
- **Selective bloom is derived, not authored.** The atlas baker writes a second "glow mask"
  texture from the neon palette indices (7-c) only, so a character's visor and a takeaway
  sign bloom while their jacket does not — per-pixel selectivity with zero extra art.
  Emissive-only geometry lives on `LAYER_EMISSIVE` and is rendered into a half-res target.
- **Colour management is disabled** (`ColorManagement.enabled = false`, linear output).
  Authoring exact pixel-art hex values matters more than physically correct light transport
  here; this keeps authored colours identical on every machine and keeps the bloom maths
  predictable. Revisit only if a real tone-mapped look is wanted in M8.
- **Fog depth is measured from the focus plane, not the camera.** The orthographic camera
  sits 90 m back, so camera distance is meaningless as fog input; `PostFX` subtracts
  `CameraRig.cameraDistance` before applying density. Without this the district renders at
  ~92% fog.
- **Lighting is a hand-written 8-slot shader loop, not three's light system.** It keeps the
  ≤8 dynamic light budget structural (adding a ninth evicts the oldest), keeps the sprite
  shader to one pass, and avoids three recompiling every material when a light is added.
- **Buildings get no dynamic lights.** Windows glow through the emissive pass instead, so
  the 300-box district costs two draw calls and zero light slots. The 8 slots stay reserved
  for sources that must fall on a sprite.
- **Camera basis is computed once and shared with the fog reconstruction.** For an ortho
  camera the view ray is constant, so world position is a linear function of depth and
  screen NDC — no inverse-projection matrix needed in the post shader.
- **The 1 px atlas padding plus a 1 px transparent border is what makes alpha-test cutout
  safe.** Nearest filtering with no mips means no bleed, so sprites can write depth and
  intersect buildings without sorting.
- **`BenchScene` (M1) is throwaway.** It exists to hit the gate numbers and is replaced by
  the procedural generator in M2; only the batch APIs it uses survive.
