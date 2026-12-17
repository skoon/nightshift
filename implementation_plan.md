# NIGHTSHIFT (Claude entry) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Progress is tracked in `task.md`.

**Goal:** Build the NIGHTSHIFT slice in `docs/nightshift-build-prompt.md`: one HD-2D cyberpunk district, the cycle/dice survival sim, three written story threads, and at least 30 FPS on integrated graphics.

**Architecture:** A headless simulation (`sim/`, plus the dialogue runtime) talks to everything else only through a typed `EventBus`. A 60 Hz fixed-step loop runs the sim and movement, and rendering interpolates between steps. Every world pixel is drawn in one 480×270 pass into a multi-render target (color, emissive, depth) using a handful of instanced draw calls. Post-processing runs at that resolution and the result is blitted to the canvas with nearest filtering. All art is drawn by code into atlases at load. All content is JSON, validated at build time.

**Tech Stack:** TypeScript (strict), Three.js (latest, WebGL2), Howler, Vite, and Vitest (dev only). The bark proxy and audio generator use Node built-ins only.

**Spec:** `docs/nightshift-build-prompt.md` (the brief, cited as §n) and `docs/superpowers/specs/2026-12-15-nightshift-claude-design.md`.

**Commits:** left to you (your CLAUDE.md), so no task has a commit step. Each milestone gate is recorded in `docs/GATES.md` with measured numbers and a screenshot. I run straight through the milestones and stop only at a gate I can't pass within the brief.

---

## Open questions (my default stands unless you say otherwise)

1. **How hard hunger hits.** The brief says Condition drops by 1 when Energy hits 0, and the dice pool is `floor(Condition/20)+1`. On a 0–100 Condition scale, losing 1 per hungry night almost never costs a die, so the body never really decays. **Default:** Condition runs 0–100 and the loss is a tunable `starvingConditionLoss` in `balance.json`, set to 10, so two hungry nights cost one die.
2. **Spending the last die.** The brief says upkeep resolves "when the player ends the cycle (or spends all dice)", but also that advancing is "a deliberate player action". **Default:** spending the last die doesn't end the cycle. The HUD then highlights "End shift", and walking and talking stay free until you press it.
3. **Time of day.** **Default:** each cycle is one night shift. It starts at 20:00, each die spent moves the clock forward 2 hours, and ending the shift skips to the next evening. The color grade follows the hour (dusk magenta, then midnight blue, then pre-dawn grey). This is my reading of "time-of-day color grade shifting per cycle" as change within a cycle.
4. **Story direction.** The sketch under M6 is cheap to change until M6 starts. Steer it now if you want something different.

## Global Constraints

- TypeScript, `strict: true`, no `any` in committed code (§2).
- Three.js r160+ on WebGL2, hand-rolled: no game engine, no React (§2). The brief overrides the React default in your CLAUDE.md for this project.
- Build tool: Vite (§2).
- Frame budget: 33.3 ms hard ceiling, 16 ms typical. Draw calls ≤ 150, triangles ≤ 120k, active dynamic lights ≤ 8, texture memory ≤ 96 MB (§2).
- Initial bundle ≤ 3 MB gzipped excluding textures; time to interactive ≤ 5 s on 20 Mbps (§2).
- Runtime dependencies: `three` and `howler` only. Anything else needs a written justification in `DECISIONS.md` (§2, §8).
- Internal resolution 480×270, `NearestFilter`, no mipmaps, upscaled by a fullscreen blit. The world is never rendered at native resolution (§2).
- Neon is emissive texture plus selective bloom, not lights (§2).
- `sim/` never imports from `render/` or `ui/`. All state changes flow through `EventBus`. The sim runs at a fixed 60 Hz, and a dropped frame never changes sim outcomes (§3).
- Anything a designer might tune lives in JSON (§8).
- Every call the brief leaves open goes into `DECISIONS.md` (§8).
- Nothing rendered into the multi-render-target pass uses a built-in Three material. Built-ins only write color output 0.

## Review Focus

1. **Corrupt or outdated save.** Truncated JSON, an unknown version, or a wrong shape in localStorage should make the title screen say the save can't be read and offer a new shift, without crashing. Pinned in Task 6.4.
2. **A backgrounded tab returning with a 5-second frame.** There should be no burst of catch-up steps and no player teleport: the accumulator is clamped. Pinned in Task 0.4.
3. **Softlocks.** No dialogue node should leave every choice locked, and no game state should be reachable that isn't ended yet has nothing left to do. Pinned in Tasks 6.1 and 9.2.
4. **LLM text going into the DOM.** Barks are untrusted text, so they render as `textContent` only, are capped at 100 characters on a single line, and lose control characters. Pinned in Task 7.1.
5. **Windows that aren't 16:9, and high-DPI screens.** The image is letterboxed with square pixels and nearest scaling, with no blur or stretch. Pinned in Task 1.1.

## Decisions taken up front (copied into `DECISIONS.md` in Task 0.1)

- **Scale:** 16 screen pixels per world meter (PPM), and sprites are drawn at 16 texels per meter, so one texel is one low-res pixel. The view is 30 m × 16.9 m. Characters are 16×32 texel frames, about 26 px tall on screen.
- **Camera:** looks from +X+Z toward −X−Z, so the +X and +Z building faces are the ones visible. Doors and signs go only on those faces.
- **One world pass:** color, emissive and depth render together into one 480×270 target. Emissive uses half-float storage when `EXT_color_buffer_float` is present and 8-bit otherwise.
- **Draw-call plan:** buildings take 1 instanced draw call; sprites take 2 (static and dynamic); ground, cables and rain take 1 each; post-processing takes 4. That's about 10 calls against a budget of 150.
- **Buildings:** instanced unit boxes whose facade shader draws windows from the facade atlas. Lit windows come from a per-instance hash into the emissive output.
- **Occlusion:** geometry between the camera and the player is cut away in a dithered circle around the player.
- **Upscale:** aspect-preserving letterbox with fractional nearest scaling. It is exactly 4× at 1080p.
- **UI:** a DOM overlay in plain CSS with custom properties, not drawn in-canvas. Text needs to be readable, so no fonts are downloaded. Prose uses a system serif stack, labels use a system monospace, and in-world sign text uses a bitmap font drawn in code.
- **Audio:** synthesized by `tools/gen-audio.ts` into `public/audio/*.wav` at build time, and loaded lazily after the first user gesture so it never blocks load.
- **Bark proxy:** builds the whole prompt server-side from whitelisted fields, so the browser can't send arbitrary prompts. It binds to 127.0.0.1 and allows at most 8 calls per process.
- **Dev tooling:** Vitest is a dev-only dependency with zero shipped bytes. No ESLint; `tools/check-no-any.ts` enforces the no-`any` rule.

## File map

