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
| Portraits | **Glyph busts, overridable by file** — a finished PNG in `content/art/portrait-art/` replaces one speaker or one expression; the procedural bust stays as the fallback. |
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
- **Buildings get no dynamic lights; the insides of rooms do.** Windows glow through the
  emissive pass instead, so the 300-box district costs two draw calls and zero light slots. The
  8 slots stay reserved for sources that must fall on a sprite — and on plain interior volumes,
  which read the same pool through the same attenuation, because a room's walls are the one
  surface the player is standing inside of.
- **Camera basis is computed once and shared with the fog reconstruction.** For an ortho
  camera the view ray is constant, so world position is a linear function of depth and
  screen NDC — no inverse-projection matrix needed in the post shader.
- **The 1 px atlas padding plus a 1 px transparent border is what makes alpha-test cutout
  safe.** Nearest filtering with no mips means no bleed, so sprites can write depth and
  intersect buildings without sorting.
- **`BenchScene` (M1) is throwaway.** It exists to hit the gate numbers and is replaced by
  the procedural generator in M2; only the batch APIs it uses survive.

## M2 — Procedural district generation

- **Layout is a jittered street grid, not organic growth.** Bands of lots 9.5-14 m across,
  separated by 3.2-5 m streets, each lot split into 1-3 buildings with 2.4 m alleys. A grid
  guarantees every lot is bounded by a street on all four sides, which makes three things
  free: connectivity (no search needed), doorway placement (always `-z`), and lamp siting
  (street intersections). Organic growth would have cost a reachability solver for a
  district the player crosses in under a minute.
- **Layout and prop scatter use separate RNG streams.** `mixSeed(seed)` and
  `mixSeed(seed ^ 0x9e3779b9)` are independent mulberry32 generators, so tuning prop density
  can never move a building and invalidate a saved district.
- **Nav blocking is conservative: every cell a footprint touches is blocked.** The wall the
  player sees is exactly the wall they cannot walk through; the cost is that a 2.4 m alley
  loses ~2 cells, leaving ~1.5 m of walkable width. That is still wider than the M3 player.
- **The connectivity repair pass should never fire, and says so.** `NavGrid.carve` can cut a
  corridor between disconnected regions, but the generator reports `repairs` in the audit
  instead of hiding the fix. Measured across seeds 1-10: `repairs` is 0 and reachable
  fraction is 1.0, so the grid invariant holds without patching.
- **Puddles are not scattered.** Every sprite in this renderer is a camera-facing vertical
  billboard, so a puddle sprite would stand up like a blue door. Wet ground is a ground-
  material property and belongs to the M8 atmosphere pass. The art stays in the atlas.
- **Reserved plots are blocks with `kind: 'plot'` plus door metadata.** `District.plots`
  holds `{ id, blockId, door }` where the door is the street-facing wall midpoint and its
  outward normal. M3 attaches interiors to those ids; M2 only has to guarantee the door
  opens onto a walkable street, which the grid makes structural.
- **District is 112 m square on 0.5 m cells** — 224x224 = 50,176 cells. Sized so the camera
  (20 x 11 m of view) can never see an edge through the fog, while a full crossing stays
  under a minute of walking.
- **Lamps take 6 of the 8 dynamic light slots.** The remaining two are reserved for the
  player's rig glow and a M3 doorway light; neon remains emissive-only.
- **`src/world/DistrictView.ts` exists outside the §3 tree.** It is the only module that
  knows both the world model and the render batches; putting it in `render/` would invert
  the dependency and putting it in `main.ts` would hide the world→render seam. It is also
  where the wet-asphalt ground bake lives.
- **`src/debug/DistrictAudit.ts` exists outside the §3 tree.** M2's acceptance is behavioural
  (distinctness, connectivity, overlap, timing), so it is measured by code and exposed as
  `window.nightshift.auditSeeds()`, not asserted by eye.
- **`cable` was added to the sprite atlas.** The brief lists cables under prop scatter, and
  overhead wires are what make an alley read as an alley at this camera angle.
- **File added: none beyond `DistrictView.ts` and `DistrictAudit.ts`.** `Block.ts`,
  `NavGrid.ts`, `DistrictGen.ts` and `Props.ts` are the §3 tree as specified.

## M3 — Character controller

- **Eight directions from five authored views.** `s`, `n`, `e`, `se` and `ne` are drawn;
  the other three are the same sprites with the renderer's per-instance `flip`. That is
  ten sprites instead of sixteen, and the mirroring is exact because the camera never
  rotates.
- **Two-pose walk cycle, not four frames.** Each view has an idle pose and a stride pose;
  the controller alternates them at 7 fps and adds a 4.5 cm bob. At 20 px tall on a
  480x270 target this reads as steps, and it halves the art again. A four-frame cycle is
  the upgrade if the character ever reads as sliding.
- **The nav grid is eroded by the body radius, and collision is one cell lookup.**
  Blocking is conservative, so walkable cells exist whose edge is a wall; a 0.28 m body
  cannot stand in those. Sampling the four body corners instead — the obvious fix —
  double-counts the radius and *wedges* the player on any cell bordering a street, which
  is exactly what the first M3 build did: the player could not move at all from spawn.
  Eroding once at load makes "walkable" mean "the body fits", and then collision is a
  single grid query that can never trap the player. Streets lose 0.5 m of walkable width
  per side and remain 2.2-4.5 m; alleys remain passable; the audit still reports 0
  unreachable cells and 0 repairs across ten seeds.
- **Interiors live in the same scene, 320 m east of the district.** Entering is a camera
  and controller teleport, not a scene rebuild: no visibility toggling, no second set of
  batches, and draw calls are identical indoors. Fog is measured from the focus plane, so
  a room at the focus has no fog and the district behind it is outside the ortho frustum.
- **Interiors have no ceiling.** The camera looks down at 50 degrees into a 2.6 m room; a
  ceiling would only occlude the play space.
- **`interiors.json` is validated strictly at load, with the failing field named.** The
  file carries a `version` and every number, colour, sprite id and plot reference is
  checked. Authored content is where a silent typo becomes an invisible wall three
  milestones later, and M6's dialogue schema will follow the same pattern.
