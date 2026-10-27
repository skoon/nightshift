/**
 * Entry point.
 *
 * Query flags:
 *   ?bench=cubes  — M0 acceptance: 200 unbatched cubes, budget check must fire
 *   ?bench=m1     — M1 acceptance: 2000 sprites + 300 buildings + full post chain
 *   (no bench)    — the real game: M2 procedural district + M3 character controller
 *   ?seed=N       — district seed
 */

import { BoxGeometry, Color, Mesh, MeshBasicMaterial, PlaneGeometry, Vector3 } from 'three';
import { Loop } from './core/Loop';
import { EventBus } from './core/EventBus';
import * as SaveGame from './core/SaveGame';
import locationsData from './content/district-01/locations.json';
import clocksData from './content/district-01/clocks.json';
import drivesData from './content/district-01/drives.json';
import slotsData from './content/district-01/slots.json';
import kudoDialogue from './content/district-01/dialogue/kudo.json';
import vossDialogue from './content/district-01/dialogue/voss.json';
import signalDialogue from './content/district-01/dialogue/signal.json';
import { DialogueGraph, type DialogueRunAccess } from './narrative/DialogueGraph';
import { validateGraph } from './narrative/DialogueSchema';
import { Sim, type SimContent } from './sim/Sim';
import type { ClockDef, DriveDef, LocationDef, SlotDef } from './sim/types';
import { Atlas, createTileTexture } from './render/Atlas';
import { buildBuildings, type BuildingBox } from './render/BuildingMesh';
import {
  createBuildingMaterial,
  createGroundMaterial,
  createSpriteMaterial,
  type GroundGrid,
} from './render/Materials';
import { Renderer } from './render/Renderer';
import { SpriteBatch } from './render/SpriteBatch';
import {
  buildAtlas,
  drawGroundTile,
  FACADE_TILE,
  makeRng,
  PROP_SIZE,
  type PropKind,
} from './render/art/generate';
import {
  groundTile,
  loadImage,
  loadSheet,
  overlayTileSheet,
  sliceLocationSigns,
  type SheetLayout,
} from './render/art/tiles';
import { PIXELS_PER_METRE } from './render/Camera';
import { NEON } from './render/art/palette';
import tileLayout from './content/tiles/cyberpunk.json';
import { BLOCK, generateDistrict, PITCH, type LocationSeed } from './world/DistrictGen';
import {
  buildInteriorWalls,
  doorPoint,
  entryPoint,
  InteriorBounds,
  InteriorManager,
  INTERIORS,
  type DistrictDoor,
} from './world/Interior';
import { NavGrid } from './world/NavGrid';
import { Player } from './world/Player';
import { scatterProps } from './world/Props';
import { Audio } from './audio/Audio';
import { BarkPool } from './narrative/LLMClient';
import { Ambient, type AmbientNpc } from './narrative/Ambient';
import { timeOfDayForCycle, type NpcArchetype } from './narrative/barks';
import { HUD } from './ui/HUD';
import { CycleView } from './ui/CycleView';
import { SlotView } from './ui/SlotView';
import { DialogueView } from './ui/DialogueView';
import { TitleView } from './ui/TitleView';

const params = new URLSearchParams(location.search);
const bench = params.get('bench') ?? 'game';
const seed = Number(params.get('seed') ?? 1337);
/** `tiles` overlays the tileset sheet over the procedural art (see art/tiles.ts). */
const art = params.get('art') ?? 'proc';

const canvas = document.getElementById('game');
if (!(canvas instanceof HTMLCanvasElement)) throw new Error('missing #game canvas');

const renderer = new Renderer(canvas);

// ── art ─────────────────────────────────────────────────────────────────────
// 2048 under ?art=tiles: the overlay packs its cells alongside the procedural
// ones it replaces rather than freeing them, and Atlas.add throws hard when the
// shelf packer runs out. 2048² × 4 bytes × 2 canvases = 32 MB of the 96 MB
// texture budget, which is still nothing.
const atlas = new Atlas(art === 'tiles' ? 2048 : 1024);
const sheet = art === 'tiles' ? await loadSheet(tileLayout as SheetLayout) : null;
// A missing people sheet falls back to the procedural figures rather than
// refusing to boot.
const people = await Promise.all([loadImage('./art/people.png'), loadImage('./art/people_glow.png')])
  .then(([albedo, glow]) => ({ albedo, glow }))
  .catch((err: unknown) => {
    console.warn('people sheet unavailable, using procedural figures', err);
    return null;
  });