```
index.html
package.json  tsconfig.json  vite.config.ts  .gitignore
DECISIONS.md  README.md  docs/GATES.md
src/
  main.ts                      # boot: title → Game
  config/budget.json           # §2 budgets
  core/  Loop.ts  Clock.ts  EventBus.ts  events.ts  Rng.ts  SaveGame.ts
  render/ Renderer.ts  Camera.ts  SpriteBatch.ts  Atlas.ts  BuildingBatch.ts
          Ground.ts  Cables.ts  Rain.ts  PostFX.ts  Lighting.ts  TextureRegistry.ts
          shaders/ common.ts  building.ts  sprite.ts  ground.ts  post.ts  rain.ts
  art/    palette.ts  pixel.ts  font.ts  characters.ts  portraits.ts  facades.ts
          ground.ts  props.ts  signs.ts  buildAtlases.ts
  world/  DistrictGen.ts  Block.ts  Interior.ts  NavGrid.ts  Props.ts  Player.ts  DistrictView.ts
  sim/    types.ts  Conditions.ts  Resources.ts  DicePool.ts  Clocks.ts  Drives.ts  Slots.ts  Cycle.ts  Sim.ts
  narrative/ DialogueSchema.ts  DialogueGraph.ts  Ambient.ts  LLMClient.ts  sanitize.ts
  game/   Game.ts  SceneManager.ts  Interaction.ts  Npcs.ts  TimeOfDay.ts
  audio/  AudioSystem.ts
  ui/     theme.css  HUD.ts  SlotView.ts  CycleView.ts  DialogueView.ts  MapView.ts
          TitleView.ts  EndView.ts  Barks.ts  viewModels.ts
  debug/  PerfHUD.ts  FrameBudget.ts  bench.ts
  content/
    load.ts  validate.ts
    district-01/ district.json  balance.json  locations.json  slots.json  clocks.json
                 drives.json  flags.json  speakers.json  barks.json
                 dialogue/*.json  interiors/*.json  CONTENT.md
proxy/  bark-proxy.mjs  barks.mjs
tools/  gen-audio.ts  wav.ts  check-no-any.ts  check-bundle.ts  wordcount.ts  vite-plugin-content.ts
tests/  (mirrors src/)  fixtures/malformed-dialogue.json
```

## Shared types (defined once and used by every task)

`src/sim/types.ts`:

```ts
export type Risk = 'safe' | 'standard' | 'dangerous';
export type Band = 'negative' | 'neutral' | 'positive';
export type ResourceKey = 'condition' | 'energy' | 'cred';
export interface Resources { condition: number; energy: number; cred: number }

export type Condition =
  | { clock: string; min?: number; max?: number }
  | { resource: ResourceKey; min?: number; max?: number }
  | { flag: string; set?: boolean }                 // set defaults to true
  | { drive: string; status: 'active' | 'complete' }
  | { all: Condition[] } | { any: Condition[] } | { not: Condition };

export interface Effects {                           // slot outcomes, dialogue onEnter, shop items
  cred?: number; energy?: number; condition?: number;
  clock?: string;                                    // "kudo-trust:+1" | "heat:-2" (brief §4.3 format)
  flags?: string[]; clearFlags?: string[];
}
export interface Outcome extends Effects { text: string }
export interface SlotDef {
  id: string; location: string; label: string; risk: Risk;
  unlockIf: Condition | null; usesPerCycle?: number;  // default 1
  outcomes: Record<Band, Outcome>;
}
export interface ClockDef { id: string; label: string; segments: number; hidden?: boolean; onFill?: string }
export interface DriveDef { id: string; label: string; summary: string; clocks: string[];
  unlockIf: Condition | null; completeWhen: Condition }
export interface ShopItem { id: string; label: string; cost: number; effects: Effects }
export interface Balance {
  start: Resources; limits: { conditionMax: number; energyMax: number };
  pool: { conditionPerDie: number; min: number; max: number };          // 20, 1, 5
  bands: Record<Risk, Record<Band, [number, number]>>;                    // brief §4.1 values
  upkeep: { energyPerCycle: number; starvingConditionLoss: number };     // 1, 10
  clock: { shiftStartHour: number; hoursPerDie: number };                // 20, 2
}
export interface LocationDef { id: string; name: string; plot: 'door' | 'stall' | 'kiosk';
  interior: string | null; speaker: string | null; dialogue: string | null;
  slots: string[]; shop: ShopItem[] }
export interface SimContent { slots: SlotDef[]; clocks: ClockDef[]; drives: DriveDef[]; locations: LocationDef[] }
export interface Labels { clock(id: string): string; drive(id: string): string; flag(id: string): string }
export interface Vec2 { x: number; z: number }            // ground plane, meters
export interface DieState { value: number; spent: boolean }
export interface SimSnapshot {
  cycle: number; hour: number; phase: 'awaitingRoll' | 'shift' | 'ended';
  resources: Resources; dice: DieState[];
  clocks: Record<string, { value: number; segments: number; filled: boolean; hidden: boolean }>;
  drives: Record<string, 'locked' | 'active' | 'complete'>;
  flags: string[]; slotUses: Record<string, number>;
  runEnded: null | { reason: 'condition' };
}
export interface SimSave { cycle: number; phase: SimSnapshot['phase']; resources: Resources;
  dice: DieState[]; clocks: Record<string, number>; flags: string[];
  slotUses: Record<string, number>; runEnded: SimSnapshot['runEnded'];
  rng: [number, number, number, number] }
```

`src/core/events.ts` is the single typed event map. Commands are `cmd:*` and come from the UI, the dialogue runtime or the game layer. Notifications are `sim:*`, `world:*` and `ui:*`.

```ts
export interface GameEvents {
  'cmd:rollDice': {}; 'cmd:assignDie': { die: number; slot: string };
  'cmd:buy': { location: string; item: string }; 'cmd:endCycle': {};
  'cmd:applyEffects': { effects: Effects; source: string };
  'sim:state': SimSnapshot;
  'sim:slotResolved': { slot: string; die: number; value: number; band: Band; outcome: Outcome };
  'sim:upkeep': { energyLost: number; conditionLost: number; before: Resources; after: Resources };
  'sim:clockFilled': { clock: string; event: string | null };
  'sim:driveCompleted': { drive: string };
  'sim:rejected': { command: string; reason: string };
  'sim:runEnded': { reason: 'condition' };
  'world:sceneChanged': { scene: 'exterior' | string };
  'world:enteredLocation': { location: string };
  'ui:dialogueNode': { graph: string; node: string };
}
```

---

## M0: Scaffold and performance harness

### Task 0.1: Scaffold

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/main.ts`, `DECISIONS.md`, `docs/GATES.md`, `tools/check-no-any.ts`.

- [ ] Install `three` and `howler`, plus the dev dependencies `typescript`, `vite`, `vitest`, `@types/three` and `@types/howler`, all at their latest versions. Record the versions in `DECISIONS.md`.
- [ ] Set up `tsconfig`: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes: false`, `moduleResolution: bundler`, `resolveJsonModule`.
- [ ] Add npm scripts. `dev`, `build` (`npm run check && vite build && node tools/check-bundle.ts`), `preview`, `test` (`vitest run`), and `check` (`tsc --noEmit && node tools/check-no-any.ts`). `audio` and `wordcount` are added in later tasks.
- [ ] Write `tools/check-no-any.ts`. It fails on any of `: any`, `as any`, `<any>` or `any[]` in `src/`, `tools/` or `proxy/`.
- [ ] Verify: `npm run check` passes, and `npm run dev` serves a page with an empty full-window canvas.

### Task 0.2: FrameBudget

**Files:** Create `src/config/budget.json`, `src/debug/FrameBudget.ts`, `tests/debug/FrameBudget.test.ts`.

**Interfaces:** Produces `FrameMetrics { frameMs; drawCalls; triangles; textureBytes; activeLights }`, `checkBudget(m: FrameMetrics, b: Budget): Violation[]` and `class FrameBudget { constructor(b: Budget, report?: (msg: string) => void); observe(m: FrameMetrics, nowMs: number): Violation[]; resetWarmup(nowMs: number): void }`.

- [ ] Write tests in `tests/debug/FrameBudget.test.ts`:
  - `budget.json` holds exactly 33.3 / 150 / 120000 / 8 / 96 MiB.
  - `drawCalls: 151` gives one `drawCalls` violation, and `150` gives none.
  - `frameMs: 33.4` gives a violation.
  - `textureBytes: 96*1024*1024 + 1` gives a violation.
  - A metric that stays over budget is reported once, then at most once per 5 s.
  - `frameMs` is ignored for 1 s after `resetWarmup` (shader compiles on scene change), but the other metrics are not.
