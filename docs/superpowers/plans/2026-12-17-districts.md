# Districts 02–04 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Cold Market, The Spines and Saltworks playable districts you travel to from the map. Each has about 6 places, one person with a short thread, and a payoff job back in the Sump.

**Architecture:**
- Every `src/content/district-*/` folder, plus `src/content/shared/`, is loaded by one registry (`src/content/index.ts`). The registry merges all slots, clocks, drives, flags, locations, interiors, speakers and dialogue into one sim namespace, failing loudly on a duplicate id. It also keeps the parts that belong to each district: layout params, look, locations, plot requests and barks.
- `Game` holds one district in memory. Travel fades through `SceneManager`, and during the black frame it disposes the old `DistrictView` and generates the new one.
- The save becomes v2 with a `district` field.

**Tech Stack:** TypeScript strict, Three.js, Vite (`import.meta.glob`), Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-17-districts-design.md`

## Global Constraints

Copied from the spec:
- 30 FPS on Iris Xe, 480×270 render; TypeScript strict with no `any`; procedural art and synthesized audio; barks are never load-bearing.
- At most one batched bark request per district load and 8 per session.
- Ids are unique across districts. Clock, drive, flag and location ids live in one sim namespace. Validation fails loudly on a duplicate.
- The Counter balance test must keep its bands (median completion 7–12, under 5% early deaths).
- District generation stays under 400 ms, and a travel fade completes in about a second on this machine.
- No new mechanics, no district-specific weather, no cross-district NPCs, no more than about 6 places per district, no new dependencies.
- Clocks move only through job outcomes and events. Threat clocks never lose a thread. A payoff job unlocks once and stays.
- You always arrive at the district's arrival point (`spawnPlot`), District 01 included. Number-key travel stays within the current district.
- Old saves keep working: v1 → v2 sets `district: "district-01"`. Saves that name ids the build doesn't know still fail loudly.

From Scott's CLAUDE.md:
- Nothing is committed: Scott commits. Each task ends with "leave uncommitted" in place of a commit step.
- Never delete a file without asking. The one move here is `balance.json` into `shared/`, which the approved design names; it is done with `git mv`.
- Fail loudly: no silent fallbacks.
- Run the whole suite (`npm test`) and the build (`npm run build`) before a task is called done.

## Review Focus

These failure modes are not covered by the task tests. Each one gets a test or browser check in the task named.

1. **A save written during or right after travel.** It must name the new district together with the new position, never a mix of old and new. Autosave already skips while `scenes.busy`, and `switchTo` sets `saveDue` after the swap. Covered by Task 6's browser check: reload just after arriving.
2. **Reloading inside an interior of District 03.** `returnPlot` belongs to District 03's plots, so the district has to load before `restoreInside`. Covered by the Task 8 browser check.
3. **A clock-fill event from another district,** for example the inspection filling while you are in the Sump. It plays wherever you are, as soon as no panel is open. This needs no code. Covered by a Task 7 note and its browser check.
4. **The bark cap across four districts.** Four first loads plus refills must never pass 8 requests. Task 5 test: `LLMClient` is shared, so the cap holds across pools.
5. **The map after travel.** Number keys and markers cover only the current district. A place discovered in another district shows neither in the list nor on the mini-map, and clicking the current district does nothing. Task 4 tests.

---

### Task 1: Content registry and shared folder

**Files:**
- Move: `src/content/district-01/balance.json` → `src/content/shared/balance.json` (`git mv`)
- Create: `src/content/shared/speakers.json`, holding `you`, `narrator` and `chassis`, which are removed from `district-01/speakers.json`
- Create: `src/content/district-01/meta.json`
- Create: `src/content/merge.ts`, `src/content/index.ts`
- Modify: `src/content/district-01/index.ts` (now exports one raw folder)
- Modify: `src/content/validate.ts`, `tools/vite-plugin-content.ts`, `vite.config.ts`
- Modify every import of `content/district-01` (list in step 6)
- Test: `tests/content/merge.test.ts` (new), `tests/content/validate.test.ts`, `tests/content/content.test.ts`

**Interfaces:**
- Produces, in `src/content/merge.ts`:
  ```ts
  export interface DistrictMeta { id: string; name: string; setting: string; moodClock: string; sky: { top: string; horizon: string; glow: string } }
  export interface DistrictFolder {
    meta: DistrictMeta; params: DistrictParams; atmosphere: unknown;
    locations: LocationDef[]; slots: SlotDef[]; clocks: ClockDef[]; drives: DriveDef[];
    flags: Record<string, string>; speakers: Record<string, SpeakerDef>;
    barks: { archetypes: string[]; barks: Bark[] };
    interiors: InteriorDef[]; dialogue: DialogueGraph[];
  }
  export interface DistrictContent { meta: DistrictMeta; params: DistrictParams; keyframes: readonly Keyframe[];
    locations: readonly LocationDef[]; slots: readonly SlotDef[]; clocks: readonly ClockDef[]; drives: readonly DriveDef[];
    plotRequests: readonly PlotRequest[]; barks: { archetypes: readonly string[]; barks: readonly Bark[] } }
  export interface MergedContent { districts: DistrictContent[]; simContent: SimContent; locations: LocationDef[];
    interiors: Map<string, InteriorDef>; dialogue: Map<string, DialogueGraph>; flags: Record<string, string>; speakers: Record<string, SpeakerDef> }
  export function mergeDistricts(folders: readonly DistrictFolder[], shared: { speakers: Record<string, SpeakerDef> }): MergedContent
  ```
  - `mergeDistricts` sorts districts by `meta.id`.
  - It throws one error listing every duplicate id across districts. Kinds checked: flag, speaker (shared ones included), clock, drive, slot, location, interior, dialogue.
  - It parses each atmosphere with `parseAtmosphere`.
- Produces, in `src/content/index.ts`:
  - `BALANCE`, `SIM_CONTENT`, `LOCATIONS`, `INTERIORS`, `DIALOGUE`, `FLAGS`, `SPEAKERS`, `DISTRICTS` (all merged).
  - `HOME_DISTRICT = 'district-01'`.
  - `districtById(id: string): DistrictContent` and `districtOfLocation(locationId: string): DistrictContent`. Both throw on an unknown id.
  - Folders are found with `import.meta.glob('./district-*/index.ts', { eager: true, import: 'FOLDER' })`.
- `district-01/index.ts` exports `FOLDER: DistrictFolder` and nothing else.
- `meta.json` for District 01:
  - `"id": "district-01"`, `"name": "District 01 · Lantern Sump"`, `"moodClock": "heat"`.
  - `"setting"` is the Lantern Sump description from today's `proxy/barks.ts` `SYSTEM_PROMPT`: the drained dry dock and the pumps billed by the liter.
  - `"sky"` takes today's `Sky` uniform colours: `#07070f`, `#231a35`, `#5a2a55`.