const proceduralIndex = buildAtlas(atlas, seed, 0.3, people);
const index = sheet ? overlayTileSheet(atlas, proceduralIndex, sheet) : proceduralIndex;

const GROUND_TILE_PX = FACADE_TILE * 2;
const groundSource = sheet ? groundTile(sheet) : null;
const locationSignArt = sheet ? sliceLocationSigns(atlas, sheet) : {};

const spriteMaterial = createSpriteMaterial(renderer.uniforms, atlas.texture, atlas.emissiveTexture);
const buildingMaterial = createBuildingMaterial(
  renderer.uniforms,
  atlas.texture,
  atlas.emissiveTexture,
);

// One texture, shared by the street plane and every interior floor: the ground
// shader derives its UV from world position (see createGroundMaterial), so
// Texture.repeat was never being applied and each plane's size is irrelevant.
const groundTexture = createTileTexture(
  groundSource ? groundSource.size : GROUND_TILE_PX,
  groundSource ? groundSource.draw : (a, e) => drawGroundTile(a, e, makeRng(seed ^ 0x9e37)),
);
// World size of tileset art follows the SHEET's pixel density, not the game's.
// A pack authored denser than 16 px/m otherwise renders everything oversized —
// see SheetLayout.pixelsPerMetre. Tiling frequency follows the art's own cell
// size too, so a sheet tile is never resampled to the procedural 96 px / 6 m.
const sheetPPM = sheet?.layout.pixelsPerMetre ?? PIXELS_PER_METRE;
const groundTileWorldM = groundSource
  ? groundSource.size / sheetPPM
  : GROUND_TILE_PX / PIXELS_PER_METRE;

/** `grid` null = an interior floor, which gets no street markings. */
function makeGround(grid: GroundGrid | null) {
  return createGroundMaterial(
    renderer.uniforms,
    groundTexture,
    renderer.reflectionTexture,
    grid,
    groundTileWorldM,
  );
}

function makeFloor(material: ReturnType<typeof makeGround>, width: number, depth: number, x: number, z: number): Mesh {
  const m = new Mesh(new PlaneGeometry(width, depth), material);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0, z);
  m.updateMatrix();
  m.matrixAutoUpdate = false;
  return m;
}

// ── sprites (one InstancedMesh, one draw call for every character/prop/sign) ─
const sprites = new SpriteBatch(spriteMaterial, 2400);
renderer.scene.add(sprites.mesh);

// ── input ───────────────────────────────────────────────────────────────────
const held = new Set<string>();
addEventListener('keydown', (e) => held.add(e.code));
addEventListener('keyup', (e) => held.delete(e.code));

let buildingCount = 0;