- [ ] Implement it. `report` defaults to `console.error`, and the message names the metric, its value and its limit.
- [ ] Verify: `npx vitest run tests/debug` passes.

### Task 0.3: Texture accounting and PerfHUD

**Files:** Create `src/render/TextureRegistry.ts`, `src/debug/PerfHUD.ts`, `tests/render/TextureRegistry.test.ts`.

**Interfaces:** Produces `registerTexture(name: string, w: number, h: number, bytesPerPixel: number, mips: boolean): void`, `unregisterTexture(name)`, `totalTextureBytes(): number` and `class PerfHUD { constructor(parent: HTMLElement); update(m: FrameMetrics, gpuMs: number | null): void; toggle(): void }` (F3).

- [ ] Write tests: a 1024² RGBA8 texture is 4,194,304 bytes; with mips it is ×4/3, rounded up; registering the same name twice throws; unregistering returns the total to its previous value.
- [ ] Implement it. PerfHUD shows FPS, frame ms (average and max over 1 s), GPU ms (when `EXT_disjoint_timer_query_webgl2` exists, otherwise "n/a"), draw calls, triangles, texture MB and active lights. Set `renderer.info.autoReset = false` and reset it once per frame, because post passes call `render` several times.
- [ ] Verify: the tests pass.

### Task 0.4: Fixed-step loop and game clock

**Files:** Create `src/core/Loop.ts`, `src/core/Clock.ts`, `src/core/EventBus.ts`, `src/core/events.ts`, plus tests for each.

**Interfaces:** Produces `class Loop { constructor(o: { hz: 60; maxFrameMs: 250; step(dtS: number): void; render(alpha: number): void }); tick(nowMs: number): void; start(): void; stop(): void }`, `class EventBus<M> { on<K>(k, fn): () => void; emit<K>(k, p): void }` and `class GameClock { constructor(b: Balance['clock']); hourAt(diceSpent: number): number }`.

- [ ] Write the Loop tests:
  - Six ticks of 16.67 ms give exactly 6 steps.
  - A single 100 ms tick gives the same number of steps as ten 10 ms ticks: 6 either way.
  - After a 5000 ms gap, the next tick runs at most 15 steps (the 250 ms clamp) and passes `alpha` in [0, 1) to `render`.
- [ ] Write the EventBus tests: handlers fire in subscription order; the unsubscribe function works; a handler that throws is not swallowed, so the error propagates.
- [ ] Write the GameClock tests: `hourAt(0) = 20`, `hourAt(3) = 26`, which displays as 02:00, and `hourAt(5) = 30`.
- [ ] Implement them.
- [ ] Verify: all tests pass.

### Task 0.5: M0 gate

**Files:** Create `src/debug/bench.ts`.

- [ ] Add a `?bench=cubes` mode that adds 200 separate `Mesh(BoxGeometry, MeshBasicMaterial)` objects to a plain scene rendered at native resolution. This is a deliberate, M0-only exception for the test.
- [ ] Verify in the in-app browser: PerfHUD is visible, and the console shows `FrameBudget: drawCalls 200 > 150`. Record this in `docs/GATES.md` with a screenshot.

---

## M1: HD-2D render pipeline

### Task 1.1: Low-res renderer and upscale

**Files:** Create `src/render/Renderer.ts`, `tests/render/fitRect.test.ts`.

**Interfaces:** Produces `fitRect(cw: number, ch: number, sw = 480, sh = 270): { x; y; w; h; scale }` and `class Renderer { readonly three: WebGLRenderer; readonly world: WebGLRenderTarget /* count 2 + DepthTexture */; resize(cssW, cssH, dpr): void; renderWorld(scene, camera): void; get canvasRect() }`.

- [ ] Write the `fitRect` tests:
  - `(1920,1080)` gives `{x:0,y:0,w:1920,h:1080,scale:4}`.
  - `(1366,768)` gives `w=1365,h=768,x=0`.
  - `(1000,1000)` gives `w=1000,h=563,y=218`.
  - `(3840,2160)` gives scale 8.
  - The aspect ratio is preserved to within 1 px in every case.
- [ ] Implement it. Set `setPixelRatio(1)` and size the canvas in device pixels. The world target is 480×270 with `NearestFilter` and no mipmaps, and is registered with `TextureRegistry`.
- [ ] Verify: the tests pass, and a test triangle renders pixelated and letterboxed in a 4:3 window.

### Task 1.2: Isometric camera

**Files:** Create `src/render/Camera.ts`, `tests/render/Camera.test.ts`.

**Interfaces:** Produces `const PITCH_DEG = 35, YAW_DEG = 45, PPM = 16`, `class IsoCamera { readonly camera: OrthographicCamera; follow(target: Vec3, dtS: number): void; snapToTexel(p: Vec3): Vec3; groundDirFromInput(x: number, y: number): { x: number; z: number }; worldToScreen(p: Vec3): { x: number; y: number } }`. The ortho frustum is 30 × 16.875 m.

- [ ] Write the tests:
  - The input W, i.e. `(0,1)`, maps to `(-0.7071, -0.7071)` on the ground, and D maps to `(0.7071, -0.7071)`.
  - `snapToTexel` is idempotent, and a snapped point projects to integer low-res pixel coordinates.
  - Follow does not move inside the 0.75 m dead zone.
  - Follow converges with a 0.12 s half-life: 50% ± 5% of the way after 0.12 s.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 1.3: Atlases, pixel helpers and bitmap font

**Files:** Create `src/render/Atlas.ts`, `src/art/pixel.ts`, `src/art/palette.ts`, `src/art/font.ts`, `tests/render/Atlas.test.ts`, `tests/art/font.test.ts`.

**Interfaces:** Produces `class ShelfPacker { constructor(w, h, pad = 1); place(w, h): { x; y } }` (pure), `class Atlas { add(name: string, w: number, h: number, draw: (color: Ctx2D, emissive: Ctx2D) => void): void; frame(name): AtlasFrame; build(): { color: CanvasTexture; emissive: CanvasTexture } }`, `AtlasFrame { u0; v0; u1; v1; w; h }` and `drawText(ctx, text, x, y, color)` using a 5×7 font that covers A–Z, 0–9, punctuation and 24 pseudo-kana glyphs.

- [ ] Write the tests:
  - 200 random rectangles packed into 1024² never overlap and stay in bounds.
  - Packing fails with a descriptive error when the atlas is full.
  - A duplicate name throws, and asking for an unknown frame throws.
  - `measureText('NOODLE') = 6*6-1 = 35`.
- [ ] Implement it. Textures use `NearestFilter`, no mipmaps and `flipY = false`, and are registered with `TextureRegistry`.
- [ ] Verify: the tests pass. `?atlas` shows the atlas full-screen for visual checks.

### Task 1.4: Instanced sprite batch

**Files:** Create `src/render/SpriteBatch.ts`, `src/render/shaders/common.ts`, `src/render/shaders/sprite.ts`, `tests/render/SpriteBatch.test.ts`.

**Interfaces:** Produces `SpriteInstance { x; y; z; frame: AtlasFrame; widthM; heightM; yaw: number | 'camera'; emissive: number; flipX: boolean; tint?: number }` and `class SpriteBatch { constructor(atlas, capacity, dynamic: boolean); add(s): number; set(id, s): void; remove(id): void; flush(): void; readonly mesh: Mesh; get count(): number }`.