- **Door triggers are automatic on proximity, with a re-arm distance.** Walking within
  1.15 m of a plot doorway enters; the exit pad ends the visit. After any transition the
  trigger stays disarmed until the player is 2 m clear, which is what stops a doorway
  from ping-ponging the player when they land 1.6 m from it.
- **`src/core/Input.ts` and `src/world/Player.ts` are additions outside the §3 tree.**
  The brief names no input module or controller module, but `sim/` may not import DOM and
  `render/` may not own movement. Input stays in `core/` (DOM, no simulation), and the
  controller lives in `world/` next to the nav grid it walks on.
- **`NavGrid` gained a rectangular constructor and `erode`.** Interiors are 12-16 x 8-10 m,
  so a square grid would have wasted cells and misplaced walls; the district still uses
  the square form.
- **`DebugHandles.step` exists for headless verification.** A background tab does not tick
  requestAnimationFrame here, so door transitions and collision are proved by driving N
  fixed steps with a known input rather than by watching. It is dev-only.

## M4 — Simulation core

- **Turn-based, so there is no fixed timestep to decouple.** A cycle is a discrete sequence
  (begin, roll, spend, end). A dropped frame cannot change an outcome by construction, which
  is a stronger guarantee than clamping an accumulator.
- **Tests run through Vite rather than a new dependency.** The stack is limited to three
  (plus optional inkjs/howler), so vitest and tsx are out. `scripts/run-tests.mjs` boots Vite
  in middleware mode and `ssrLoadModule`s each `*.test.ts`, which gives Node the same
  TypeScript, JSON imports and resolution rules the game uses. 21 tests, no new packages.
- **The runner enforces the `sim/` boundary instead of promising it.** It scans every
  `src/sim/*.ts` for imports of `three`, `render/`, `ui/`, `world/` or `narrative/`, and for
  `window`, `document`, `performance`, `requestAnimationFrame` and `Math.random`. A future
  shortcut fails the suite rather than quietly making the simulation untestable.
- **A die has no band until it is spent.** §4.1 says the *slot's* risk tier shifts the bands,
  so the band belongs to the pair (die, slot). The pool stores values only; `spend()` returns
  the band for the tier it was spent on.
- **Band tables must tile 1..sides exactly, and that is validated at load.** A gap, an
  overlap, a short table or an unknown band name is an error naming the range index. Without
  it a typo makes an entire band unreachable, which is invisible in play and poisonous in a
  balance pass.
- **Starvation bites the cycle Energy reaches zero.** "Energy −1. If Energy is 0, Condition
  −1" can also be read as the cycle *after*; this reading is harsher and easier to see in the
  HUD, and it makes Energy 1 a real warning state.
- **Upkeep never fires automatically on the last die.** The slot that spent it still has to
  apply its consequences — Cred, a clock, a line of text — and upkeep must see the state after
  that. Spending the last die emits `cycle:exhausted`; the caller ends the cycle. Auto-upkeep
  would resolve a starvation check before the payout that buys food.
- **`Resources.apply` reports the delta that actually landed.** Clamping happens first, so a
  +50 Condition payout on a full bar reports +10. Overshooting a cap can never bank value.
- **Drives evaluate on `clock:changed`.** One subscription inside `Simulation` keeps progress
  live for the HUD with no polling, and completion is announced once and remembered.
- **`sim/Random.ts`, `sim/Validation.ts` and `sim/Simulation.ts` are additions beyond the §3
  list.** Random: `Math.random` is banned in `sim/`, and a seeded stream is what makes a
  20-cycle run reproducible. Validation: strict JSON narrowing with path-named errors, shared
  by both content parsers (same pattern as the interior loader). Simulation: the composition
  root, which is also the only place that can catch a cross-file error such as a drive naming
  a clock that does not exist.
- **Balance and drives are authored JSON, not constants.** `content/balance.json` holds dice
  sides, the pool formula, the three band tables, resource caps, starting values and upkeep;
  `content/drives.json` holds the four clocks and three drives. Everything a designer would
  tune is data.
- **What the 20-cycle soak actually measured.** Three faux slots (one per tier), a meal of
  3 Cred for +2 Energy whenever Energy is 3 or lower: Condition holds at 100, Energy oscillates
  between 1 and 2, the run ends at 116 Cred with 116 dice spent, and 2 of 3 drives complete
  (`signal` reaches 7/8, `stack-favour` has no slot yet). The meal numbers are load-bearing:
  the first soak used +1 Energy against 1/cycle upkeep and pinned Energy at 0 from cycle 3,
  bleeding Condition to 82 by cycle 20. A meal that does not beat upkeep is a treadmill, and
  the slice's food slot has to respect that.
- **`Simulation` is built in `main.ts` but no cycle is started yet.** M4 is headless by
  definition; M5's CycleView will own begin/roll/spend/end.

## M5 — Slots and interaction

- **Slots pay through `Resources` and `Clocks`, and know nothing else.** A slot hands
  effects to those two objects, so clamping, `clock:filled`, drive completion and the HUD
  all react without the slot runtime having a special case for any of them.
- **The panel is two-stage: slot first, then die.** The die list is rendered *after* the
  slot is chosen, with the band each die would produce on that tier. Which die to risk is
  the only tactical decision the slice has, so the UI must not make it on the player's
  behalf or hide it behind a default.
- **Keyboard only.** `E` opens, `1–9` selects, `Backspace` steps back, `Esc` closes, `R`
  rolls, `Space` ends the cycle. The game renders at 480x270 and upscales with nearest
  filtering, so pointer targets would be approximate at any window size; digits are
  unambiguous and match the terminal fiction. Mouse support is an accessibility task for
  later, not a blocker.
- **Slot reach is 2.6 m, outside the 1.15 m door trigger.** If slots only opened inside
  interiors, nine of the twelve locations would have nowhere to act. The wider radius means
  walking up to a doorway offers its slots *before* it pulls you inside, and inside an
  interior that plot's location is always considered adjacent.
- **The UI blocks movement while open.** The panel swallows keys and the controller is fed
  a zero input, so choosing a die cannot walk the player into a wall or through a door.