- `validateContent(c: RawContent)` gains `RawContent.districts: { folder: string; meta: unknown; spawnPlot: unknown; locations: string[] }[]`. It reports:
  - a meta with an unknown or missing field;
  - `meta.id` ≠ folder name;
  - a `sky` colour that isn't `#rrggbb`;
  - an undeclared `moodClock`;
  - a `spawnPlot` that isn't one of that district's locations, or that has an interior;
  - a duplicate id across districts (same kinds as `mergeDistricts`; flags and speakers are compared across folders, since records hide duplicates).
- `loadRawContent(root: string)` reads `shared/speakers.json` and every `district-*` folder under `root`, concatenating lists and recording duplicates. `contentPlugin(root)` takes `src/content`.

- [ ] **Step 1: Write the failing tests**
  - `tests/content/merge.test.ts`:
    - `merges two folders into one sim namespace`: slots, clocks, drives and locations from both appear in `simContent`, and `districts` are ordered by id.
    - `rejects a flag declared in two districts`: expect a throw matching `/duplicate flag "met-x"/`.
    - `rejects a location id reused across districts`: `/duplicate location "a"/`.
    - `rejects a district speaker that shadows a shared one`: `/duplicate speaker "narrator"/`.
    - `keeps each district's own locations and plot requests`: `districts[1].plotRequests` equals `[{ id, kind }]` built from its own `locations` only.
  - `tests/content/validate.test.ts`, under `describe('district meta')`:
    - `reports a spawnPlot outside the district`.
    - `reports a spawnPlot with an interior`.
    - `reports an undeclared moodClock`.
    - `reports a meta id that doesn't match its folder`.
    - `reports a bad sky colour`.
  - `shipped content validates clean through the build plugin loader` now calls `contentErrors(resolve(__dirname, '../../src/content'))` and expects `[]`.

- [ ] **Step 2: Run them**
  - Run: `npx vitest run tests/content/merge.test.ts tests/content/validate.test.ts`
  - Expected: FAIL. `merge.ts` doesn't exist, and the meta checks report nothing.

- [ ] **Step 3: Implement**
  - Implement `merge.ts`, `index.ts` and the folder export, then the `validate.ts` and plugin changes.
  - `vite.config.ts`: `contentPlugin(resolve(import.meta.dirname, 'src/content'))`.

- [ ] **Step 4: Repoint imports**
  - `src/game/Game.ts`, `src/debug/districtPreview.ts` and these tests import from `src/content` (index) or `src/content/shared/balance.json`: `tests/art/portraits.test.ts`, `tests/content/content.test.ts`, `tests/content/interiors.test.ts`, `tests/narrative/sanitize.test.ts`, `tests/sim/balance.test.ts`, `tests/sim/DicePool.test.ts`, `tests/sim/headless.test.ts`, `tests/sim/Resources.test.ts`, `tests/sim/Sim.test.ts`, `tests/ui/viewModels.test.ts`, `tests/world/DistrictGen.test.ts`.
  - `Game` keeps using District 01 through `districtById(HOME_DISTRICT)` for now: its `params`, `plotRequests`, `locations` and `barks`.
  - Count assertions in `content.test.ts` and `interiors.test.ts` ("12 locations", "6 clocks", "3 drives", "≥ 3,800 words") are scoped to District 01:
    - locations, slots, clocks and drives come from `districtById('district-01')`;
    - the word count comes from `dialogueWordCounts` over `src/content/district-01/dialogue`.
  - Ruling (from the spec): "Tests that import `district-01` directly may be updated."