- [ ] Write the tests: removed handles are reused; `count` follows add and remove; `packInstance` writes the expected floats; adding past capacity throws.
- [ ] Implement it:
  - **Mesh:** one `InstancedMesh` quad, as §5 requires.
  - **Per-instance data:** `instanceMatrix` carries position and size (as translation and scale). Extra instanced attributes carry `iUV` (vec4) and `iParams` (vec4: yaw or −10 for camera-facing, emissive, flip, tint index).
  - **Vertex shader:** rotates on Y only. Camera-facing sprites stretch their height by `1/cos(35°)` so one texel is one pixel, and the clip position snaps to the 480×270 pixel grid.
  - **Fragment shader:** alpha-test discard below 0.5, depth write on, and emissive output from the emissive atlas.
  - **Lighting:** `common.ts` holds the shared GLSL3 MRT header and the lighting chunk (hemisphere ambient plus up to 8 point lights).
- [ ] Verify: the tests pass, and 2,000 sprites draw in one call (checked in PerfHUD).

### Task 1.5: Buildings

**Files:** Create `src/render/BuildingBatch.ts`, `src/render/shaders/building.ts`, `src/art/facades.ts`, `tests/render/BuildingBatch.test.ts`.

**Interfaces:** Produces `BuildingInstance { x; z; w; d; h; y0; facade: number; roof: number; seed: number; lit: number /*0..1*/ }`, `class BuildingBatch { constructor(facadeAtlas, capacity); setAll(b: BuildingInstance[]): void; readonly mesh: Mesh }` and `setCutaway(screenPos: Vec2, playerDepth: number, radiusPx: number)` on the shared uniforms.

- [ ] Write the tests: an instance packs into the expected attribute layout; a unit box has 10 triangles (no bottom face) and flat per-face normals.
- [ ] Implement it:
  - **Mesh:** an `InstancedMesh` of a unit box. `instanceMatrix` carries position and size; an instanced vec4 carries facade, roof, seed and lit.
  - **UVs:** facade UVs come from face-local meters × 16, wrapped inside the facade tile.
  - **Windows:** come from the facade tile's window mask. Each is lit when `hash(floor, column, seed) < lit`, and about 3% of lit windows flicker slowly.
  - **Edges:** a 1-texel highlight on the top edges.
  - **Interior mode:** set by a per-instance flag. It draws only the back faces, so interiors show back walls only.
  - **Cutaway:** fragments nearer to the camera than the player and inside the screen circle are discarded with a 4×4 Bayer dither.
  - **Art:** facade art (8 facades, 4 roofs) is drawn in `art/facades.ts`.
- [ ] Verify: the tests pass, and 300 buildings draw in one call.

### Task 1.6: Light pool

**Files:** Create `src/render/Lighting.ts`, `tests/render/Lighting.test.ts`.

**Interfaces:** Produces `PointLight { x; y; z; color: number; radius: number; intensity: number; priority: number }` and `class LightPool { constructor(capacity = 8); request(key: string, l: PointLight): void; commit(focus: Vec3, frame: number): string[] /* active keys */; readonly uniforms }`.

- [ ] Write the tests:
  - 12 requests leave 8 active.
  - Higher priority beats a nearer distance.
  - When a new light needs a slot, the least recently requested active light is evicted first.
  - Repeated commits with the same requests keep the same slot assignment, so lights don't flicker.
  - A light not requested this frame frees its slot.
- [ ] Implement it.
- [ ] Verify: the tests pass, and PerfHUD shows the active light count.

### Task 1.7: Post-processing chain

**Files:** Create `src/render/PostFX.ts`, `src/render/shaders/post.ts`, `tests/render/PostFX.test.ts`.

**Interfaces:** Produces `GradeParams { fogColor; fogDensity; fogHeight; fogFalloff; bloomStrength; vignette; aberration; grain; lift; gamma; gain }`, `class PostFX { constructor(renderer: Renderer); render(params: GradeParams, timeS: number): void }` and the pure function `heightFogAmount(distM, worldY, p): number`.

- [ ] Write the tests: `heightFogAmount` is 0 at distance 0, increases with distance, decreases with height, and stays in [0, 1].
- [ ] Implement four passes:
  1. Horizontal blur of the emissive target into a 240×135 target.
  2. Vertical blur.
  3. Composite into a 480×270 output target, in the brief's order (§5): add bloom, height fog reconstructed from depth, vignette with edge aberration, animated grain, then the grade.
  4. Blit to the canvas with `NearestFilter` into the `fitRect` viewport.
- [ ] Verify: the tests pass, and the post chain adds 4 draw calls in PerfHUD.

### Task 1.8: M1 bench and gate

**Files:** Modify `src/debug/bench.ts`.

- [ ] Add `?bench=m1`: 2,000 sprites, 300 buildings, a ground plane, 8 lights and the full post chain, with the camera slowly panning.
- [ ] Add `measureFrameCost(n = 300)`. It renders n frames back to back, forcing a GPU sync with a 1-pixel `readPixels` after each, and returns the mean and p95 in ms. This reads true per-frame cost above the vsync cap.
- [ ] Verify in the in-app browser:
  - rAF FPS over 10 s is ≥ 55.
  - p95 frame cost is well under 16 ms, and is recorded.
  - Draw calls are ≤ 40 (expected about 8).
  - Record the results in `docs/GATES.md` with a screenshot. The record notes that the measurement machine is not an Iris Xe.

---

## M2: Procedural district generation

### Task 2.1: Seeded RNG

**Files:** Create `src/core/Rng.ts`, `tests/core/Rng.test.ts`.

**Interfaces:** Produces `class Rng { static fromSeed(seed: number | string): Rng; next(): number /*[0,1)*/; int(lo, hi): number /*inclusive*/; pick<T>(a: readonly T[]): T; state(): [number, number, number, number]; static restore(s): Rng }` (sfc32).

- [ ] Write the tests: the same seed gives the same 1,000-value sequence; a restored state continues the sequence identically; `int(1, 6)` over 60k rolls hits every face within ±5% of 10k; `pick([])` throws.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 2.2: Navigation grid

**Files:** Create `src/world/NavGrid.ts`, `tests/world/NavGrid.test.ts`.

**Interfaces:** Produces `class NavGrid { constructor(wCells, hCells, cell = 0.5); blockRect(x0, z0, x1, z1): void; isWalkable(x, z): boolean; floodFill(x, z): Uint8Array; findPath(from: Vec2, to: Vec2): Vec2[] | null; moveCircle(pos: Vec2, delta: Vec2, r: number): Vec2 }`.

- [ ] Write the tests:
  - A* routes around a wall.
  - It never cuts a blocked corner diagonally.
  - An unreachable target returns `null`.
  - `moveCircle` into a wall at 45° slides along the wall.
  - `moveCircle` never ends inside a blocked cell, checked by a 10k-step random walk property test.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 2.3: District generator

**Files:** Create `src/world/DistrictGen.ts`, `src/world/Block.ts`, `src/world/Props.ts`, `src/content/district-01/district.json`, `tests/world/DistrictGen.test.ts`.

**Interfaces:** Produces `generateDistrict(seed: number, p: DistrictParams, plots: PlotRequest[]): District`, where `District = { sizeM; streets: Street[]; buildings: BuildingInstance[]; plots: Plot[]; props: PropPlacement[]; cables: Cable[]; tiles: Uint8Array /*ground type per 0.5 m cell*/; nav: NavGrid; spawn: Vec2 }`. A `Plot` is `{ id; kind: 'door' | 'stall' | 'kiosk'; x; z; face: '+x' | '+z'; doorCell: Vec2 }`.