- **UI is DOM, not in-world geometry.** It costs no draw calls, stays crisp at any window
  size, and does not touch the render budget. Colours come from the same 16-colour table
  the sprites index.
- **Every mutation still goes through `Simulation`.** The panel receives an `onAssign`
  callback; `main.ts` spends the die and resolves the slot. The UI never calls into
  `Resources` or `Clocks` directly.
- **Twelve locations, twenty-five slots, all authored.** One to three slots each, three
  outcomes per slot, all 75 outcome lines written rather than templated. Two slots ship
  locked (`clinic-scrub` at 6 Cred, `relay-sniff` at 1 signal) so gating is exercised by
  real content, not only by tests; the other twenty-three are open at the start.
- **Balance respects the M4 finding.** A meal is 2 Cred for +2 Energy at both the van and
  the diner, and that is deliberately above the 1 Energy/cycle upkeep. The debt slot trades
  4 Cred for one or two segments of `vent-debt`; the scrub converts 6 Cred into Condition.
- **`src/ui/theme.ts` is an addition beyond the §3 tree.** One injected stylesheet plus a
  `mustElement` helper. A separate CSS file would add an import path and a second place to
  look for the palette for no benefit.
- **Verified by driving real keyboard events in the browser**, not by calling the panel's
  methods: cycle 1 rolled `[2,3,6,6,5]`, the 6 went on a safe slot for a positive result
  (+3 Cred, Kudo's trust 1/6), five dice were spent across three locations, `Space` resolved
  upkeep (Energy 4 to 3, Condition 100) and `R` opened cycle 2 with a fresh pool of five.
  Every step was read back from the DOM and from `sim.snapshot`.
- **The UI has not been visually reviewed.** Behaviour, text and state were checked; no
  screenshot was taken, so layout at the target 480x270 and the panel's legibility on a
  narrow viewport remain unverified.

## M6 — Dialogue and story threads

- **Story is data, discovered at build time.** Every `src/content/district-01/dialogue/*.json`
  file is pulled in with `import.meta.glob(..., { eager: true })`, so adding a thread is adding a
  file. Writing, rewriting or removing dialogue never touches a `.ts` file; only new mechanics do.
- **The schema rejects what a writer can break without noticing.** `parseDialogueFile` fails with a
  path-named error when a `to` names a missing node, a graph id is duplicated, a node has no way
  out, or every exit is conditional (which could strand the player with nothing to pick). Graph
  references that cross files — location, clock and drive ids — are checked by the director when
  it is constructed, because the schema only sees one file.
- **Effects apply on entry, once.** A node's effects run when the session enters it, not when the
  node is rendered, so restoring a save re-enters the node without paying twice. Nodes marked
  `once` are recorded as `graphId/nodeId` in a `seen` set, which is what choices gate on.
- **Save state is plain data.** `DialogueSave` carries the graph, current node, seen set, flags and
  finished threads. Restoring a mid-conversation save resumes on the exact node with the same
  choices and no repeated effects.
- **Portraits are glyph busts until a file replaces them.** `drawPortrait` paints five 24x30
  busts from the sprite palette at 1x; `drawPortraitPlate` prefers a drawing from
  `content/art/portrait-art/` and draws it nearest-neighbour across the 96x120 plate. The folder
  is the manifest — Vite globs it, an unknown file name fails at load with the file named, and a
  file that will not decode leaves the glyph bust in place. `kudo.png` covers every Kudo
  expression and `kudo-hard.png` overrides one, so art can land one drawing at a time.
- **Keyboard only, with a typewriter.** Choices appear only after the line is fully revealed, `1-9`
  picks, any other key skips the reveal, and `Esc` always leaves, even mid-sentence. The closing
  line still gets read: the first `Space` finishes it, the second dismisses the box.
- **A conversation blocks movement** through the same zero-input path as the slot panel, and the
  dialogue key handler runs before the panel handler so keys cannot leak into it.
- **Three threads, all authored in JSON.** Kudo's late shift, the Stack clerk's debt and the Signal
  under the relay: 5,163 words of prose and choice text, all reachable from the twelve locations.
  The Signal's thread stays hidden until the `signal` clock reaches 1, so the gating is exercised
  by real content rather than only by tests.
- **Verified with real key events in the browser:** the hint offered `[T] Talk to Kudo` beside
  `[E]`, `T` opened the thread, a numbered choice moved to the next node, the panel blocked
  movement entirely (0.000 m over 40 steps) until `Esc` closed it, a mid-thread save restored on
  the same node, the  signal thread appeared only after the clock advanced, and the ending line
  remained on screen until the second `Space`. 33 unit tests pass, including the word floor.

## M7 — Ambient barks

- **The LLM layer was cut at the owner's request.** M7 originally carried a batched transport,
  a loopback Anthropic proxy, caps, a cache and an env file. The owner did not want live lines,
  so `LLMClient`, `scripts/bark-proxy.mjs`, `.env.example` and the `bark-proxy` script are gone;
  the picker, the authored table and the corner view remain. Cost: no generated chatter. Gain:
  no key, no second process, no network path, no async test harness and one less module.
- **The table is the whole layer.** `barks.json` carries thirty authored lines and eight
  speakers. The pool is filled from that file before the first frame and reshuffled when it
  empties, so a session repeats nothing until the table has been heard once, and it never goes
  silent.
- **Barks cannot become load-bearing.** The parser rejects a line containing digits or
  mechanical vocabulary (`cred`, `energy`, `condition`, clocks, dice, slots, drives, quests) and
  fails the file with a path-named error when a speaker is unknown, a line repeats, or a length
  falls outside 8-180 characters. The same rule is tested against every shipped line.
- **Barks are overheard, not spoken by an NPC.** The district has no visible pedestrians, so a
  line appears in the lower-left as a fragment with a speaker label, fades after 6.5 seconds, and
  is suppressed indoors, during dialogue and while a slot panel is open. It is one DOM node and
  costs no draw calls; the text only changes when a bark changes.
- **`src/ui/AmbientView.ts` is an addition to the §3 tree.** `Ambient.ts` is the named module;
  the view follows the same DOM rule as the rest of the UI, and no network or persistence code
  sits between them.
- **Verified in the browser with no endpoint at all.** A reload produced a pool of thirty,
  `forceBark` emitted a line from the table, and the corner node showed the speaker and the
  quoted line with the `visible` class; the dev server logs no bark request. 37 unit tests pass;
  typecheck and build are green.

## M8 — Atmosphere and audio

- **Rain is a post-process uniform, not particles.** Three parallax layers of short diagonal
  streaks are shaded into the existing 480x270 composite pass, so weather adds no geometry, no
  draw calls and no texture memory. Measured in the browser: nine draw calls with rain at 0.45
  and nine with the uniform forced to zero, 3,206 triangles either way. The cost is one branch
  per pixel, and the effect can be tuned per phase instead of per emitter.
- **Time of day is four authored phases, eased over half a second.** `atmosphere.json` holds fog
  colour and density, bloom, a grade multiply, a small lift and rain per phase; the cycle index
  chooses one and every channel converges with an exponential ease. The lift is deliberately
  small — this is colour grading, not the brightness fit-and-finish pass, which remains open.
- **Rain stops indoors, the grade does not.** Entering a plot fades the rain uniform to zero and
  the rain bed to a whisper; the night's colour stays outside the window. Exiting restores both,
  so weather never falls through a ceiling that does not exist.
- **All audio is synthesised, so there are no audio assets.** `src/audio/synth.ts` generates a
  2.6 s crossfaded noise loop, a four-second mains hum and three short UI tones as mono 16-bit
  WAV at 22.05 kHz; `AudioDirector` hands the data URIs to Howler. This keeps the repository
  asset-free and the mix deterministic, at the cost of a few milliseconds of generation.
- **Sound cannot block the first frame, and cannot start before a gesture.** WAV generation is
  scheduled 250 ms after load; Howls are constructed on the first key press, which is also when
  the browser permits audio. The verified load path showed `ready: false` immediately after
  reload and `ready: true` once the timer ran, with the frame budget untouched.
- **`howler@2.2.4` is the one new runtime dependency, chosen by the brief.** It replaces hand-
  rolled Web Audio scheduling and brings its own HTML5/Web Audio fallback, at roughly 35 kB
  minified (~9 kB gzipped) in the bundle and no asset cost. `@types/howler` is dev-only.
- **Levels live in `audio.json`, keys make the sounds.** Rain and hum beds fade in after unlock;
  `M` mutes and shows a one-line note. Panel and dialogue keys tick, ending a cycle confirms.
  Every level parses strictly, so a bad mix fails at startup with a path-named error.
- **`src/render/Atmosphere.ts`, `src/audio/*` and the two content files are additions to the §3
  tree.** `PostFX` gained only two uniforms and mutable settings; `Renderer.clearColor` became
  public so the phase can shift it. No new draw calls, no new textures, no weather geometry.
- **Verified in the browser, not by ear.** Reload started in `late-evening` (fog `#0e1b21`, bloom
  0.9, rain 0.45); a cycle opened `deep-night` (fog `#0a1720`, bloom 0.997, rain 0.645); sheltering
  drove rain to 0.003 and restoring brought it back; `M` muted and displayed "Sound off". Draw
  calls and triangles were identical with rain on and off, and the frame budget logged no
  violation. The audio was not listened to (the tab was hidden and the key synthetic), and the
  rain/grade were not visually reviewed; 43 tests pass, typecheck and build are green.

## M9 — Balance, saves and shipping

- **The shift is 24 cycles, and that number is authored in `balance.json`.** `run.maxCycles`
  stops `Cycle.begin` beyond the limit; the UI prints `cycle n/24` and the end card takes over
  when the last cycle closes. A full scripted shift (24 cycles, five dice, a meal whenever
  Energy drops to 3) finishes at 100 Condition, 1 Energy, 122 Cred, with *Clear the vent debt*
  and *Earn Kudo's trust* complete and *Find the signal* one segment short. That is enough
  pressure to make the last cycles a choice, not a formality; the earlier 20-cycle soak
  survives with the same shape.
- **One save slot, versioned, parsed field by field.** `src/core/SaveGame.ts` writes
  `nightshift.save.v1` with seed, resources, every clock, calendar phase, pool size, unspent
  dice, dialogue memory and player position/plot. A bad version, unknown phase, d20 die,
  missing clock or malformed player is rejected by name; `readSave` catches that and returns
  null so a corrupted entry cannot half-load a run. F6 saves, F9 loads, and the title offers
  Continue only when a readable save exists.
- **Restore does not replay the past.** `Resources.restore` reports the change, `Clocks.restore`
  emits `clock:changed` without a second `clock:filled`, `Cycle.restore` only sets the calendar,
  and `DicePool.restore` puts back the exact unspent dice. Drive completion is cleared and
  re-derived from the restored clocks, so a finished thread cannot be silently lost. Dialogue
  uses the existing M6 restore path, which deliberately does not re-pay node entry effects.
- **Saving is blocked while a panel or conversation is open**, because both hold UI state that
  the save does not model; the title/end card is also a wall. Interiors are saved as absolute
  coordinates plus the plot id, and reloaded by entering the plot first and then teleporting,
  so a save made at Kudo's counter returns to Kudo's counter rather than the street spawn.
- **There are three endings.** Condition reaching zero stops play immediately (the run:ended
  event and the resource listener both converge on one guarded card), completing every drive
  closes the shift early, and the 24th upkeep closes it by calendar. All three show cycle,
  Cred and threads closed; Enter reloads the page, which is the only new-run path and keeps
  no simulation state alive.
- **The title is a shell over the live district, not a separate scene.** The first frame behind
  the text is already the rendered game; Enter starts, C restores, and the same overlay becomes
  the ending card. The loop blocks movement, ambient chatter and triggers while it is open, but
  keeps rendering so the backdrop breathes.
- **The static ship is `dist/` from `npm run build`.** It is 672 kB on disk and the single JS
  chunk is 182,643 bytes gzipped, far under the 3 MB budget. Served by `vite preview` on port
  5181, the page reached `loadEventEnd` in 482 ms locally with no debug handle in the bundle;
  the title rendered, Enter started the run and the hint showed cycle 1/24. This is a local
  static-server check, not a 20 Mbps network or a hosting deployment.
- **The frame budget is clean once shaders are warm.** The static build logged four warmup
  frames above 33.3 ms (82.3, 50.0, 83.4 and 33.4 ms) while the first scene compiled. A 160-frame
  sample after 30 discarded frames measured 16.68 ms mean, 16.8 ms p95 and 17.2 ms max, with
  zero frames over budget. The browser was the packaged Chromium on this machine, not an Intel
  Iris Xe, and no external playtesters were available; the 30-minute human session, integrated-
  GPU frame rate remained unverified at that point; the title/end layout was later reviewed in the
  fit-and-finish pass. 47 tests pass (four save/load tests, the scripted run now the full 24
  cycles), typecheck and build are green.

## Fit and finish

- **Occluders are cut away in the building shader, not faded, and the view is higher.** The
  camera moved from 35° to 50° so the isometric frame actually shows the gaps between blocks.
  Buildings discard a screen-space circle around the player's torso: a fully clear core to
  0.29 in half-height NDC, a per-pixel stochastic dissolve to 0.315, and an eligibility guard
  of 0.35 m in front of the player. It remains discard-only, so the district keeps one opaque
  building draw call with normal depth writes and no sprite/fog sorting. The focus follows the
  player every frame and the emissive pass shares the cut. **Sprites run the same cut** from
  `render/Cutaway.ts`: a sign, cable or crate between the lens and the character dissolves like
  a facade, with a tighter guard (0 m, because the player is exempt from its own cutaway via a
  per-instance flag) so even a panel at the character's own depth cannot hide them. Verified
  with a four-render sweep of 737 walkable positions: with every prop hidden, the player was
  the only thing the cut uncovered at all 737 (0 hidden behind geometry); with props restored,
  the player's silhouette survived at every position except four where 5-8 of ~140 pixels
  shifted, and those are a street lamp's bloom washing over the character, not a prop in front.
  Calls are 11 and triangles 4,106.
- **The city was made legible before the palette was judged.** Roofs use solid concrete and
  panel seams rather than the facade window texture, windows are larger and less dense, and
  every footprint has a kerb strip. Merged lane paint (dashed centre lines) and brighter
  asphalt make the cutaway reveal a street rather than a void. Spawn is on the nearest crossing
  instead of an alley. Props are 372, still inside the two sprite calls.
- **The windows are ad-lit per block.** The facade glow color is a stable hash of the block id
  (58% sodium, 16% ad white, 14% magenta, 12% cyan) carried as an extra instance attribute,
  so a block's windows keep their colour across rebuilds at no extra draw cost. Facade signs
  are dense (95% of camera-facing walls, 1-3 panels), with screens on 50% of tall walls and
  holo-ad columns on 26% of tall roofs.
- **Wall dressing is mounted flat on the wall, for one lens, and has to be whole.** A sign is a
  wall-aligned panel, not a camera-facing billboard: it carries its wall's tangent, up and
  normal as per-instance attributes, so it can never lean, float off the facade, or be sliced
  by the roofline behind it. Panels go only on the two walls that face the fixed camera, and
  only where a 3x3 sample grid of sightlines to the lens is completely clear, tested at scatter
  time against the block list (orthographic, so one ray direction is the whole test). A panel
  that fails is not drawn at all: a bright half-sign reads as a bug, an empty wall does not.
  Panels sit 0.34 m off the wall, which is depth resolution rather than z-fighting — at this
  camera distance the depth buffer cannot separate a panel from its own wall at 9 cm and the
  wall wins. Ground clutter and wall units are panels too; aerials, rooftop ads and cables stay
  billboards, where being above the roofline means nothing can slice them.
- **The palette is lifted through existing stages.** Ambient is now `0.62/0.68/0.82`; fog is
  brighter and thinner; bloom runs `0.95-1.25`; a `1.12` saturation step follows the grade;
  the asphalt base, speckles and reflection streaks were raised. The late-evening probe measured
  mean luminance `0.1366 -> 0.1594` (+16.8%) and crushed-black pixels `3.20% -> 1.99%` before
  the street-surface pass, so those are conservative. The final title, crossing, cutaway and
  ending were screenshot-reviewed at 1280x720; the title body no longer strands a word, and the
  HUD is hidden while the bookend cards are open.
- **Build and review limits.** `dist/` is 680 kB and the JS is 185,615 bytes gzipped; typecheck,
  47/47 tests and the production build are green. A warm 60-frame manual render averaged 0.58 ms
  with `gl.finish` at 11 draws / 4,106 triangles. The browser tab was hidden, so this is local
  render cost, not sustained FPS, and the screenshots came from the dev server rather than the
  static preview. The cutaway is still a deliberate circular window, not an omnidirectional
  transparency solution.
- **The loop announces itself.** The mechanics worked, but the district gave no sign of them: the
  nearest job sat 20.7 m from spawn, a door is an unmarked point that needs a 2.6 m approach, and
  every key that could not act returned silently, so wandering was the whole experience. A
  directive bar now rebuilds the next action from state each step — roll, walk to the named door
  with a camera-relative arrow and a metre count, spend a die, end the shift — and prefers the
  nearest open thread over the nearest job so story is never something found by accident. A
  first-shift card ([H] to recall) states the loop once, and a refused key answers with a line
  instead of nothing. Threads that unlock mid-cycle are announced once, 900 ms after the outcome
  line, so the notice cannot overwrite the slot text that earned it.
- **The bar is event-driven, and there is only one of it.** Selecting a destination scanned all
  twelve plots for a nearby job and every dialogue graph for an open thread on every sim step.
  The choice now happens in `refreshGuide()`, which runs only on a state change (cycle begin/end,
  roll, die spent, slot resolved, clock or resource change, dialogue move, run start/load) or when
  a door or thread comes into reach; the per-step path is `renderGuide()`, which re-reads one
  bearing for the already-chosen target and writes only when the arrow or the whole metre changes.
  The old bottom hint was cut rather than maintained: it repeated the roll prompt, the work prompt
  and the dice count that the bar and HUD already carried, so the cycle/status line now exists only
  in the HUD and the message line reports consequences, not instructions. The bar also stopped
  naming the location while the player is standing at it.
- **A shift has to be worked.** Idling used to reach cycle 24 untouched, because nothing charged
  for capacity that went unused. Upkeep now also takes Condition for every die the pool still held
  (`conditionPerIdleDie`, 1) and a flat rate for a cycle in which nothing was worked
  (`conditionIfIdleCycle`, 8); closed before its roll, a cycle owes the whole pool. Both are balance
  JSON, not code. The flat rate is not redundant: the pool shrinks with Condition, so a per-die
  charge alone lets an idle run coast on an ever-smaller bill — with it, a pure roll-and-end run
  dies on cycle 9 of 24 (Condition 0) instead of coasting. Reaching the last cycle is also no
  longer a win: the end card reads SHIFT COMPLETE only if at least one thread closed, otherwise
  SHIFT OVER with every thread still open.
- **A job door is marked above the roofline, not on the wall.** Every plot's doorway is carved into
  its -z face, and the fixed lens looks along (-0.45, -0.45), so all twelve doors face away from the
  camera: a marker at door height would be behind the building that owns it. A `job-marker` rides at
  roof height + 0.35 m over the door's x/z, past the far roof edge, so it clears the silhouette and
  still names the doorway you walk to. It is one more instance in the existing sprite batch, so the
  district stays at 11 draw calls; the twelve quad billboards add 48 triangles across the lit and
  glow passes (4,106 -> 4,154) and 12 of 403 sprite instances. The marker only exists outdoors:
  interiors are built at x = 320, far outside the frustum.
- **The marker was redrawn after looking at it.** The first pin (9x9 cyan neon with a thin stem,
  scale 1.5, emissive 1.2) read as a street lamp in game: cyan is already the colour of people and
  of the big ad panels, and the stem made it street furniture. It is now an 11x11 stemless amber
  wedge at scale 1.9 (1.7 m tall, ~17 of the 270 internal lines) with emissive 0.55, because 1.2
  bloomed out to a white blob and lost the hue. Amber is the colour the HUD already uses for its own
  text, so the beacons group with the interface rather than with the advertising. Checked at 3 m,
  7.5 m and 9 m from three doors: three beacons readable in one view, none mistakable for a sign.
  Because the lens is orthographic the sprite is the same size on screen at every distance, so its
  scale is a screen-size choice and not a distance one.
- **A marker is only lit while its door still has a slot you can take.** Each marker keeps the
  location it advertises, so a state change repaints the twelve of them from `SlotView.unlocked`:
  a door with nothing left drops from amber at emissive 0.55 to a dimmed wedge (tint 0.55/0.5/0.42,
  bloom 0.2), and comes back the moment a slot reopens. The dim value is a screen-size judgement
  from the browser: at tint 0.34 and no bloom the spent marker read as a roof fixture rather than
  the same beacon switched off, so it keeps a little glow and the amber hue. **A worked slot is spent until the next roll** — `Slots` records
  it, so the panel refuses it with "already worked this shift" and a location only goes dry once
  every slot there has been worked. That is what makes the dim reachable: every location ships one
  ungated slot, so gating alone can never empty a door, and without the spent rule the marker state
  was latent. Lock state still feeds the same predicate, so a door whose works are paid for goes
  dark the same way. The predicate is one `listAt` per door, run from `refreshGuide()` because
  Cred, clock and slot changes are already the events that replan the bar, so it costs nothing per
  step and nothing per frame. The worked set is memory, not save data: `restore` clears it, so an
  F6/F9 load mid-cycle reopens every door rather than saving a set the dice do not depend on.
  Bloom became a per-instance update for this; the authored `SpriteDef.emissive` that no code read
  is gone from both art files.

## Interiors

- **A room is authored data, not a rectangle.** `interiors.json` v2 carries `fixtures` (solid
  furniture), `props` (billboards, optionally mounted flat on a wall), `people` (the faces the
  location's work belongs to), a wall colour and a floor colour. The three interiors are a noodle
  stand (counter, four stools, prep bench, stove, chalk menu, noodle sign, bowls, vending machine,
  Kudo behind the counter), a vent clinic (two curtained beds, parts cabinet, work bench, sink,
  waiting bench, trolley, the medic) and the Sleep Stack (booth with a counting screen, lockers,
  six made cots). Interiors cost no extra draw call: the furniture rides the building batch and the
  dressing the sprite batch, so a room is still 10 calls and 5,912 triangles.
- **The building batch gained a plain mode.** `BuildingBox.plain` writes variant style `-1`; the
  albedo shader then draws the tint alone and the glow pass draws nothing. Before this, interior
  walls were built out of the facade texture — a room with windows on the inside, and the sill
  strips lit along every wall. Plain first shaded a top face against its sides with a constant
  0.36-against-0.16 term and a 14% tint damping, because facades took no dynamic lights and a flat
  tint left a counter reading as a rectangle of colour; that constant is now gone, since the
  room's own lamps supply the up-facing bias (next bullet). The four wall slabs come from one
  `interiorWalls()` list that both the geometry and the nav grid consume, so the wall that stops
  the player is the wall they can see; the skirting is derived off that list instead of being
  authored four times.
- **The lamps light the room, not just the people.** Plain volumes used to take a fixed tint with
  no falloff, so a wall, a floor and a counter were one flat colour and the two lamps in
  `interiors.json` only reached sprites. The plain branch now reads the shared 8-slot pool — the
  same uniform objects `Lighting.apply` writes once a frame, not a copy — with the sprite shader's
  own law: a range window, squared, and a wrapped lambert. The tint is the albedo, and a worktop
  is brighter than its own front face because it faces the bulb rather than because a constant
  says tops are brighter. Sharing the law is the point:
  a person standing in a corner now dims with the wall behind them instead
  of floating on a flat backdrop. Measured by projecting a world point through the live camera
  and averaging a 3x3 px patch over nine frames with sprites hidden, so a prop cannot be mistaken
  for a wall: Kudo's counter top under its bulb averages 71.7 luma against 10.3 on the far floor
  corner (7.0x); the Stack counter 29.5 against 9.0 (3.3x); the Clinic bench 24.9 against 15.1
  (1.6x, because its lamp hangs over the room's centre rather than over the bench). The same three
  pairs measured 92/51, 131/88 and 95/42 under the flat shading — 1.8x, 1.5x and 2.3x, and those
  ratios were the paint, not the light, because a bench top and a floor board are different
  browns. Frame mean luminance fell from 34.0, 41.6 and 32.6 to 20.5, 21.7 and 19.5, which is what
  dropping ambient means and is the honest cost of the change. Crushed black stays at 0.00-0.02%,
  and the change costs no draw call, no triangle and no shader warning (10 calls, 5,912
  triangles). Handing the lamps to the rooms and then looking at them changed the answer: with no
  bounce at all the frames were unreadable, and the numbers had not shown it. Kudo read as a warm
  counter floating in brown mud, the Clinic as a grey box with one pale bench, and the Stack — the
  darkest of the three at a 19.5 mean — lost its bunks and its counter into the floor. A 0.2 floor
  albedo times a 0.05 pool is paint, not a floor. So the plain branch now carries
  `INDOOR_BOUNCE = 0.34`, the light a lamp throws back off the room's own surfaces, and the
  authored lamps went up to carry their pools over it: Kudo 1.6 and 0.8, Clinic 2.2 and 0.85, the
  Stack 1.55 twice. It is not the old 0.64 ambient coming back — it sits under the pools instead of
  level with them, and a counter still reads roughly six times its far corner. Two content fixes
  came out of the same look. The Clinic's second lamp moved from `(-3.4, 2, 2)` at 0.5 over 7 m to
  `(3.6, 2.2, -2.6)` at 0.85 over 9.5 m, with a second `lamp-cage` sprite so the pool has a fixture
  above it: the old lamp hung 8.9 m from the bench, outside its own 7 m range, which is why the
  bench only ever had a 1.6x pool. Its floor also darkened from 0.26, 0.31, 0.33 to 0.20, 0.24,
  0.26, because pale grey walls over a pale grey floor was the muddiest of the three rooms. Frame
  means after the pass: 28.5 Kudo, 35.9 Clinic, 29.2 Stack; crushed black 0.00%; 10 calls and
  5,916 triangles, one more box for the cage and no extra draw call.
- **A counter is 0.86 m tall because of the camera.** At 50 degrees of pitch, anything standing
  `d` metres behind a box of height `h` is hidden below `h + 1.19 d`. A 1 m counter therefore hid
  Kudo completely at 0.6 m behind it, which is exactly the complaint that the people were not
  there. Both counters came down to 0.86 m with the body 0.16-0.22 m behind its back edge; the
  keeper's head and shoulders now clear the worktop, and the shoulders are cut by real depth
  rather than by a sprite offset.
- **Fixtures block the nav grid, and the loader refuses a room it has made unwalkable.** Furniture
  is solid, so a counter is walked around instead of through. Because the blocking happens before
  the body-radius erosion, both entry and exit are re-checked afterwards and the exit must be
  reachable from the entry by flood fill; the first pass failed on all three rooms, because the old
  exit pads sat in the erosion ring one cell inside the wall and had never been stood on by
  anything but a teleport. Fixture boxes are also rejected if they poke through a wall or above the
  ceiling, with the index named.
- **The way out is painted on the floor.** A 1.5 x 0.9 m amber pad is built at each interior's
  exit, so `[L]`'s radius is a thing on the floor instead of an invisible trigger. It is a plain box
  3 cm tall, not a texture: one more instance in a batch that already exists.
- **People are lit harder indoors.** The district's pedestrians rely on a dark street to read
  against; a room's walls are two to three times lighter, so the interior cast carries emissive
  0.8 instead of 0.45. Their sprites are the authored `npc-stocky` and `npc-tall`, which is what a
  street crowd and a keeper can honestly share at this scale.
- **New sprites: `menu-board`, `lamp-cage`, `bowls`, `counter-screen`.** A room is read at 8 m
  rather than 90, so its dressing is small and specific; the hanging bulb carries its own cord out
  of frame because interiors have no ceiling to hang it from.
- **A room is not cut away.** The disc is sized for facades — 0.29 NDC of a 22.5 m-tall view is
  roughly a 6.5 m hole — so indoors it ate the floor the player was standing on and the near
  wall, showing the void the room is built in. Interior geometry is the only thing built in plain
  style, so that style index doubles as the flag: a plain box never calls `cutOccluder()`, in
  either the albedo or the glow pass. The trade-off is that standing within about half a metre of
  a camera-facing wall can put the character behind it; the answer to that is a shorter near wall
  or a per-scene cut radius, not reinstating a disc that eats the floor. Sprites still cut
  indoors, so a sign in front of the player dissolves the way street furniture does.
- **Each room gets the zoom that frames it, not one zoom for all three.** The fixed lens frames
  40 x 22.5 m because that is what a row of facades needs; a 12-16 m room inside it left most of
  the frame showing the void the room is built in. One flat magnification does not fix that for
  three differently shaped rooms. Measured as the room box's share of the frame, the street lens
  gave the Kudo stand 15.1%, the Clinic 11.9% and the Stack 14.0%, and a flat 1.4x gave 29.5%,
  23.4% and 27.5% — the clinic still read as a smaller room on a larger table. Entering now sets
  the zoom that puts that share at 28% for every room: 1.363x for the 14 x 10 stand, 1.531x for
  the 12 x 9 clinic and 1.412x for the 16 x 8 stack, all three measuring 28.0%. The area is a
  closed form under the fixed lens — |face normal . view| * face area summed over the room box's
  six faces, halved, because a closed box projects to exactly its silhouette — so a room is
  framed from its authored width, depth and the 2.6 m wall height with no per-room table and no
  render to measure. A guard pulls the frame back to keep the whole room in shot if a future long,
  narrow room would be cropped at 28%; it does not fire for these three (x fill 57-60%, y fill
  90-93%). Zoom is projection only: camera distance, fog and the cutaway's screen-space disc are
  untouched, so neither batch, the light pool nor the pixel scale needs re-tuning — only how much
  world fits in the frame changes. Kudo's room probes 29.02 mean luminance at 1x, 34.50 at the
  1.4x flat lens and 33.98 at its own 1.363x, every reading 0% crushed black, 10 draw calls and
  5,912 triangles.

## The street's population

- **A city of closed doors needs people in it.** The district was fifty-three blocks and three
  hundred and eighty-one props with nobody on the pavement, so the street read as a dressed set.
  `world/Crowd.ts` walks twenty-six pedestrians along the pavement strips and drives nine cars
  down the roads, all of it derived from the `Street` records the generator already emits: no
  path search, no collision query, no extra draw call. Every agent is one more instance in the
  batch the props and the player already share, so a populated district probes at 11 draw calls
  — one more than before, the glow pass now finding lit instances — and 6,058 triangles, or 142
  over the previous 5,916 for thirty-five billboards. The crowd's state is a pure function of
  seed, street and time, so seed 7 always populates the same city; `tests/crowd.test.ts` checks
  the lanes and the street bounds with a recording sink, which is possible because the render
  write goes through a four-method interface rather than through `SpriteBatch` itself.
- **A street offers two directions, so the crowd costs four sprites.** The lens never turns and
  the streets are axis-aligned, so under 45 degrees of yaw a walker on any street faces `se` or
  `ne`, each mirrored for the opposite lane. That is the whole sprite budget: a long coat and a
  scarf in `content/art/pedestrians.ts`, idle and stride, 14 x 22 px. It is deliberately not the
  player's silhouette — at 12 px/m the visor and jacket read as "the protagonist" — and the coat
  is authored in the concrete ramp, so a tint recolours the whole person without turning their
  hands neon. Seven tints and a 0.9-1.08 scale spread the crowd; one in five stands still.
- **A person is anatomy, not a silhouette.** The first crowd and the old player were readable
  blocks; the current sprites spend the same 14 x 22 px on a head with a fringe, two eyes and a
  chin, a neck between jaw and collar, a shoulder line two pixels wider than the hips, arms
  seamed off the torso with the hands showing at the cuff, and legs split down to boots over a
  contact sole. Both legs are filled in every frame: an incomplete leg is a floating outline,
  which the eye reads as a broken limb before it reads as motion, so the stride frame moves a
  leg and lifts a boot instead of dropping pixels. The head is also placed on the figure rather
  than beside it — the skull, chin and neck share the shoulders' centre line, and the diagonal
  views lead that line by one pixel to turn the head towards travel. The player's eyes are the
  two lit neon pixels; the crowd's are dark, so the one
  figure that is the player still reads as such at a glance. Trousers and coats sit in the
  light concrete ramp rather than in navy, because a figure that vanishes between two lamp
  pools is not a crowd, it is a rumour.
- **Traffic is three-quarter from above, not a side view.** The batch already had a `span`
  option for cables (width along a world direction, still camera-facing), and it is what a car
  needs: one view serves both directions and `flip` points the nose down its own lane. But a
  side view laid on that span read as a decal pinned to the road, because the lens looks down at
  50 degrees and a flat car shows none of its roof. The sprite now carries the top surface —
  boot, rear glass, roof, windscreen, bonnet — above the near flank, and that surface tapers as
  it rises, narrow at the far rim and widest at the beltline, which is the cue that the eye is
  looking down on a car. The beltline gets the lit shoulder, the wheels are octagons cut into
  arches under the doors, and the flank is a shade below the roof, so the two planes separate
  without a second sprite. Cars keep to a quarter of the street either side of the centre line,
  pedestrians to the middle
  of the 0.78 m pavement, so the kerb is the division and a wider street widens both by itself.
  A walker turns at the end rather than teleporting, because a static camera catches that; a car
  wraps at the district edge, fifty metres out, where it cannot be seen. A car within 6.5 m of
  another in the same lane matches its speed instead of passing through it. Bodies are drawn in
  the bone end of the ramp so the six paint tints read as colour rather than as shade, and the
  glass and lamps use neon indices, so headlights bloom without spending one of the eight light
  slots the street lamps own.

## Verification

- **The frame has a probe, because the numbers so far could not see.** Draw calls and instance
  attributes cannot tell a furnished room from a black screen. `window.nightshift.probe()`
  renders one frame at a fixed 1/60 s step, reads the finished 480x270 composite back through
  `PostFX.readComposite()`, and reports mean luminance, crushed-black share, the names of any
  non-finite camera value or composite uniform, draw calls and triangles. The measurements are
  the ones the palette pass already used: Rec.709 luma, and pixels below 2/255 as crushed. The
  step is fixed so two probes of one scene are comparable — rain and grain move with time.
- **The NaN check is not hypothetical.** Calling `renderer.render()` with no `dt` — which is what
  a stray console probe does — turns `elapsed` into NaN, which turns the camera's Y into NaN,
  which turns `uCamPos` into NaN; from then on the frame is black, with no exception thrown and
  no change in draw calls. The probe names the fields rather than leaving a black rectangle to
  interpret.
- **`summariseFrame` and `nonFiniteNames` are pure and tested** in `tests/probe.test.ts`,
  because the readback needs a GPU but the arithmetic does not.
- **The near wall was measured, not assumed.** The check renders the frame twice — once with the
  player's sprite at the body, once with it moved under the floor — and counts the pixels that
  change, so a fully hidden character reads 0. At the 1.4x flat lens the silhouette measured
  610-615 px at the room's centre and 432-449 px (70-74%) at the worst walkable corner, where the
  nav grid's one-cell erosion leaves the body 0.75 m off both near walls: the wall takes the feet
  and lower legs, not the character. Per-room fit framing scales that room by 3% (1.363x), so the
  percentage is the number that carries over, not the pixel count — zoom is projection only and
  cannot change what occludes what. That is why the near walls stay 2.6 m rather than being
  shortened, and why no cut disc comes back indoors.