- [ ] **Step 5: Run the suite and build**
  - Run: `npm test` then `npm run build`
  - Expected: all green; the build's content validation passes. Nothing visible changes.

- [ ] **Step 6: Leave uncommitted.** Ledger line.

---

### Task 2: Per-district look

**Files:**
- Modify: `src/game/TimeOfDay.ts`, `src/game/Game.ts`
- Test: `tests/game/TimeOfDay.test.ts`

**Interfaces:**
- Consumes: `DistrictContent.keyframes` and `DistrictMeta.sky` from Task 1.
- Produces:
  - `gradeForHour(hour: number, keyframes: readonly Keyframe[]): GradeParams`
  - `ambientForHour(hour: number, keyframes: readonly Keyframe[]): { sky: THREE.Color; ground: THREE.Color }`
  - The module-level `KEYFRAMES` constant and the `district-01/atmosphere.json` import are removed. `parseAtmosphere` is unchanged.
- `Game` keeps a `keyframes` field. It sets it, along with the exterior `Sky` uniforms `uSkyTop`, `uSkyHorizon` and `uSkyGlow` from `meta.sky`, whenever a district loads. The rooftop `roofSky` keeps its own colours.

- [ ] **Step 1: Failing test**
  - `TimeOfDay.test.ts`: `takes its keyframes from the district passed in`.
  - Two keyframe sets that differ only in the 20:00 `grade.exposure` give different `gradeForHour(20, …).exposure`.
  - Existing tests pass `parseAtmosphere(atmosphere)`.
- [ ] **Step 2: Run** `npx vitest run tests/game/TimeOfDay.test.ts`. Expected: FAIL, because the second argument is ignored.
- [ ] **Step 3: Implement** the parameter, then thread it through `Game.applyHour`.
- [ ] **Step 4: Run** `npm test`, `npm run build`. Expected: green.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 3: Save v2

**Files:**
- Modify: `src/core/SaveGame.ts`, `src/game/Game.ts`, `src/ui/screens.ts` (type name only)
- Test: `tests/core/SaveGame.test.ts`

**Interfaces:**
- Produces: `SAVE_VERSION = 2` and `SaveV2`, which is `SaveV1`'s fields plus `version: 2` and `district: string`. The `SaveV1` type is renamed `SaveV2` everywhere. `LoadResult` carries `SaveV2`.
- `MIGRATIONS[1] = (s) => ({ ...s, version: 2, district: 'district-01' })`.
- `problems()` adds `need(typeof s.district === 'string', 'district')`.
- `Game.snapshotSave()` writes `district: this.districtId`. The field is added in Task 6; until then it writes `HOME_DISTRICT`.
- `Game.restore` checks the id with `districtById(save.district)`, which throws on an unknown id. The title screen's existing `restoreFailedModel` path catches it.

- [ ] **Step 1: Failing tests**
  - `migrates a v1 save to v2 in District 01`: a stored v1 save loads `ok`, with `save.version === 2` and `save.district === 'district-01'`.
  - `rejects a v2 save with no district`: error matches `/bad district/`.
  - `round-trips a v2 save in District 03`.
- [ ] **Step 2: Run** `npx vitest run tests/core/SaveGame.test.ts`. Expected: the v1 test FAILS with "unsupported save version 1" once the version is bumped. Bump the version first, then watch it fail.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`, `npm run build`. Expected: green.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 4: Map model and district buttons

**Files:**
- Modify: `src/ui/screens.ts`, `src/ui/MapView.ts`, `src/ui/theme.css`, `src/game/Game.ts`
- Test: `tests/ui/screens.test.ts`, `tests/ui/minimap.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface MapModel {
    districts: { id: string; name: string; current: boolean }[];
    places: { id: string; name: string; key: string | null; here: boolean }[];
  }
  export function mapModel(districts: readonly { id: string; name: string }[], current: string,
    locations: readonly LocationDef[], discovered: ReadonlySet<string>, here: string | null): MapModel
  ```
  - `locations` is the current district's locations only.
  - `places` keeps only discovered ids found in `locations`, so a discovered id from another district is skipped. A discovered id found in no district still throws, as today.
  - `OTHER_DISTRICTS` and the `open` field are removed.
- `MapView.open(m, mini, image, on: { place(id: string): void; district(id: string): void })`.
  - The current district renders as a `div.district.current`.
  - Every other district renders as `button.district` and calls `on.district(id)` after closing the panel.
  - The "not in this build" text and the `.closed` style go.
- `Game.openMap` passes `DISTRICTS.map(d => d.meta)`, the current district's id and its locations. Its mini-map also uses only the current district's locations. `on.district` is wired to a stub that toasts "Travel arrives in Task 6" until Task 6 replaces it.

- [ ] **Step 1: Failing tests** (`screens.test.ts`)
  - `lists every district and marks the current one`.
  - `lists only the current district's discovered places, keyed 1–9 within it`: a discovered District 02 id is absent and the keys start at 1.
  - `still throws for a discovered id no district has`.
  - In `minimap.test.ts`: `marks only the locations it is given`. This pins the existing contract the caller now relies on.