- [ ] Implement the algorithm, in order:
  1. Lay out a 128 m district with two avenues (8 m) and side streets (5 m) at jittered spacing, giving 18–32 m blocks.
  2. Cut 2.5 m alleys through about 30% of blocks.
  3. Split blocks into lots by BSP (6–14 m).
  4. Give each lot 1–3 stacked boxes (setbacks), sized by height = noise × distance-to-center (6–28 m), plus rooftop boxes.
  5. Assign the requested plots to lots whose visible face (+x or +z) fronts a street.
  6. Scatter props by density from `district.json`: wall signs and blade signs on visible faces, vents, AC units, crates, trash, lamps along curbs, vending machines.
  7. Run cables between rooftops across streets.
  8. Rasterize footprints into the nav grid.
  9. Flood-fill from the spawn point and mark any unreachable pocket blocked.
- [ ] Write the tests, over seeds 1–10:
  - The same seed gives deep-equal output.
  - Different seeds differ.
  - No two building footprints overlap; touching is allowed.
  - Every walkable cell is reachable from spawn.
  - Every plot's door cell is walkable and reachable.
  - No prop sits inside a footprint.
  - Each generation takes < 400 ms, measured with `performance.now()` and asserted per seed.
- [ ] Verify: the tests pass.

### Task 2.4: District rendering

**Files:** Create `src/render/Ground.ts`, `src/render/shaders/ground.ts`, `src/render/Cables.ts`, `src/art/ground.ts`, `src/art/props.ts`, `src/art/signs.ts`, `src/art/buildAtlases.ts`, `src/world/DistrictView.ts`.

**Interfaces:** Produces `Atlases { sprites: Atlas; facades: Atlas; ground: Atlas; portraits: Atlas }` from `buildAtlases(): Atlases` and `class DistrictView { constructor(d: District, atlases: Atlases); readonly root: Group; update(timeS: number): void; dispose(): void }`.

- [ ] Implement:
  - **Ground:** the tile map goes into an R8 `DataTexture` (type, variant and puddle bits), sampled against a 256² ground atlas covering asphalt, sidewalk, curb, markings, grate and plaza. Wet specular comes later, in M8.
  - **Cables:** `LineSegments` with a sag curve, using the MRT shader.
  - **Signs:** 12 blade signs and 16 wall signs generated with the bitmap font, with emissive masks.
  - **Props:** about 20 types.
- [ ] Verify in the in-app browser with `?seed=1|2|3`: three distinct districts. Draw calls in the district are ≤ 20. Take screenshots.

### Task 2.5: M2 gate

- [ ] Verify the 10-seed tests are green and that generation times are logged. Record the results and screenshots in `docs/GATES.md`.

---

## M3: Character controller

### Task 3.1: Player controller

**Files:** Create `src/world/Player.ts`, `tests/world/Player.test.ts`.

**Interfaces:** Produces `type Facing = 0..7` (0 = S, clockwise) and `class PlayerController { constructor(nav: NavGrid, cam: IsoCamera, start: Vec2); step(input: { x: number; y: number; run: boolean }, dtS: number): void; readonly prev: Vec2; readonly pos: Vec2; readonly facing: Facing; readonly anim: { state: 'idle' | 'walk'; frame: number } }`. Speed is 3.0 m/s, 5.0 when running, with radius 0.3 m.

- [ ] Write the tests:
  - Diagonal input is normalized, so its speed equals the straight speed.
  - The facing octant is correct for all 8 input directions.
  - Walking into a wall stops at the wall.
  - The walk animation runs at 8 fps and idle at 2 fps.
  - The same inputs over the same steps give an identical position.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 3.2: Character art

**Files:** Create `src/art/characters.ts`.

- [ ] Draw 16×32 frames for the player, 3 named NPCs and 8 pedestrian archetypes, each with tint variants. Five directions are drawn (S, SE, E, NE, N) and three are mirrored. Each has 2 idle and 4 walk frames. The drawing is layered (body, coat, head, hair, accessory) and the player has an emissive rig-glow pixel. Each character gets a blob-shadow sprite.
- [ ] Verify: `?atlas` reads well at 4×. Take a screenshot.

### Task 3.3: Interiors and scene transitions

**Files:** Create `src/world/Interior.ts`, `src/game/SceneManager.ts`, `src/content/district-01/interiors/*.json` (format only here; content comes in M6), `tests/world/Interior.test.ts`.

**Interfaces:**
- Produces `InteriorDef { id; name; w; d; floor: string; walls: string; open?: boolean; exit: { x; z }; npcs: { speaker; x; z; facing }[]; props: { sprite; x; z }[]; anchors: { location; x; z }[] }`.
- Produces `buildInterior(def, atlases): InteriorScene`.
- Produces `class SceneManager { enterInterior(id, fromDoor: Plot): void; exitToStreet(): void; readonly current: 'exterior' | string }`. A transition is a 250 ms fade through the grade.

- [ ] Write the tests:
  - `validateInterior` rejects an exit outside the room.
  - `exitPosition(plot)` places the player 0.8 m out from the door along the face normal, facing away from it.
  - Leaving an interior restores the exterior position to exactly that point.
- [ ] Implement it. Interiors use the building batch in interior mode (back walls only) plus the ground shader with an interior tile map. `open` rooms (the rooftop) have a parapet and a skyline sprite backdrop.
- [ ] Verify: the tests pass.

### Task 3.4: Integration and M3 gate

**Files:** Create `src/game/Game.ts`. Modify `src/main.ts`.

- [ ] Wire up the loop, player, camera follow, district view, interiors and door triggers.
- [ ] Verify in the in-app browser:
  - Walk the district; collision holds against buildings.
  - Enter and exit three interiors.
  - The frame budget holds and PerfHUD numbers are recorded.
  - Record the results and screenshots in `docs/GATES.md`.

---

## M4: Simulation core (headless, test-first)

### Task 4.1: Conditions and balance data

**Files:** Create `src/sim/Conditions.ts`, `src/content/district-01/balance.json`, `tests/sim/Conditions.test.ts`.

**Interfaces:** Produces `evaluate(c: Condition, s: SimSnapshot): boolean` and `describe(c: Condition, labels: Labels): string`. `describe` gives text such as "Kudo's trust 4+".

- [ ] Write the tests: each condition kind at, below and above its bounds; `all`, `any` and `not` nest correctly; `flag` with `set: false`; describing a nested `all` joins its parts with " and ".
- [ ] Implement it. `balance.json` copies the §4.1 bands exactly:

| Tier | Negative | Neutral | Positive |
|---|---|---|---|
| safe | 1 | 2–4 | 5–6 |
| standard | 1–2 | 3–4 | 5–6 |
| dangerous | 1–3 | 4–5 | 6 |

- [ ] Verify: the tests pass.

### Task 4.2: Resources and upkeep

**Files:** Create `src/sim/Resources.ts`, `tests/sim/Resources.test.ts`.

**Interfaces:** Produces `poolSize(condition, b): number`, `applyDelta(r: Resources, e: Effects, b): Resources` (clamped) and `resolveUpkeep(r, b): { after: Resources; energyLost: number; conditionLost: number }`.

- [ ] Write the tests:
  - `poolSize` for condition 0, 19, 20, 39, 40, 60, 80 and 100 gives 1, 1, 2, 2, 3, 4, 5 and 5.
  - Upkeep at energy 3 gives energy 2 and no condition loss.
  - At energy 1 it gives energy 0 and condition −10. This follows §4.1 literally: Energy −1, then if Energy is 0, Condition drops.
  - At energy 0 it stays 0 and condition drops by 10.
  - Condition 5 with starvation clamps to 0.
  - Cred never goes below 0, and `applyDelta` rejects a purchase with insufficient cred via `canAfford`.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 4.3: Dice pool and bands

**Files:** Create `src/sim/DicePool.ts`, `tests/sim/DicePool.test.ts`.