if (bench === 'cubes' || bench === 'm1') {
  // ── M0/M1 perf-harness benches, unchanged from the milestones that passed
  // their acceptance gates. Real gameplay lives in the `else` branch below. ──
  const rng = makeRng(seed);

  /** Blocks on a street grid; a fixed layout purely for measuring draw calls
   *  and triangle counts at a known density. */
  function layoutBlocks(count: number): BuildingBox[] {
    const boxes: BuildingBox[] = [];
    const street = 10;
    const block = 13;
    const pitch = block + street;
    const side = Math.max(1, Math.ceil(Math.sqrt(count / 4)));
    const half = Math.floor(side / 2);
    for (let gz = -half; gz < side - half && boxes.length < count; gz++) {
      for (let gx = -half; gx < side - half && boxes.length < count; gx++) {
        if (gx === 0 && gz === 0) continue;
        const bx = gx * pitch;
        const bz = gz * pitch;
        for (let i = 0; i < 4 && boxes.length < count; i++) {
          const ox = (i % 2) * (block / 2) - block / 4;
          const oz = ((i / 2) | 0) * (block / 2) - block / 4;
          const w = 5 + rng() * 2.5;
          const d = 5 + rng() * 2.5;
          boxes.push({
            x: bx + ox + (rng() - 0.5) * 1.5,
            z: bz + oz + (rng() - 0.5) * 1.5,
            width: w,
            depth: d,
            height: 3 * (1 + Math.floor(rng() * 3)) + (rng() < 0.14 ? 3 * (2 + Math.floor(rng() * 4)) : 0),
          });
        }
      }
    }
    return boxes;
  }

  const groundMaterial = makeGround({ pitch: 23, block: 13 });
  renderer.scene.add(makeFloor(groundMaterial, 192, 192, 0, 0));

  const BUILDING_COUNT = bench === 'cubes' ? 40 : 300;
  const boxes = layoutBlocks(BUILDING_COUNT);
  buildingCount = BUILDING_COUNT;
  renderer.scene.add(buildBuildings(boxes, index.facades, index.roofs, buildingMaterial, rng));

  const PROP_KINDS = Object.keys(PROP_SIZE) as PropKind[];

  function populate(target: number): void {
    let placed = 0;
    for (const b of boxes) {
      if (placed >= target * 0.55) break;
      const n = 1 + ((rng() * 3) | 0);
      for (let i = 0; i < n && placed < target * 0.55; i++) {
        const region = index.signs[(rng() * index.signs.length) | 0]!;
        const onZ = rng() < 0.5;
        const y = 2 + rng() * Math.max(1, b.height - 4);
        sprites.add({
          region,
          x: onZ ? b.x + (rng() - 0.5) * b.width * 0.7 : b.x + b.width / 2 + 0.35,
          y,
          z: onZ ? b.z + b.depth / 2 + 0.35 : b.z + (rng() - 0.5) * b.depth * 0.7,
          emissive: 1,
        });
        placed++;
      }
    }
    while (placed < target * 0.85) {
      const kind = PROP_KINDS[(rng() * PROP_KINDS.length) | 0]!;
      const variants = index.props[kind];
      sprites.add({
        region: variants[(rng() * variants.length) | 0]!,
        x: (rng() - 0.5) * 170,
        y: 0,
        z: (rng() - 0.5) * 170,
        emissive: 0.9,
      });
      placed++;
    }
    while (placed < target) {
      const look = index.characters[(rng() * index.characters.length) | 0]!;
      const dir = (rng() * look.length) | 0;
      sprites.add({
        region: look[dir]![0]!,
        x: (rng() - 0.5) * 170,
        y: 0,
        z: (rng() - 0.5) * 170,
        emissive: 1,
      });
      placed++;
    }
  }
  populate(bench === 'cubes' ? 200 : 2000);

  if (bench === 'cubes') {
    const geo = new BoxGeometry(1, 1, 1);
    for (let i = 0; i < 200; i++) {
      const m = new Mesh(geo, new MeshBasicMaterial({ color: 0x44ff88 }));
      m.position.set((rng() - 0.5) * 40, 0.5 + rng() * 3, (rng() - 0.5) * 40);
      renderer.scene.add(m);
    }
    console.warn('[bench] 200 unbatched cubes spawned — FrameBudget should report draw calls > 150');
  }

  const lightSpots = Array.from({ length: 12 }, () => ({
    pos: new Vector3((rng() - 0.5) * 120, 2.5 + rng() * 2, (rng() - 0.5) * 120),
    color: new Color([NEON.magenta, NEON.cyan, NEON.amber, NEON.violet][(rng() * 4) | 0] ?? NEON.cyan),
    phase: rng() * Math.PI * 2,
    rate: 0.6 + rng() * 2.4,
  }));

  const walker = new Vector3(0, 0, 0);
  let t = 0;

  const loop = new Loop(
    (dt) => {
      t += dt;
      const speed = held.has('ShiftLeft') ? 24 : 8;
      const r = renderer.camera.right2D;
      let mx = 0;
      let mz = 0;
      if (held.has('KeyW')) (mx -= -r.y), (mz -= r.x);
      if (held.has('KeyS')) (mx += -r.y), (mz += r.x);
      if (held.has('KeyA')) (mx -= r.x), (mz -= r.y);
      if (held.has('KeyD')) (mx += r.x), (mz += r.y);
      const len = Math.hypot(mx, mz) || 1;
      walker.x += (mx / len) * speed * dt;
      walker.z += (mz / len) * speed * dt;

      renderer.camera.follow(walker.x, 0, walker.z, dt);

      renderer.lighting.clear();
      for (let i = 0; i < lightSpots.length; i++) {
        const l = lightSpots[i]!;
        const flicker = 0.6 + 0.4 * Math.sin(t * l.rate + l.phase) ** 2;
        renderer.lighting.request({
          id: `spot-${i}`,
          position: l.pos,
          color: l.color,
          intensity: 1.6 * flicker,
          range: 14,
          priority: -l.pos.distanceToSquared(renderer.camera.target) / 1000,
        });
      }
    },
    (_alpha, frameMs) => {
      renderer.render(frameMs / 1000, frameMs);
    },
  );
  loop.start();
} else {
  // ── the real game: M2 procedural district + M3 character controller ──────
  const district = generateDistrict(makeRng(seed ^ 0x1d15), locationsData as LocationSeed[]);
  const navGrid = new NavGrid(district.buildings, district.bounds);
  const scatter = scatterProps(makeRng(seed ^ 0x9707), district.buildings, district.bounds);

  const interiorWalls = Object.values(INTERIORS).flatMap(buildInteriorWalls);
  const allBoxes = [...district.buildings, ...interiorWalls];
  buildingCount = allBoxes.length;
  renderer.scene.add(
    buildBuildings(allBoxes, index.facades, index.roofs, buildingMaterial, makeRng(seed ^ 0xfaca)),
  );

  const groundSize = district.bounds.maxX - district.bounds.minX + 20;
  renderer.scene.add(makeFloor(makeGround({ pitch: PITCH, block: BLOCK }), groundSize, groundSize, 0, 0));
  const interiorFloor = makeGround(null);
  for (const def of Object.values(INTERIORS)) {
    renderer.scene.add(makeFloor(interiorFloor, def.width + 1, def.depth + 1, def.originX, def.originZ));
  }

  // Signs and street props (§7 M2): positions come from Props.ts, atlas
  // region choice is render-layer work and stays here.
  const rngSignPick = makeRng(seed ^ 0x5196);
  // Sprite world size normally falls out of the region's pixel size at the
  // game's 16 px/m. Tileset art may be authored denser, so size against the
  // sheet's own density instead — otherwise a 96 px shop sign becomes 6 m wide
  // and dwarfs the building it hangs on.
  const spriteSize = (r: (typeof index.signs)[number]) => ({
    width: r.w / sheetPPM,
    height: r.h / sheetPPM,
  });
  for (const s of scatter.signs) {
    const region = index.signs[Math.floor(rngSignPick() * index.signs.length) % index.signs.length]!;
    sprites.add({ region, x: s.x, y: s.y, z: s.z, emissive: 1, ...spriteSize(region) });
  }
  const rngPropPick = makeRng(seed ^ 0x9707 ^ 0x1);
  for (const p of scatter.props) {
    const variants = index.props[p.kind];
    const region = variants[Math.floor(rngPropPick() * variants.length) % variants.length]!;
    sprites.add({ region, x: p.x, y: 0, z: p.z, emissive: 0.9, ...spriteSize(region) });
  }

  // Ambient crowd — cosmetic only, no AI, no collision. Positions and
  // archetypes are kept so Ambient can ask who is close enough to overhear.
  const ARCHETYPES: readonly NpcArchetype[] = [
    'vendor',
    'courier',
    'addict',
    'enforcer',
    'drifter',
    'fixer',
  ];
  // Clustered around the plots rather than scattered over the whole district:
  // a uniform sprinkle across ~150m put nobody within earshot of anywhere the
  // player has a reason to stand, so the district read as deserted AND the
  // ambient bark layer effectively never fired.
  const rngCrowd = makeRng(seed ^ 0xc70d);
  const crowd: (AmbientNpc & { x: number; z: number })[] = [];
  for (let i = 0; i < 24; i++) {
    const look = index.characters[Math.floor(rngCrowd() * index.characters.length) % index.characters.length]!;
    const dir = Math.floor(rngCrowd() * look.length) % look.length;
    const anchor = district.plots[i % district.plots.length]!;
    const x = anchor.x + (rngCrowd() - 0.5) * 16;
    const z = anchor.z + (rngCrowd() - 0.5) * 16;
    sprites.add({ region: look[dir]![0]!, x, y: 0, z, emissive: 1 });
    crowd.push({ id: `npc-${i}`, archetype: ARCHETYPES[i % ARCHETYPES.length]!, x, z });
  }

  // ── landmark signs (§4.4: no map, so the neon is the wayfinding) ────────
  // Hung over each authored location, which DistrictGen guarantees is clear
  // ground (PLOT_CLEARANCE), so nothing is ever buried inside a building.
  // The Vent Stack is deliberately unsigned — it is not a business, and an
  // unmarked hiding place is the point of it.
  const SIGN_HEIGHT = 3.6; // metres to the sign's bottom edge — above the crowd
  // Half again the size of scattered signage. Props.ts hangs 1–3 signs on
  // every one of ~130 buildings, so a landmark at decoration scale is just
  // more neon in a district made of neon — it has to out-read its neighbours
  // to work as a landmark at all.
  const LANDMARK_SCALE = 1.5;
  const landmarks: { x: number; z: number; colour: number }[] = [];
  for (const loc of locationsData as LocationDef[]) {
    const region = loc.sign ? locationSignArt[loc.sign] : undefined;
    if (!region) continue;
    sprites.add({
      region,
      x: loc.x,
      y: SIGN_HEIGHT,
      z: loc.z,
      emissive: 1,
      width: (region.w / sheetPPM) * LANDMARK_SCALE,
      height: (region.h / sheetPPM) * LANDMARK_SCALE,
    });
    landmarks.push({ x: loc.x, z: loc.z, colour: landmarks.length });
  }

  // ── player ──────────────────────────────────────────────────────────────
  const look = index.characters[0]!;
  const player = new Player(district.spawn.x, district.spawn.z, navGrid);
  const playerHandle = sprites.add({
    region: look[player.dir]![player.frame]!,
    x: player.x,
    y: 0,
    z: player.z,
    emissive: 1,
  });

  const doors: DistrictDoor[] = district.plots.map((p) => ({ id: p.id, x: p.x, z: p.z }));
  const interiors = new InteriorManager();

  renderer.camera.warpTo(player.x, 0, player.z);

  // ── simulation + UI (§7 M5) ─────────────────────────────────────────────
  // sim/ never imports render/ or ui/ (§3) — the dependency only runs this
  // direction: this file wires the headless Sim to the DOM overlay classes
  // and lets EventBus carry every state change back out to them.
  const locations = locationsData as LocationDef[];
  const content: SimContent = {
    slots: slotsData as SlotDef[],
    clocks: clocksData as ClockDef[],
    drives: drivesData as DriveDef[],
  };

  const bus = new EventBus();
  const simSeed = seed ^ 0x51a7;
  const savedGame = SaveGame.load(localStorage);
  let activeSeed = savedGame ? savedGame.seed : simSeed;
  const sim = new Sim(bus, content, activeSeed, savedGame?.run);

  // DialogueGraph's own doc comment calls this "implemented by whoever owns
  // Sim" — that's here. Sim.testRequirement/applyEffects (added for this
  // milestone) are the only points where narrative/ touches run state, and
  // both delegate to the same pure mutators Slots.spendDie uses, so a
  // dialogue effect emits identical events to a slot outcome.
  const dialogueAccess: DialogueRunAccess = {
    test: (req) => sim.testRequirement(req),
    apply: (fx) => sim.applyEffects(fx),
  };
  const dialogueGraph = new DialogueGraph(bus, dialogueAccess);
  for (const raw of [kudoDialogue, vossDialogue, signalDialogue]) {
    const result = validateGraph(raw);
    if (!result.ok) throw new Error(`invalid dialogue content: ${result.errors.join('; ')}`);
    dialogueGraph.register(result.graph);
  }
  if (savedGame) dialogueGraph.restore(savedGame.dialogue);

  const hud = new HUD(bus, sim, content.clocks, content.drives);
  // CycleView owns die selection, SlotView reads it to preview/spend a die —
  // each needs a handle to the other, so slotView's ref is filled in just
  // after construction and read only from callbacks that fire later.
  let slotViewRef: SlotView | undefined;
  const cycleView = new CycleView(bus, sim, doSave, doLoad, () => slotViewRef?.refresh());
  const slotView = new SlotView(
    bus,
    sim,
    content.slots,
    content.clocks,
    content.drives,
    () => cycleView.selectedDieIndex,
  );
  slotViewRef = slotView;
  const dialogueView = new DialogueView(bus, dialogueGraph);
  if (savedGame) dialogueView.refresh();

  // ── ambience: barks (§7 M7) + audio (§7 M8) ─────────────────────────────
  // Both are subscribers, never drivers: the game is fully playable if the
  // LLM endpoint is dead (BarkPool falls back to the static table) and if the
  // AudioContext never starts (no gesture, or no Web Audio at all).
  const barkPool = new BarkPool();
  void barkPool.prime();
  const HEARING_RADIUS = 14; // metres — roughly one screen at this zoom
  const ambient = new Ambient(
    bus,
    barkPool,
    () => crowd.filter((n) => Math.hypot(n.x - player.x, n.z - player.z) <= HEARING_RADIUS),
    () => timeOfDayForCycle(sim.snapshot().cycle),
    makeRng(seed ^ 0xba7c),
  );

  const audio = new Audio(bus, { seed: seed ^ 0xa0d1 });
  // Browsers refuse an AudioContext before a gesture, so the first key or
  // click is what starts it; `start()` is idempotent, and `once` means the
  // listeners unhook themselves.
  for (const ev of ['keydown', 'pointerdown'] as const) {
    addEventListener(ev, () => void audio.start(), { once: true });
  }
  // §7 M8. The colour grade, the visible rain and the audio bed all read the
  // same timeOfDayForCycle() and the same rain figure, so the mix and the
  // picture can never disagree about what time it is or how hard it is raining.
  function applyWeather(cycle: number): void {
    const time = timeOfDayForCycle(cycle);
    const night = time === 'night' ? 1 : 0;
    const rain = 0.35 + night * 0.35;
    audio.setNight(night);
    audio.setRain(rain);
    renderer.setTimeOfDay(time);
    renderer.postFX.setRain(rain);
  }
  applyWeather(sim.snapshot().cycle);
  bus.on('cycle:started', ({ cycle }) => applyWeather(cycle));

  function doSave(): void {
    SaveGame.save(localStorage, activeSeed, sim.snapshot(), dialogueGraph.snapshot());
    bus.emit('toast', { text: 'Run saved.' });
  }

  function doLoad(): void {
    const payload = SaveGame.load(localStorage);
    if (!payload) {
      bus.emit('toast', { text: 'No valid save found.' });
      return;
    }
    activeSeed = payload.seed;
    sim.reseed(payload.seed);
    sim.restore(payload.run);
    dialogueGraph.restore(payload.dialogue);
    slotView.close();
    cycleView.clearSelection();
    hud.refresh();
    cycleView.refresh();
    dialogueView.refresh();
    bus.emit('toast', { text: 'Run loaded.' });
  }

  // Interior locations (kudo-noodle, voss-office, signal-booth) sit on the
  // door-trigger radius itself in district space, so their work slots only
  // make sense once the player is actually inside; every other location's
  // slots are reachable by walking up to it in the district.
  const INTERACT_RADIUS = 2.4;

  const SIGN_LIGHT_COLORS = [NEON.magenta, NEON.cyan, NEON.amber, NEON.violet] as const;

  const doorOnKey = (code: string): void => {
    if (!sim.running) return;
    const inside = interiors.active;
    const loc = inside ? locations.find((l) => l.id === inside.id) : findNearbyLocation();
    if (!loc) return;

    if (code === 'KeyE' && loc.dialogue && !dialogueGraph.isOpen()) {
      dialogueGraph.start(loc.dialogue);
      slotView.close();
    } else if (code === 'KeyF' && !dialogueGraph.isOpen()) {
      slotView.toggle(loc.id, loc.name);
    }
  };

  function findNearbyLocation(): LocationDef | undefined {
    let best: LocationDef | undefined;
    let bestDist = INTERACT_RADIUS;
    for (const loc of locations) {
      if (INTERIORS[loc.id]) continue; // handled via interior entry instead
      const d = Math.hypot(loc.x - player.x, loc.z - player.z);
      if (d <= bestDist) {
        best = loc;
        bestDist = d;
      }
    }
    return best;
  }

  addEventListener('keydown', (e) => {
    if (e.code === 'KeyE' || e.code === 'KeyF') doorOnKey(e.code);
    else if (e.code === 'Escape') slotView.close();
    else if ((e.code === 'Space' || e.code === 'Enter') && dialogueView.isOpen) {
      e.preventDefault();
      dialogueView.handleSkipKey();
    }
  });

  const WALK_SPEED = 3.2; // m/s
  const RUN_SPEED = 6.4;

  let lastPrompt: string | null = null;

  const loop = new Loop(
    (dt) => {
      dialogueView.tick(dt * 1000);
      // Barks are overheard street noise — they keep going while the player
      // reads a slot board, but a modal conversation silences the room.
      if (!dialogueGraph.isOpen()) ambient.update(dt);

      // Dialogue is a modal focus (Citizen-Sleeper-style — talking pauses the
      // world); a finished run freezes movement too, though the HUD's
      // full-screen end overlay already blocks every click.
      const canMove = sim.running && !dialogueGraph.isOpen();
      const speed = held.has('ShiftLeft') ? RUN_SPEED : WALK_SPEED;
      // Screen-relative (§4.4): the camera is locked at 45°, so W is "up-screen".
      const r = renderer.camera.right2D;
      let mx = 0;
      let mz = 0;
      if (canMove) {
        if (held.has('KeyW')) (mx -= -r.y), (mz -= r.x);
        if (held.has('KeyS')) (mx += -r.y), (mz += r.x);
        if (held.has('KeyA')) (mx -= r.x), (mz -= r.y);
        if (held.has('KeyD')) (mx += r.x), (mz += r.y);
      }
      const len = Math.hypot(mx, mz) || 1;
      const dx = mx === 0 && mz === 0 ? 0 : (mx / len) * speed * dt;
      const dz = mx === 0 && mz === 0 ? 0 : (mz / len) * speed * dt;

      player.update(dt, dx, dz);
      sprites.move(playerHandle, player.x, 0, player.z);
      sprites.setRegion(playerHandle, look[player.dir]![player.frame]!);

      renderer.camera.follow(player.x, 0, player.z, dt);

      if (!interiors.active) {
        const entered = interiors.checkEnter(player.x, player.z, doors);
        if (entered) {
          const p = entryPoint(entered);
          player.x = p.x;
          player.z = p.z;
          player.setBounds(new InteriorBounds(entered));
          renderer.camera.warpTo(player.x, 0, player.z);
          const loc = locations.find((l) => l.id === entered.id);
          if (loc?.dialogue && !dialogueGraph.isOpen()) dialogueGraph.start(loc.dialogue);
        }
      } else if (interiors.checkExitTrigger(player.x, player.z)) {
        const back = interiors.exit();
        if (back) {
          player.x = back.x;
          player.z = back.z;
          player.setBounds(navGrid);
          renderer.camera.warpTo(player.x, 0, player.z);
          slotView.close();
        }
      }

      // Bottom-center interaction prompt (HUD.setPrompt already exists for
      // this — reused rather than building a second one).
      let prompt: string | null = null;
      let contextLocationId: string | null = null;
      if (sim.running && !dialogueGraph.isOpen()) {
        const inside = interiors.active;
        const loc = inside ? locations.find((l) => l.id === inside.id) : findNearbyLocation();
        if (loc) {
          contextLocationId = loc.id;
          const actions: string[] = ['F: WORK'];
          if (loc.dialogue) actions.unshift('E: TALK');
          prompt = `${actions.join(' · ')} — ${loc.name}`;
        }
      }
      if (prompt !== lastPrompt) {
        hud.setPrompt(prompt);
        lastPrompt = prompt;
      }
      // The slot board only makes sense for wherever it was opened — walking
      // away (or the district context otherwise changing) closes it rather
      // than leaving a stale location's gating on screen.
      if (slotView.isOpen && slotView.locationId !== contextLocationId) slotView.close();

      renderer.lighting.clear();
      let lit = 0;
      // Landmarks are requested FIRST and with a priority bonus that no
      // scattered sign can reach, so the pool's 8 slots never get spent on
      // decoration while the thing the player is navigating toward sits dark.
      // The glow is what makes a location readable from across a block.
      for (const l of landmarks) {
        // Capped at 5 of the 8: taking all of them left no light on the
        // scattered signage, and — the reason this cap is a number and not a
        // comment — eight overlapping pools of one colour is the flat wash
        // documented below, which a landmark's own colour then can't cut
        // through. Landmarks stay separable by being different colours.
        if (lit >= 5) break;
        const d = Math.hypot(l.x - player.x, l.z - player.z);
        if (d > 30) continue;
        renderer.lighting.request({
          id: `landmark-${lit}`,
          position: new Vector3(l.x, SIGN_HEIGHT + 0.6, l.z),
          color: new Color(SIGN_LIGHT_COLORS[l.colour % SIGN_LIGHT_COLORS.length]!),
          intensity: 1.35,
          range: 8,
          // Beats any scattered sign's -distance, so the thing the player is
          // navigating toward never goes dark to light a prop.
          priority: 1000 - d,
        });
        lit++;
      }
      for (const s of scatter.signs) {
        if (lit >= 8) break;
        if (Math.hypot(s.x - player.x, s.z - player.z) > 16) continue;
        renderer.lighting.request({
          id: `sign-${lit}`,
          position: new Vector3(s.x, s.y, s.z),
          // Cycled, not all cyan: eight identical cyan pools overlapping was
          // one flat teal wash, and it read as a rendering artefact rather
          // than as light coming off individual signs.
          color: new Color(SIGN_LIGHT_COLORS[lit % SIGN_LIGHT_COLORS.length]!),
          intensity: 1.5,
          // 6 m, not 10. The camera only sees ~30 m of world across a 480 px
          // target, so a 10 m radius pool was ~640 screen px — big enough that
          // several merged into a single soft ellipse covering half the street,
          // which is the "large odd elliptical bright region" this was.
          range: 6,
          priority: -Math.hypot(s.x - player.x, s.z - player.z),
        });
        lit++;
      }
    },
    (_alpha, frameMs) => {
      renderer.render(frameMs / 1000, frameMs);
    },
  );
  loop.start();

  // Auto-save at the natural checkpoint the game already has — the end of a
  // cycle — so Load always has something recent without the player having
  // to remember to hit Save.
  bus.on('cycle:ended', () => doSave());

  // Last, so it covers everything above it: the world is already running
  // behind the title screen, which is what lets Continue be a plain dismiss.
  new TitleView(localStorage);

  // Handy for driving the game headlessly from the screenshot/verification harness.
  Object.assign(window, {
    __nightshiftPlayer: {
      pos: () => ({ x: player.x, z: player.z }),
      inside: () => interiors.active?.id ?? null,
      doorOf: (id: string) => {
        const def = INTERIORS[id];
        return def ? doorPoint(def) : null;
      },
      warpTo: (x: number, z: number) => {
        player.x = x;
        player.z = z;
      },
      buildings: () => district.buildings,
      // Forces the §7 M8 grade/rain for a cycle without playing to it — a
      // cycle costs dice and upkeep, so there is otherwise no way to get a
      // screenshot of dusk.
      weather: (cycle: number) => applyWeather(cycle),
    },
  });
}

Object.assign(window, {
  __nightshift: {
    atlasPNG: () => atlas.toDataURL(),
    spriteCount: () => sprites.count,
    buildingCount,
    drawCalls: () => renderer.gl.info.render.calls,
    triangles: () => renderer.gl.info.render.triangles,
  },
});