- [ ] **Step 2: Run** `npx vitest run tests/ui/screens.test.ts tests/ui/minimap.test.ts`. Expected: FAIL on the new signature.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`, `npm run build`. Expected: green.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 5: Barks per district

**Files:**
- Modify: `src/narrative/barks.ts`, `src/narrative/LLMClient.ts`, `src/narrative/Ambient.ts`, `proxy/barks.ts`, `src/game/Game.ts`
- Test: `tests/narrative/Ambient.test.ts`, `tests/narrative/LLMClient.test.ts`, `tests/proxy/barks.test.ts`

**Interfaces:**
- `BarkRequest` gains `setting: string`.
  - `LLMClient` sends it.
  - The proxy's `validateRequest` accepts it as a string of 1–300 characters and rejects anything else with `"setting" must be 1–300 characters`.
  - `SYSTEM_PROMPT` becomes city-wide: "…NIGHTSHIFT, set in a drowned, rain-soaked city…". The Sump-specific nouns move into District 01's `meta.setting`.
  - `buildPrompt` adds the line `Where: ${req.setting}`.
- `AmbientPool` constructor gains `setting: string` as its last parameter and puts it in every request.
- `moodForClock(value: number, segments: number): Mood` replaces `moodForHeat`. With `f = value / segments`: `f <= 0` → quiet, `f < 0.5` → restless, `f < 0.75` → tense, otherwise grim. For heat (4 segments) this gives exactly today's mapping.
- New `class BarkSwitch implements BarkSupply` in `Ambient.ts`. It has `use(pool: AmbientPool): void` and a `take(archetype)` that delegates. It throws if `take` is called before `use`. `BarkDirector` is built once on a `BarkSwitch`.
- `Game` keeps `Map<string, AmbientPool>`, one per district, built lazily with that district's `barks` and `meta.setting`, all sharing the one `LLMClient` (which holds the cap of 8).
  - On first entry to a district: `pool.loadDistrict(moodForClock(clock.value, clock.segments), hour)` using `meta.moodClock`.
  - Re-entry makes no request.
  - `onCycle` goes to the current district's pool only.
- Ruling: every district uses the same 8 archetypes (`ARCHETYPES`), written in local flavour. Pedestrians keep their look-to-archetype map. This avoids changing the proxy's vocabulary. Each district's `barks.json` must cover all 8 (Tasks 7–9 tests).

- [ ] **Step 1: Failing tests**
  - Ambient:
    - `sends the district setting with the request`.
    - `moodForClock matches the heat mapping at 4 segments and scales to 6`: 0→quiet, 2→restless, 3→tense, 5→grim at 6 segments.
    - `BarkSwitch takes from the pool in use and throws with none`.
    - `four district pools on one client never exceed the session cap`: a counting fake source behind a real `LLMClient` with `sessionCap: 8`; load 4 pools and drive refills over 40 cycles; requests made ≤ 8.
  - Proxy:
    - `accepts a request with a setting`.
    - `rejects a missing or 301-character setting`.
    - `puts the setting in the prompt`.
- [ ] **Step 2: Run** `npx vitest run tests/narrative tests/proxy`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm test`, `npm run build`. Expected: green.
- [ ] **Step 5: Leave uncommitted.**

---

### Task 6: Travel between districts, with a placeholder District 02

**Files:**
- Modify: `src/game/SceneManager.ts`, `src/game/Game.ts`
- Create: `src/content/district-02/`, with `index.ts`, `meta.json`, `district.json`, `atmosphere.json`, `locations.json`, `slots.json`, `clocks.json` (`[]`), `drives.json` (`[]`), `flags.json` (`{}`), `speakers.json` (`{}`), `barks.json`, and empty `interiors/` and `dialogue/` folders, each holding a `.gitkeep`
- Test: `tests/game/SceneManager.test.ts` (new), `tests/world/DistrictGen.test.ts`

**Interfaces:**
- `SceneManager.switchDistrict(arrive: () => { pos: Vec2; facing: Facing }): void`. When not busy it fades out, then at the black frame:
  1. sets `current = 'exterior'`;
  2. clears `returnPlot`;
  3. calls `arrive()` exactly once;
  4. teleports the player to its result;
  5. calls `onSwitch('exterior')`;
  6. fades in.

  It is ignored while busy, like every other request. `Pending` becomes `{ to; pos?: Vec2; facing?: Facing; arrive?: () => {…} }`.