**Interfaces:** Produces `bandFor(value: number, risk: Risk, b: Balance['bands']): Band`, `rollPool(n, rng): DieState[]` and `spend(dice, i): DieState[]`. `spend` throws on an already-spent or out-of-range die.

- [ ] Write the tests: every value 1–6 for all three tiers matches the §4.1 table (18 assertions); `rollPool(5)` gives 5 dice in 1–6, deterministic with the seed; spending a die twice throws.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 4.4: Clocks and drives

**Files:** Create `src/sim/Clocks.ts`, `src/sim/Drives.ts`, `tests/sim/Clocks.test.ts`, `tests/sim/Drives.test.ts`.

**Interfaces:** Produces `parseClockDelta("kudo-trust:+1"): { id; delta }`. This throws on bad syntax. Also produces `advanceClock(state, id, delta, defs): { state; filled: boolean }`, where a fill locks the clock, a regress floors at 0, and an unknown id throws. Also produces `driveStatus(def, snapshot): 'locked' | 'active' | 'complete'`.

- [ ] Write the tests:
  - Filling a 6-segment clock with +4 then +3 caps at 6 and reports `filled` exactly once.
  - A filled clock ignores −1.
  - −2 from 1 floors at 0.
  - `"x:+a"` throws.
  - A drive is complete when `completeWhen` holds, and stays locked while `unlockIf` fails.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 4.5: Slots, cycle and Sim over EventBus

**Files:** Create `src/sim/Slots.ts`, `src/sim/Cycle.ts`, `src/sim/Sim.ts`, `tests/sim/Sim.test.ts`.

**Interfaces:** Produces `class Sim { constructor(content: SimContent, balance: Balance, rng: Rng, bus: EventBus<GameEvents>); snapshot(): SimSnapshot; serialize(): SimSave; static restore(...) }`. It subscribes to `cmd:*` and emits `sim:*`. A rejected command emits `sim:rejected` with a reason and changes nothing.

- [ ] Write the tests:
  - **Full cycle:** roll gives `poolSize` dice; assigning every die applies the band outcomes; `hour` advances 2 per die; `endCycle` resolves upkeep exactly once, then `cycle` increments and `phase` is `awaitingRoll`.
  - **Rejected commands:** a spent die; a locked slot (with `unlockIf` unmet); a slot used `usesPerCycle` times this cycle; a buy without enough cred; `assignDie` before the roll; any command after `runEnded`.
  - **Outcomes:** a negative outcome with `condition: -100` emits `sim:runEnded` once.
  - **Clocks and drives:** an `onFill` fires `sim:clockFilled`, and completing a drive's `completeWhen` fires `sim:driveCompleted` once.
  - **Persistence:** `serialize` then `restore` mid-shift gives a deep-equal snapshot, and the next roll is identical because the RNG state is saved.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 4.6: Headless 20-cycle run and import boundary

**Files:** Create `tests/sim/headless.test.ts`, `tests/arch/boundaries.test.ts`.

- [ ] Write the headless test. It loads the real content (placeholder content until M6) and plays 20 cycles with a greedy policy, assigning each die to the first unlocked slot and buying food when energy is ≤ 1. Assert it completes or ends cleanly and that the event count is > 0.
- [ ] Write the boundary test. It scans every file in `src/sim/**` and `src/narrative/DialogueGraph.ts` and fails on imports from `render/`, `ui/`, `world/`, `three` or `howler`, or on any use of `document` or `window`.
- [ ] Verify: both pass. Record the M4 gate in `docs/GATES.md`.

---

## M5: Slots and interaction

### Task 5.1: Locations and interaction prompts

**Files:** Create `src/game/Interaction.ts`, `src/content/district-01/locations.json` (stub of 12 entries), `tests/game/Interaction.test.ts`.

**Interfaces:** Consumes `LocationDef` (shared types). Produces `nearestInteractable(pos, candidates, maxM = 1.5): Interactable | null`. An `Interactable` is a door, location or NPC.

- [ ] Write the tests: the nearest candidate within 1.5 m wins; ties go to the NPC, then the location, then the door; none within range gives `null`.
- [ ] Implement it. Pressing E emits the matching open-UI event, and modal UIs capture input so WASD doesn't move the player while a panel is open.
- [ ] Verify: the tests pass.

### Task 5.2: HUD

**Files:** Create `src/ui/theme.css`, `src/ui/HUD.ts`, `src/ui/viewModels.ts`, `tests/ui/viewModels.test.ts`.

**Interfaces:** Produces `hudModel(s: SimSnapshot, content): HudModel`. This covers resources, cycle and hour (displayed as "Cycle 3 · 02:00"), dice, and drives with their visible clocks as segment arrays.

- [ ] Write the tests: hidden clocks are excluded; drive rows are ordered active, then complete, then locked; hour 26 displays as 02:00; the "End shift" emphasis is on when every die is spent.
- [ ] Implement it. The HUD has resources top-left, cycle and time top-right, the dice tray and End-shift button at the bottom, and the drives panel on the left (toggled with Tab). The interaction prompt sits at bottom center.
- [ ] Verify: the tests pass.

### Task 5.3: Slot view

**Files:** Create `src/ui/SlotView.ts`, plus additions to `viewModels.ts` and its tests.

**Interfaces:** Produces `slotViewModel(s, locationId, selectedDie: number | null, content): SlotViewModel`, where each slot row is `{ label; risk; locked: string | null; used: boolean; preview: Band | null }`.

- [ ] Write the tests: a locked slot shows the `describe()` reason; with die value 2 selected, a standard slot previews `negative` and a safe slot previews `neutral`; a used slot is disabled.
- [ ] Implement it. Number keys 1–5 select a die and Enter or a click assigns it. The outcome card shows the outcome text and its deltas. Shop rows emit `cmd:buy`.
- [ ] Verify: the tests pass.

### Task 5.4: Cycle view and M5 gate

**Files:** Create `src/ui/CycleView.ts`.

- [ ] Implement the start-of-shift roll overlay (dice tumble, then settle) and the end-of-shift upkeep summary, which shows the before and after values and a starvation warning.
- [ ] Verify in the in-app browser:
  - Play a full cycle: roll, assign all dice across at least two locations, end the shift, and see upkeep resolve.
  - Resources and clocks change on screen.
  - Record screenshots in `docs/GATES.md`.

---

## M6: Dialogue engine and written content

### Task 6.1: Dialogue schema and build-time validation

**Files:** Create `src/narrative/DialogueSchema.ts`, `src/content/validate.ts`, `tools/vite-plugin-content.ts`, `tests/fixtures/malformed-dialogue.json`, `tests/narrative/DialogueSchema.test.ts`.

**Interfaces:**
- Produces the node shape: `DialogueNode { speaker: string; text: string; portrait?: string; once?: boolean; else?: string; onEnter?: Effects; choices?: Choice[]; route?: { if?: Condition; to: string }[]; end?: boolean }`.
- Produces the choice shape: `Choice { text; to; requires?: Condition; hiddenUntilMet?: boolean; once?: boolean }`.
- Produces `validateDialogue(json: unknown, refs: ContentRefs): { ok: true; graph } | { ok: false; errors: string[] }` and `validateAllContent(): string[]`.
- The graph shape follows the brief's §6 example.

- [ ] Write the tests. The malformed fixture is rejected with these errors:
  - Missing `start`.
  - A `to` that points at an unknown node.
  - An unknown clock in `requires`.
  - A node with neither `choices`, `route` nor `end`.
  - A node whose every choice is gated and that has no ungated choice and no `route` fallback. This is the softlock guard.
  - `once` without `else`.
  - An undeclared flag.
  - A node unreachable from `start`.

  A valid graph passes.
- [ ] Implement it. The Vite plugin runs `validateAllContent()` in `buildStart` and on content hot updates; any error fails the build with every message listed.
- [ ] Verify: the tests pass, and `npm run build` fails when the fixture is copied into content. Remove it afterwards.

### Task 6.2: Dialogue runtime

**Files:** Create `src/narrative/DialogueGraph.ts`, `tests/narrative/DialogueGraph.test.ts`.

**Interfaces:** Produces `DialogueState { graph: string; node: string; visited: string[]; taken: string[] }` and `class DialogueRunner { constructor(graph, bus, getSnapshot: () => SimSnapshot); start(): void; node(): ViewNode; choose(i: number): void; state(): DialogueState; static resume(graph, state: DialogueState, bus, getSnapshot) }`. A `ViewNode` is `{ speaker; text; choices: { text; enabled; lockedReason: string | null }[]; end }`.

- [ ] Write the tests:
  - `onEnter` emits `cmd:applyEffects` once per entry.
  - Entering a visited `once` node redirects to `else`.
  - A `route` takes the first passing branch.
  - Locked choices are listed with a reason, and `hiddenUntilMet` choices are omitted.
  - `choose()` on a locked choice throws.
  - `resume()` puts you on the exact node without re-applying `onEnter`.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 6.3: Dialogue view and portraits

**Files:** Create `src/ui/DialogueView.ts`, `src/art/portraits.ts`, `src/content/district-01/speakers.json`.

- [ ] Implement the view: a bottom panel with a 64×64 portrait at 3× scale, the speaker name, and a typewriter reveal at 45 characters per second. Space or a click completes the line, then advances. Choices are numbered and keys 1–9 pick them; locked choices are greyed with their reason.
- [ ] Draw the portraits in code: one per named speaker and one for the player. The narrator and inner voices have no portrait and render in italic.
- [ ] Verify: run a conversation in the in-app browser and take a screenshot.

### Task 6.4: Save and load

**Files:** Create `src/core/SaveGame.ts`, `tests/core/SaveGame.test.ts`.

**Interfaces:** Produces `SaveV1 { version: 1; savedAt: string; seed: number; sim: SimSave; scene: 'exterior' | string; player: { x; z; facing }; returnPlot: string | null; dialogue: DialogueState | null; discovered: string[] }`, `saveGame(s: SaveV1, storage = localStorage)` and `loadGame(storage): { ok: true; save: SaveV1 } | { ok: false; error: string } | { ok: false; error: 'none' }`, with a `migrations` table.

- [ ] Write the tests:
  - A mid-conversation round trip comes back deep-equal.
  - Truncated JSON gives `ok: false` with a "can't be read" message.
  - `version: 99` gives `ok: false` with an unsupported-version error.
  - A wrong field type gives `ok: false`.
  - Storage that throws on write (quota) surfaces an error and doesn't crash.
- [ ] Implement it. It autosaves at the end of each cycle, on each scene change and on each dialogue node entry.
- [ ] Verify: the tests pass.

### Task 6.5: Writing the district (~4,000 words)

**Files:** Create everything under `src/content/district-01/` except `district.json` and `balance.json`, plus `tools/wordcount.ts` and `tests/content/content.test.ts`.

**Story sketch (steer now if you want something different):**

- **The district: Lantern Sump.** It is a neighborhood built in a drained dry dock below the tide line, kept dry by pumps that a private utility bills by the liter. It rains every night.
- **The player.** You are a synthetic contractor whose staffing agency went under mid-contract. Your chassis lease, firmware and rating all keep billing you.
- **"A Seat at the Counter"** (the completable drive, about 30 minutes). Kudo's six-stool noodle stand under the monorail pylon. A delivery platform has delisted him over ratings, and his stall license renewal is due in a week. Your work, and the trust he gives you, get the renewal paid and the stand relisted. The payoff is the key to his back room, a place to sleep that isn't a vent. The thread opens with the brief's own line: *"You're the one been sleeping behind the vents."*
- **"Who Holds the Paper"** (long). Doc Ide's back-alley clinic. Your lease has been sold three times, and the current holder's repo beacon is getting closer. Ide can patch the beacon if you can pay for it in favors.
- **"High Water"** (long). Pump Station 7 and Oye, a pump engineer keeping it running off the books while the utility lets it fail. That makes the land cheap and the flood insurance pay. Clearing intakes is the most dangerous work in the district.
- **Locations (12):** Kudo's stand, the Vent (your spot), the courier depot, Ide's clinic, Pump Station 7, Soap & Signal laundromat, the Golden Lattice parlor, the night-market row, the pylon shrine, the rooftop, the tenants' room and the staffing kiosk. Four are interiors: the clinic, the pump station, the laundromat and the rooftop. The rest open at their door or counter, which costs less art and content (§8).
- **Data:** about 20 slots, 6 clocks (1 hidden) and 3 drives. Each drive's clocks are advanced by at least one slot, not by dialogue alone. Food (Kudo's bowl and market skewers) and maintenance (Ide) are shop items, so they cost cred but no die.
- **Writing register:** dense, wry, second-person-adjacent (§1). Inner-voice lines come from the chassis' own diagnostics.

**Steps:**
- [ ] Write `tools/wordcount.ts`, which counts the text of every dialogue node and choice.
- [ ] Write `tests/content/content.test.ts`:
  - Every reference resolves: slot to location, slot or dialogue or drive to clock, and flags to `flags.json`.
  - Every clock in a drive has at least one slot outcome that advances it.
  - The completable drive's slots unlock from the first conversation or earlier, with no cred needed.
  - All three threads are reachable from the start state.
  - `wordcount` is ≥ 3,800.
- [ ] Write the content: `CONTENT.md` (world bible and drive map), the JSON data, three dialogue graphs and four interiors.
- [ ] Verify: `npm test` passes, `npm run wordcount` is ≥ 3,800, and `npm run build` validates.

### Task 6.6: M6 gate

- [ ] Verify in the in-app browser:
  - All three threads are reachable.
  - "A Seat at the Counter" plays through to completion in a scripted run (a test using the real content and a fixed seed) and once by hand.
  - Save mid-conversation, reload, and land on the same node.
  - The malformed file fails the build.
  - Record the results in `docs/GATES.md`.

---

## M7: Ambient LLM layer

### Task 7.1: Static barks and sanitizer

**Files:** Create `src/content/district-01/barks.json` (about 30 hand-written barks across 8 archetypes), `src/narrative/sanitize.ts`, `tests/narrative/sanitize.test.ts`.

**Interfaces:** Produces `sanitizeBark(raw: unknown): string | null`.

- [ ] Write the tests:
  - Non-strings, empty strings and strings over 100 characters give `null`.
  - Newlines and control characters give `null`; markup survives as literal text, since the display uses `textContent`.
  - Text containing digits next to "cred" or "die", or the words "clock" or "drive", gives `null`, so a bark can't be load-bearing (§6).
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 7.2: LLM client

**Files:** Create `src/narrative/LLMClient.ts`, `tests/narrative/LLMClient.test.ts`.

**Interfaces:** Produces `Bark { archetype: string; text: string }`, `BarkRequest { mood; hour; archetypes: string[]; count: number }` and `class LLMClient { constructor(o: { endpoint: string; fetch: typeof fetch; timeoutMs: 8000; sessionCap: 8; warn?: (m) => void }); requestBarks(req: BarkRequest): Promise<Bark[]>; get requestsMade(): number }`.

- [ ] Write the tests:
  - Valid JSON gives sanitized barks.
  - Malformed JSON, HTTP 500, a timeout or a network error resolves to `[]` and warns with the reason.
  - The 9th call makes no request, resolves to `[]` and warns once.
  - The request body contains only the whitelisted fields.