- `Game`:
  - `district`, `view`, `crowd` and `streetTargets` become mutable. New fields: `districtId: string` and `content: DistrictContent`.
  - `private loadDistrict(id: string): void`:
    1. disposes the old `view` and removes it from `exterior`;
    2. disposes cached interiors and clears `interiors` and `roomTargets`;
    3. runs `generateDistrict(params.seed, params, plotRequests)`, then builds the new `DistrictView`, `Crowd` (reusing the pedestrian sprite handles) and `streetTargets` (from its plots and this district's `locations`);
    4. applies the sky and keyframes (Task 2) and switches the bark pool (Task 5).
    It does not move the player.
  - `private arrival(): { pos: Vec2; facing: Facing }` returns `exitPosition(plot named params.spawnPlot, cam)`. A missing plot throws. A new game also starts here, which replaces `district.spawn`.
  - `private travelToDistrict(id)` returns early for the current id. Otherwise it calls `scenes.switchDistrict(() => { this.loadDistrict(id); return this.arrival(); })`.
  - The mini-map image cache becomes `Map<string, Uint8ClampedArray>`, keyed by district id.
  - The constructor calls `loadDistrict(loaded.ok ? loaded.save.district : HOME_DISTRICT)` before restoring. `snapshotSave` writes `districtId`.
- Placeholder District 02, built on Task 7's real ids so nothing is deleted later:
  - `meta.json`: `id "district-02"`, `name "District 02 · Cold Market"`, `moodClock "heat"`. Task 7 changes it to `"inspection"`.
  - `district.json`: seed 211, `spawnPlot "fish-auction"`, with params copied from District 01 to start.
  - One location, `fish-auction` (door, no interior), with one slot, `auction-runner` (numbers in Task 7).
  - `barks.json` holds the 8 archetypes with one placeholder line each. Task 7 replaces the text.

- [ ] **Step 1: Failing tests**
  - `SceneManager.test.ts`, using a fake `Teleportable` and a real `IsoCamera`:
    - `switchDistrict calls arrive once at the black frame and teleports there`.
    - `switchDistrict from inside an interior lands on the street with no return plot`.
    - `ignores switchDistrict while a fade is running`.
  - `DistrictGen.test.ts`:
    - `every district generates every plot it requests with the arrival plot reachable`: for each of `DISTRICTS`, every `plotRequests` id is in `plots`, and `nav.isWalkable(spawn.x, spawn.z)` is true.
    - `generates each district in under 400 ms`: reports the time and asserts against a 400 ms bound measured over the median of 3 runs.
- [ ] **Step 2: Run** `npx vitest run tests/game/SceneManager.test.ts tests/world/DistrictGen.test.ts`. Expected: FAIL, because `switchDistrict` doesn't exist and District 02 isn't there yet.
- [ ] **Step 3: Implement** `SceneManager`, then the placeholder folder, then `Game`.
- [ ] **Step 4: Run** `npm test`, `npm run build`. Expected: green.
- [ ] **Step 5: Browser check.** `preview_start`, then `?newgame`.
  - **Map:** press M; District 02 is a button. Click it. It fades, and the player stands outside the auction door. M again shows District 02 as current, a one-marker mini-map, and an empty places list.
  - **Return:** travel back to District 01 and arrive outside the Vent.
  - **Reload right after arriving** (Review Focus 1): same district and position.
  - **Timing:** `performance.now()` around a travel is under about 1 s, and `window.__bench.measureFrameCost()` after travel is within the M9 budget.
  - **Console:** no errors.
  - Take a screenshot of each district.
- [ ] **Step 6: Leave uncommitted.**

---

### Task 7: District 02 · Cold Market, end to end

**Files:**
- Modify: everything under `src/content/district-02/`
- Create: `src/content/district-02/interiors/cold-store.json`; `dialogue/marrow.json`, `dialogue/inspection-arrives.json`, `dialogue/marrow-stocked.json`
- Modify: `src/art/characters.ts` (Marrow's look); `src/content/district-01/slots.json`, `locations.json` and `dialogue/kudo.json` (payoff); `CONTENT.md`
- Test: `tests/content/districts.test.ts` (new), `tests/sim/balance.test.ts`, `tests/art/portraits.test.ts` (now over the merged `SPEAKERS`)

**Content pinned here** (the spec left these to the builder):
- **Meta:**
  - `moodClock "inspection"`.
  - `setting`: a dense refrigerated market under a cold-storage tower, with blue-white light, frost and steam.
  - `sky`: cold blues, the builder's pick.
- **`district.json`:** seed 211, `spawnPlot "fish-auction"`. Dense: `lotMin 5`, `lotMax 9`, `frontHeight [6, 22]`, `alleyChance 0.5`, `steamChance 0.04`, `puddleChance 0.08`. The builder tunes the rest.
- **`atmosphere.json`:** a colder grade with more fog than District 01, same keyframe hours. The builder tunes values.
- **Speaker:** `marrow` (`{ "name": "Marrow", "portrait": "marrow" }`), with a look in `CHARACTERS`: apron, cold-blue trim, a cap or hood.
- **Flags:** `met-marrow` ("met Marrow"), `marrow-supplying` ("Marrow's ice going to Kudo"), `inspected` ("the inspection came").
- **Clocks:**
  - `cooler`: "Cooler bank repaired", 8 segments, onFill `marrow-stocked`.
  - `inspection`: "Inspection", 6 segments, onFill `inspection-arrives`.
- **Drive `keep-cold`:** label "Keep It Cold", clocks `[cooler, inspection]`, `unlockIf {flag met-marrow}`, `completeWhen {clock cooler, min 8}`.
- **Locations (6)**, as id / name / plot / interior / speaker / dialogue / slots:

  | id | name | plot | interior | speaker / dialogue | slots |
  |---|---|---|---|---|---|
  | `marrow-stall` | Marrow's Ice Bank | stall | — | marrow / marrow | `marrow-ice`, `marrow-coils` |
  | `cold-tower` | Cold Storage 9 | door | `cold-store` | — | `tower-salvage` |
  | `fish-auction` | The Dawn Auction | door | — | — | `auction-runner`, `auction-stamps` |
  | `steam-row` | Steam Row Baths | door | — | — | `baths-shift` |
  | `frost-shrine` | The Frost Shrine | kiosk | — | — | `frost-tend` |
  | `health-kiosk` | Health Office Kiosk | kiosk | — | — | `kiosk-appeal` |

- **Slots**, as risk, unlock, and positive / neutral / negative effects. Text follows CONTENT.md's register.
  - `marrow-ice`: safe, none. `cred 2, cooler:+1` / `cooler:+1` / `energy -1`.
  - `marrow-coils`: standard, `met-marrow`. `cooler:+2` / `cooler:+1` / `inspection:+1`.
  - `tower-salvage`: dangerous, `met-marrow`. `cooler:+2, cred 4` / `cooler:+1` / `condition -12, inspection:+1`.
  - `auction-runner`: standard, none. `cred 5` / `cred 3` / `condition -5, cred 1`.
  - `auction-stamps`: standard, `met-marrow`. `inspection:-2` / `inspection:-1` / `inspection:+1`.
  - `baths-shift`: safe, none, `usesPerCycle 2`. `cred 2, energy 1` / `cred 2` / `cred 1`.
  - `frost-tend`: safe, none. `condition 3` / `energy 1` / `energy -1`.
  - `kiosk-appeal`: dangerous, `met-marrow`. `inspection:-2, cred 2` / `inspection:-1` / `condition -10`.
- **Interior `cold-store`:** about 12×9 m, an existing floor and walls, an anchor for `cold-tower`, and lights in the district's blue-white.
- **Dialogue:**
  - `marrow` (about 800 words). Its start node is `once`, `else: hub`, with `onEnter {flags: [met-marrow]}`. It introduces the freezer bank, the inspection and why Marrow stays, and the hub varies with `cooler`.
  - `inspection-arrives` (about 80 words): `onEnter {cred: -6, clock: "cooler:-1", flags: [inspected]}`. The thread carries on.
  - `marrow-stocked` (about 120 words): `onEnter {flags: [marrow-supplying]}`, where Marrow says the ice goes to Kudo now.
- **Barks:** 32 lines, 4 for each of the 8 archetypes, in Cold Market flavour.
- **Payoff, in District 01 content:**
  - Slot `kudo-ice` at `kudo-stand`: safe, `unlockIf {flag marrow-supplying}`, `usesPerCycle 1`. `energy 2, cred 2` / `energy 1, cred 2` / `cred 1`. It is added to the location's `slots`.
  - Kudo gets one `once` choice in each of `hub-warm`, `hub-mid` and `hub-cold`, with `requires {flag marrow-supplying}`, leading to node `marrow-ice` (one Kudo line, about 40 words).
- **CONTENT.md:** a "District 02 · Cold Market" section with cast, drive map and locations and slots tables in District 01's format, plus the `kudo-ice` row in District 01's table.

- [ ] **Step 1: Failing tests**
  - `tests/content/districts.test.ts`, written over `DISTRICTS` so Tasks 8 and 9 only add data:
    - `each new district has 5–7 locations, 1–2 interiors, one drive and one named speaker`.
    - `each district's barks cover all 8 archetypes`.
    - `each new district carries at least 900 words of dialogue` (`dialogueWordCounts` over its folder).
    - `every drive clock in a new district is advanced by at least one of its slots`.
    - For each new district's drive, with 200 seeds: `a focused player completes <drive> in a median of 3–5 shifts`. Policy: preset the met-flag, put dice on that drive's slots first and other open slots after, and eat Kudo's bowl at energy ≤ 1. The cycle is counted from the first roll.
    - `the inspection filling costs cred and a cooler segment and leaves the thread completable`: sim plus applying the event's `onEnter`; `keep-cold` still completes afterwards.
  - `tests/sim/Sim.test.ts`:
    - `kudo-ice is locked until marrow-supplying and stays open after`.
    - `a payoff job into a full clock pays and leaves the clock full`.
  - `tests/sim/balance.test.ts`: a new policy, `roams`. Dice go to the Counter's slots, then to every open slot outside District 01 (in district order), then to the Sump's others. Each new district's met-flag is set as its speaker's first line would set it. The same three band assertions run for `roams` as for `sensible`.
- [ ] **Step 2: Run** `npx vitest run tests/content tests/sim`. Expected: FAIL on the missing content.
- [ ] **Step 3: Write** the look, art and data; then the dialogue; then the payoff and CONTENT.md.
- [ ] **Step 4: Run** `npm test`, `npm run build`, `npm run wordcount`.
  - Expected: green; District 02 has ≥ 900 words; every band holds for `sensible`, `roams` and `starving`.
  - If the focused median falls outside 3–5, tune `cooler`'s segments (7–9). Ledger it as a ruling.
- [ ] **Step 5: Browser check.**
  - Travel to Cold Market and walk it; it looks different from the Sump.
  - Talk to Marrow; `keep-cold` appears on the HUD.
  - Enter Cold Storage 9 and reload inside.
  - Set `cooler` to 7 via `window.__game`, roll and work `marrow-coils`. `marrow-stocked` plays.
  - Travel home; `kudo-ice` is open at the Counter, and Kudo's line is offered once.
  - Fill `inspection` while in the Sump (Review Focus 3): its event plays there.
  - Screenshot.
- [ ] **Step 6: Leave uncommitted.**

---

### Task 8: District 03 · The Spines

The same steps and shape as Task 7, with only data changing. The `districts.test.ts` loops pick it up, and the focused-median test gains `going-up`.

- **Meta:** `moodClock "heat"`; `setting`: tall, narrow towers, deep alleys, green neon, long elevator queues.
- **`district.json`:** seed 307, `spawnPlot "stair-couriers"`. Tall and narrow: `lotMin 4`, `lotMax 8`, `frontHeight [18, 46]`, `alleyChance 0.6`, `plazaChance 0.03`.
- **Speaker:** `sel` ("Sel"), lift-tech look: hard hat or headband, tool vest, green trim.
- **Flags:** `met-sel`, `sel-patched` ("Sel's firmware patch").
- **Clock:** `lift-access`: "Lifts back in service", 8 segments, onFill `lifts-running`.
- **Drive `going-up`:** "Going Up", `[lift-access]`, `unlockIf {flag met-sel}`, `completeWhen {clock lift-access, min 8}`.
- **Locations:**

  | id | name | plot | interior | speaker / dialogue | slots |
  |---|---|---|---|---|---|
  | `lift-hall` | Tower 4 Lift Hall | door | `lift-hall` | sel / sel | `sel-relay`, `lift-shaft` |
  | `rating-office` | Tenancy Rating Office | door | — | — | `rating-appeal` |
  | `noodle-stack` | The Noodle Stack | stall | — | — | `stack-wash`; shop `cup-noodles` 3 cred → `energy 1` |
  | `stair-couriers` | Stairwell Couriers | kiosk | — | — | `stair-run` |
  | `sky-garden` | The Hanging Garden | door | `sky-garden` (open) | — | `garden-sit` |
  | `antenna-bar` | Antenna Bar | door | — | — | `bar-repair` |

- **Slots:**
  - `sel-relay`: standard, `met-sel`. `lift-access:+2` / `lift-access:+1` / `condition -5`.
  - `lift-shaft`: dangerous, `met-sel`. `lift-access:+3` / `lift-access:+1` / `condition -12`.
  - `rating-appeal`: standard, `met-sel`. `lift-access:+1, cred 2` / `lift-access:+1` / `energy -1`.
  - `stack-wash`: safe, none. `cred 3` / `cred 2` / `energy -1`.
  - `stair-run`: standard, none. `cred 5` / `cred 3` / `condition -5, cred 1`.
  - `garden-sit`: safe, none. `condition 2, energy 1` / `energy 1` / `energy -1`.
  - `bar-repair`: dangerous, none. `cred 8` / `cred 3` / `condition -10`.
- **Interiors:** `lift-hall`, with Sel as an NPC and an anchor for `lift-hall`, and `sky-garden` (`open: true`, anchor `sky-garden`).
- **Dialogue:**
  - `sel` (about 850 words): the start sets `met-sel`, and the hub varies with `lift-access`.
  - `lifts-running` (about 150 words): `onEnter {flags: [sel-patched]}`, where Sel patches your firmware.
- **Barks:** 32, in Spines flavour.
- **Payoff:**
  - Slot `vent-lowpower` at `the-vent`, "Low-power cycle": safe, `unlockIf {flag sel-patched}`, `usesPerCycle 1`. `energy 3` / `energy 2` / `energy 1`.
  - No Sump dialogue changes (the spec names only Kudo and Oye).
- **Tests added:**
  - In `Sim.test.ts`: `vent-lowpower is locked until sel-patched`.
  - Over `starving` in `balance.test.ts`: `vent-lowpower never opens for a player who skips the Spines`. This guards the starvation band.
- **Browser check:**
  - Travel, talk to Sel inside the lift hall, and **reload inside the lift hall** (Review Focus 2).
  - Fill `lift-access`; then `vent-lowpower` is open at the Vent.
  - Screenshot.

---

### Task 9: District 04 · Saltworks

Same shape as Task 7.

- **Meta:** `moodClock "heat"`; `setting`: low industrial sheds and evaporation pans at the sea wall, with orange sodium lamps and heavy fog, owned by Sump Water Holdings.
- **`district.json`:** seed 401, `spawnPlot "sea-wall"`. Low and wide: `lotMin 10`, `lotMax 18`, `frontHeight [4, 11]`, `plazaChance 0.15`, `alleyChance 0.2`, `lampSpacing 14`.
- **Speaker:** `tide` ("Tide"), shift-lead look: hard hat and raincoat, sodium-orange trim.
- **Flags:** `met-tide`, `tide-shipped` ("Tide's parts sent to Pump Station 7"), `parts-fitted` ("fitted Tide's parts").
- **Clock:** `parts`: "Parts set aside", 6 segments, onFill `parts-shipped`.
- **Drive `brine`:** "Brine", `[parts]`, `unlockIf {flag met-tide}`, `completeWhen {clock parts, min 6}`.
- **Locations:**

  | id | name | plot | interior | speaker / dialogue | slots |
  |---|---|---|---|---|---|
  | `desal-plant` | Desalination Plant 2 | door | `desal-floor` | tide / tide | `plant-shift`, `plant-skim` |
  | `evap-pans` | The Pans | stall | — | — | `pans-rake` |
  | `gate-canteen` | Canteen at Gate 3 | stall | — | — | `canteen-ladle`; shop `brine-soup` 4 cred → `energy 2` |
  | `sea-wall` | The Sea Wall | kiosk | — | — | `wall-watch` |
  | `holdings-yard` | Sump Water Holdings Yard | door | — | — | `yard-lift` |
  | `fog-chapel` | Fog Chapel | door | — | — | `chapel-bell` |

- **Slots:**
  - `plant-shift`: standard, `met-tide`. `parts:+2, cred 2` / `parts:+1` / `condition -6`.
  - `plant-skim`: dangerous, `met-tide`. `parts:+2, cred 4` / `parts:+1` / `condition -12, parts:-1`.
  - `yard-lift`: dangerous, `met-tide`. `parts:+3` / `parts:+1` / `condition -10, parts:-1`.
  - `pans-rake`: safe, none. `cred 3` / `cred 2` / `energy -1`.
  - `canteen-ladle`: safe, none, `usesPerCycle 2`. `cred 2, energy 1` / `cred 2` / `cred 1`.
  - `wall-watch`: standard, none. `cred 4` / `cred 2` / `condition -6`.
  - `chapel-bell`: safe, none. `condition 3` / `energy 1` / `energy -1`.
- **Interior:** `desal-floor`, with Tide as an NPC and an anchor for `desal-plant`.
- **Dialogue:**
  - `tide` (about 800 words): the start sets `met-tide`. Tide works for the same utility that bills the Sump's pumps.
  - `parts-shipped` (about 120 words): `onEnter {flags: [tide-shipped]}`.
- **Barks:** 32, in Saltworks flavour.
- **Payoff:**
  - Slot `pump-parts` at `pump-station`, "Fit Tide's parts": safe.
    - `unlockIf {all: [{flag tide-shipped}, {flag met-oye}, {not: {flag parts-fitted}}]}`.
    - Every band sets `intakes:+2` and `flags: [parts-fitted]`. Positive adds `cred 2`, neutral adds nothing, negative adds `energy -1`.
    - This is the "usable once" rule: `usesPerCycle` alone can't express once ever.
  - Oye gets one `once` hub choice, `requires {flag tide-shipped}`, leading to node `tide-parts` (one Oye line, about 40 words).
- **Tests added** (`Sim.test.ts`):
  - `pump-parts needs both tide-shipped and met-oye`.
  - `pump-parts works once, ever`: after one use and an `endCycle`, `slotBlock` is still non-null.
  - `pump-parts filling intakes fires station-holds`.
- **Browser check:**
  - Travel, talk to Tide, fill `parts`, travel home.
  - Pump Station 7 offers "Fit Tide's parts" once, and Oye's line shows once.
  - Screenshot each new district for `docs/gates/`.

---

### Task 10: Docs and final checks

**Files:** `README.md` (content paths table: `src/content/index.ts`, `shared/`, `district-0N/`, `meta.json`), `docs/GATES.md` (a "Districts 02–04 (2026-12-17)" section with screenshots), `CONTENT.md` (word totals).

- [ ] **Step 1:** Run `npm test`, `npm run build` and `npm run wordcount`. Expected: green, with the Sump at ≥ 3,800 words and each new district at ≥ 900.
- [ ] **Step 2:** Browser frame-cost check in each district. Expected: within the M9 budget recorded in GATES.md.
- [ ] **Step 3:** Write the docs. Leave uncommitted.

---

## Self-review notes

- **Spec coverage:**
  - Travel UI: Task 4 and Task 6.
  - One body across districts: the merged sim, Task 1.
  - About 6 places, 1–2 interiors and one person per district: Tasks 7–9, with the `districts.test.ts` gates.
  - Payoffs: Tasks 7–9.
  - Threat clocks never lose a thread: the inspection test in Task 7.
  - No gating, and the balance policy: the `roams` policy in Task 7.
  - Save v2: Task 3.
  - Registry: Task 1.
  - Per-district barks and the cap: Task 5.
  - Per-district look: Task 2 plus content.
  - Generation under 400 ms: Task 6 test.
  - Fade about 1 s: Task 6 browser check.
- **Deliberately not done:**
  - Per-district sign text. The sprite atlas is built once and shared; the spec says sign text "can vary", not must.
  - Keyboard shortcuts for district travel. The district rows are focusable buttons.