- [ ] Implement it. The brief's required fallback logs through `warn` and never fails silently.
- [ ] Verify: the tests pass.

### Task 7.3: Ambient pool

**Files:** Create `src/narrative/Ambient.ts`, `tests/narrative/Ambient.test.ts`.

**Interfaces:** Produces `class AmbientPool { constructor(client, statics: Bark[], rng); loadDistrict(mood, hour): void; take(archetype: string): Bark; onCycle(cycle: number, hour: number): void }`.

- [ ] Write the tests:
  - `loadDistrict` makes exactly one request for 40 barks.
  - `take` never waits: it answers from statics immediately while the request is pending.
  - Below 10 barks it refills at most once per 5 cycles.
  - The session never exceeds 8 requests across 50 cycles.
  - With the client always failing, `take` still returns static barks forever.
- [ ] Implement it.
- [ ] Verify: the tests pass.

### Task 7.4: Bark proxy

**Files:** Create `proxy/bark-proxy.mjs`, `proxy/barks.mjs`, `tests/proxy/barks.test.ts`. Modify `vite.config.ts` to proxy `/api` in dev.

- [ ] Before writing the proxy, consult the `claude-api` skill for the current model id and the Messages API request shape.
- [ ] Write the tests: `buildPrompt` includes mood, hour and archetypes, and asks for a JSON array; `validateRequest` rejects unknown moods, more than 40 barks, unknown archetypes and bodies over 2 KB.
- [ ] Implement the proxy. It reads `ANTHROPIC_API_KEY` from the environment and never logs it, binds to 127.0.0.1:8787, caps itself at 8 upstream calls per process, and is run with `npm run proxy`.
- [ ] Verify: the tests pass. If you have run the proxy with your key, one live request returns barks; otherwise this step is marked unverified.

### Task 7.5: Bark display, pedestrians and M7 gate

**Files:** Create `src/game/Npcs.ts`, `src/ui/Barks.ts`.

- [ ] Implement about 20 pedestrians wandering by A* between sidewalk waypoints. They are in the dynamic sprite batch and pass through the player. Barks pop over nearby pedestrians every 6–12 s as DOM bubbles positioned by `worldToScreen`, set with `textContent`.
- [ ] Verify in the in-app browser:
  - With no proxy running (the endpoint is unreachable) and with `fetch` blocked through devtools-style override, barks still appear and the game plays normally.
  - Frame time during a refill shows no spike above the budget; PerfHUD max is recorded.
  - Record the results in `docs/GATES.md`.

---

## M8: Atmosphere and audio

### Task 8.1: Rain and wet ground

**Files:** Create `src/render/Rain.ts`, `src/render/shaders/rain.ts`. Modify the ground shader.

- [ ] Implement:
  - **Rain:** 6 camera-facing sheets around the camera, instanced in 1 draw call, scrolling a streak texture with depth test on and depth write off.
  - **Ground:** a wet variant with low roughness specular from the point-light pool, puddle masks from the tile map, and procedural ripples.
  - **Weather:** a per-cycle intensity from the seeded RNG.
- [ ] Verify: weather is visible in a screenshot; draw calls and frame cost are recorded.

### Task 8.2: Time-of-day grade

**Files:** Create `src/game/TimeOfDay.ts`, `tests/game/TimeOfDay.test.ts`.

**Interfaces:** Produces `gradeForHour(hour: number): GradeParams`, with keyframes at 20, 23, 2, 4 and 6 o'clock.

- [ ] Write the tests: exact keyframe values at the keyframe hours; linear interpolation in between; hour 30 equals hour 6; every output is finite and within range.
- [ ] Implement it. The grade also drives the ambient light color and the fog color.
- [ ] Verify: the tests pass, and there are screenshots at four hours.

### Task 8.3: Neon pass

- [ ] Tune emissive strength, bloom, sign flicker (a hash per sign, with 2 signs broken on purpose) and sign density, then record the final values in `district.json` and `balance.json`.
- [ ] Verify: before and after screenshots, with the frame cost recorded.

### Task 8.4: Audio

**Files:** Create `tools/wav.ts`, `tools/gen-audio.ts`, `src/audio/AudioSystem.ts`, `tests/audio/wav.test.ts`, `tests/audio/AudioSystem.test.ts`.

**Interfaces:** Produces `encodeWav(samples: Float32Array, rate: number): Uint8Array` and `class AudioSystem { constructor(bus, makeHowl = (o) => new Howl(o)); unlock(): void; setMuted(m: boolean): void }`.

- [ ] Write the tests: the WAV header bytes are correct (RIFF, sizes, 16-bit PCM, mono, 22,050 Hz); generation is deterministic; `sim:slotResolved` plays `die-place`; `sim:upkeep` plays `shift-end`; nothing loads before `unlock()`.
- [ ] Implement it. The sounds are a rain bed, a city hum, neon buzz, UI click, dice roll, die place, shift end, clock tick, clock fill, a typewriter blip, a door and footsteps. They are about 1.2 MB in total, mono at 22 kHz. `npm run audio` runs as `predev` and `prebuild`.
- [ ] Verify: the tests pass. Load stays interactive before the audio arrives, checked in the network log.

### Task 8.5: M8 gate

- [ ] Verify the full district with rain at the worst-case hour: the frame budget is met and the numbers are recorded in `docs/GATES.md`.

---

## M9: Slice content and ship

### Task 9.1: Title, end states and map

**Files:** Create `src/ui/TitleView.ts`, `src/ui/EndView.ts`, `src/ui/MapView.ts`.

- [ ] Implement the title screen with Continue (shown only when a valid save exists, and explaining when the save is unreadable), New shift and Mute.
- [ ] Implement the "Shutdown" end card when Condition reaches 0, which offers a new shift.
- [ ] Implement the "A Seat at the Counter" ending card, which offers to keep playing.
- [ ] Implement the map (M key), which lists District 01 (current) and 3 greyed-out districts, plus the locations you have discovered. Travel within District 01 works and the other districts can't be selected: the fast-travel seam from §4.4.
- [ ] Verify: screenshots of each.

### Task 9.2: Balance pass

**Files:** Create `tests/sim/balance.test.ts`. Modify the content JSON.

- [ ] Write the tests, over 500 seeded runs with the real content:
  - A sensible policy (eat when energy ≤ 1, focus on Kudo's slots) completes "A Seat at the Counter" with a median of 7–12 cycles.
  - Fewer than 5% of those runs end by Condition before cycle 12.
  - A policy that never eats ends by cycle 15 in ≥ 90% of runs, which proves the pressure is real.
  - No reachable state is stuck: if the run isn't ended, then either a die and an unlocked slot are available, or `endCycle` is.
- [ ] Tune the JSON until the tests pass.
- [ ] Verify: the tests pass.

### Task 9.3: Production build and ship checks

**Files:** Create `tools/check-bundle.ts`, `README.md`.

- [ ] Write `check-bundle.ts`. It fails if the gzipped JS and CSS in `dist/` exceed 3 MB, and prints the total transfer size and the time to transfer it at 20 Mbps.
- [ ] Write the README: how to run, test and build, and how to run the optional bark proxy. `dist/` is the static deployable; choosing a host is yours.
- [ ] Verify by playing through in the in-app browser against `vite preview`:
  - Play from title to the Kudo ending without a softlock.
  - PerfHUD minimum FPS and maximum frame ms stay within budget across the run.
  - Measure local load to interactive.
  - Record the results in `docs/GATES.md`. The record says the external-playtester and Iris Xe criteria are open for you to run.

### Task 9.4: Final review

- [ ] Run one fresh reviewer over the whole branch against the brief and this plan. Fix confirmed findings, re-run `npm test`, `npm run check` and `npm run build`, and update `docs/GATES.md`.
