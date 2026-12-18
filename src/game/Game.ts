// Wires the slice together: fixed-step loop, input, player, camera follow, the district and its
// interiors. Rendering interpolates the player between sim steps; nothing here owns game rules.
import * as THREE from 'three';
import { buildAtlases, type Atlases } from '../art/buildAtlases';
import { characterFrame, IDLE_FRAMES, WALK_FRAMES } from '../art/characters';
import { BALANCE, DIALOGUE, districtById, DISTRICTS, FLAGS, HOME_DISTRICT, INTERIORS, LOCATIONS, SIM_CONTENT, SPEAKERS, type DistrictContent } from '../content';
import { AmbientPool, BarkSwitch, moodForClock } from '../narrative/Ambient';
import { LLMClient } from '../narrative/LLMClient';
import { BarkDirector, BarkLayer } from '../ui/Barks';
import { Crowd, sidewalkWaypoints, walkerFor } from './Npcs';
import { ambientForHour, copyGrade, gradeForHour, type Keyframe } from './TimeOfDay';
import { weatherForCycle, type Weather } from './Weather';
import { Rain } from '../render/Rain';
import { AudioSystem } from '../audio/AudioSystem';
import { EndView } from '../ui/EndView';
import { MapView } from '../ui/MapView';
import { mapModel } from '../ui/screens';
import { MINIMAP_PX, minimapModel, minimapPixels } from '../ui/minimap';
import type { TitleChoice } from '../ui/TitleView';
import { exitPosition } from '../world/Interior';
import { clearSave, loadGame, saveGame, type SaveV2 } from '../core/SaveGame';
import { DialogueRunner, type DialogueMemory } from '../narrative/DialogueGraph';
import type { Labels } from '../sim/types';
import { DialogueView } from '../ui/DialogueView';
import { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { Rng } from '../core/Rng';
import { Loop } from '../core/Loop';
import { IsoCamera } from '../render/Camera';
import { FrameDriver } from '../render/FrameDriver';
import { fitRect, INTERNAL_H, INTERNAL_W } from '../render/fitRect';
import { LightPool, type PointLight } from '../render/Lighting';
import { defaultGrade, type GradeParams } from '../render/PostFX';
import { Renderer } from '../render/Renderer';
import { shared } from '../render/shaders/common';
import { Sky } from '../render/Sky';
import { SpriteBatch } from '../render/SpriteBatch';
import { generateDistrict, type District } from '../world/DistrictGen';
import { DistrictView } from '../world/DistrictView';
import { buildInterior, DOOR_TRIGGER_M, interiorDoorPoint, type InteriorScene } from '../world/Interior';
import { Sim } from '../sim/Sim';
import { CycleView } from '../ui/CycleView';
import { HUD } from '../ui/HUD';
import { Modals } from '../ui/Modals';
import { SlotView } from '../ui/SlotView';
import { hudModel, makeLabels, promptText } from '../ui/viewModels';
import { facingFromWorldDir, PlayerController, type Facing } from '../world/Player';
import { Input } from './Input';
import { exteriorInteractables, interiorInteractables, nearestInteractable, type Interactable } from './Interaction';
import { SceneManager, type Arrival } from './SceneManager';

const TEXELS_PER_M = 16;
const PEDESTRIAN_COUNT = 20;
const BARK_HEAD_Y_M = 2.3;
/** In-game hours per real second while the grade eases to a new hour (a die moves the clock 2 h). */
const GRADE_EASE_HOURS_PER_S = 1.5;
/** Meters between footstep sounds, walking and running. */
const STRIDE_M = { walk: 0.8, run: 1.15 };
/** Queued like a clock-fill event, so the ending card waits until no panel is open. */
const ENDING_COUNTER = 'ending:counter';
// The bark request is background work that never blocks play, so it may wait longer than the plan's 8 s:
// a 40-bark generation can take that long on its own.
const BARK_TIMEOUT_MS = 30_000;
const INTRO = 'intro';
const CUT_RADIUS_PX = 34;
const CUT_DEPTH_BIAS = 0.004;
const PLAYER_GLOW: Omit<PointLight, 'x' | 'z'> = { y: 1.4, color: 0x38e7ff, radius: 2.2, intensity: 0.5, priority: 3 };

declare global {
  interface Window {
    __game?: Game;
  }
}

export class Game {
  readonly renderer: Renderer;
  readonly cam = new IsoCamera();
  readonly lights = new LightPool(8);
  readonly driver: FrameDriver;
  readonly atlases: Atlases;
  // Set by loadDistrict, which the constructor calls before anything reads them.
  district!: District;
  view!: DistrictView;
  readonly player: PlayerController;
  readonly scenes: SceneManager;
  readonly input = new Input(window);
  readonly bus = new EventBus<GameEvents>();
  readonly sim: Sim;
  private readonly modals: Modals;
  private readonly hud: HUD;
  private readonly slotView: SlotView;
  private readonly cycleView: CycleView;
  private readonly endView: EndView;
  private readonly mapView: MapView;
  /** Each district's mini-map image, drawn on its first map open. */
  private readonly minimapImages = new Map<string, Uint8ClampedArray>();
  private readonly dialogueView: DialogueView;
  private readonly labels: Labels = makeLabels(SIM_CONTENT, FLAGS);
  private readonly memory = new Map<string, DialogueMemory>();
  private readonly discovered = new Set<string>();
  private runner: DialogueRunner | null = null;
  private runSeed: number;
  private saveDue = false;
  private readonly pendingEvents: string[] = [];
  private streetTargets!: Interactable[];
  private readonly roomTargets = new Map<string, Interactable[]>();
  private readonly interiorNames = new Map([...INTERIORS.values()].map((d) => [d.id, d.name]));
  readonly grade: GradeParams = defaultGrade();
  private readonly exterior = new THREE.Scene();
  private readonly interiorScene = new THREE.Scene();
  private readonly interiors = new Map<string, InteriorScene>();
  private readonly roofSky = new Sky(true);
  private readonly sky = new Sky();
  private keyframes: readonly Keyframe[] = [];
  private districtId!: string;
  private content!: DistrictContent;
  private active: THREE.Scene;
  private readonly actors: SpriteBatch;
  private readonly playerHandle: number;
  private readonly shadowHandle: number;
  private crowd!: Crowd;
  private readonly pedHandles: { body: number; shadow: number }[] = [];
  private readonly barkClient: LLMClient;
  /** One pool per district visited, each loaded once per session; all share barkClient's cap of 8. */
  private readonly barkPools = new Map<string, AmbientPool>();
  private readonly barks = new BarkSwitch();
  private readonly barkDirector: BarkDirector;
  private readonly barkLayer: BarkLayer;
  private gradeHour: number;
  private readonly rain = new Rain();
  private readonly audio: AudioSystem;
  private strideM = 0;
  private weather: Weather;
  private targetHour: number;
  private readonly loop: Loop;
  private lastRenderMs: number | null = null;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, opts: TitleChoice) {
    this.renderer = new Renderer(canvas);
    const resize = (): void => this.renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
    resize();
    window.addEventListener('resize', resize);
    this.driver = new FrameDriver(this.renderer, this.lights, ui);
    this.atlases = buildAtlases();
    this.exterior.add(this.sky.mesh);
    const fresh = opts.fresh;
    const loaded = fresh ? ({ ok: false, error: 'none' } as const) : loadGame();
    this.runSeed = loaded.ok ? loaded.save.seed : (crypto.getRandomValues(new Uint32Array(1))[0] as number);
    this.sim = loaded.ok ? Sim.restore(SIM_CONTENT, BALANCE, loaded.save.sim, this.bus) : new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed(this.runSeed), this.bus);
    this.barkClient = new LLMClient({ endpoint: '/api/barks', fetch: (i, init) => fetch(i, init), timeoutMs: BARK_TIMEOUT_MS });
    this.barkDirector = new BarkDirector(this.barks, Rng.fromSeed(this.runSeed + 202));
    const s0 = this.sim.snapshot();
    this.gradeHour = this.targetHour = s0.hour;
    this.loadDistrict(loaded.ok ? loaded.save.district : HOME_DISTRICT);

    this.actors = new SpriteBatch('actors', this.atlases.sprite, 64, true);
    const frame = this.atlases.sprites.frame(characterFrame('player', 0, 'idle', 0).name);
    const sh = this.atlases.sprites.frame('shadow');
    this.shadowHandle = this.actors.add({ x: 0, y: 0.01, z: 0, frame: sh, widthM: sh.w / TEXELS_PER_M, heightM: sh.h / TEXELS_PER_M, mode: 'ground', emissive: 0, flipX: false, lit: 0 });
    this.playerHandle = this.actors.add({ x: 0, y: 0, z: 0, frame, widthM: frame.w / TEXELS_PER_M, heightM: frame.h / TEXELS_PER_M, mode: 'billboard', emissive: 1, flipX: false, lit: 1 });
    for (const ped of this.crowd.pedestrians) {
      const f = this.atlases.sprites.frame(characterFrame(ped.look, 0, 'idle', 0).name);
      this.pedHandles.push({
        shadow: this.actors.add({ x: ped.pos.x, y: 0.01, z: ped.pos.z, frame: sh, widthM: sh.w / TEXELS_PER_M, heightM: sh.h / TEXELS_PER_M, mode: 'ground', emissive: 0, flipX: false, lit: 0 }),
        body: this.actors.add({ x: ped.pos.x, y: 0, z: ped.pos.z, frame: f, widthM: f.w / TEXELS_PER_M, heightM: f.h / TEXELS_PER_M, mode: 'billboard', emissive: 1, flipX: false, lit: 1 }),
      });
    }
    this.exterior.add(this.actors.mesh, this.rain.mesh);
    this.active = this.exterior;

    const start = this.arrival();
    this.player = new PlayerController(this.district.nav, this.cam, start.pos);
    this.player.teleport(start.pos, start.facing);
    this.cam.jumpTo(new THREE.Vector3(start.pos.x, 0, start.pos.z));
    this.scenes = new SceneManager(INTERIORS, this.player, this.cam, (to) => this.switchTo(to));

    this.audio = new AudioSystem(this.bus);
    this.audio.setMuted(opts.muted);
    this.weather = weatherForCycle(this.runSeed, this.sim.snapshot().cycle);
    this.applyWeather();
    this.modals = new Modals(window, this.bus);
    this.barkLayer = new BarkLayer(ui); // first, so panels and the HUD stack above the bubbles
    this.hud = new HUD(ui, { roll: () => this.roll(), endShift: () => this.endShift() });
    this.slotView = new SlotView(ui, {
      bus: this.bus,
      modals: this.modals,
      content: SIM_CONTENT,
      balance: BALANCE,
      labels: this.labels,
      snapshot: () => this.sim.snapshot(),
      speakerName: (id) => this.speakerName(id),
    });
    this.cycleView = new CycleView(ui, this.bus, this.modals);
    this.endView = new EndView(ui, this.bus, this.modals, () => {
      // Back to the title (plain URL, no save), which offers the new shift.
      clearSave();
      window.location.href = window.location.pathname;
    });
    this.mapView = new MapView(ui, this.modals);
    this.bus.on('sim:driveCompleted', (p) => p.drive === 'counter' && this.pendingEvents.push(ENDING_COUNTER));
    this.dialogueView = new DialogueView(ui, this.modals, SPEAKERS, () => this.audio.blip());
    const unlock = (): void => {
      this.audio.unlock();
      window.removeEventListener('keydown', unlock);
      window.removeEventListener('pointerdown', unlock);
    };
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    this.bus.on('sim:state', (s) => this.hud.update(hudModel(s, SIM_CONTENT, BALANCE)));
    this.bus.on('sim:state', (s) => (this.targetHour = s.hour));
    this.bus.on('sim:rejected', (p) => this.slotView.isOpen || this.hud.toast(p.reason));
    this.bus.on('ui:modal', () => this.input.flush());
    this.bus.on('ui:openLocation', (p) => {
      this.discovered.add(p.location);
      this.slotView.open(p.location);
    });
    this.bus.on('ui:talk', (p) => this.talk(p.speaker, p.location));
    this.bus.on('ui:dialogueNode', () => (this.saveDue = true));
    this.bus.on('sim:upkeep', () => (this.saveDue = true));
    this.bus.on('sim:upkeep', (p) => {
      // Upkeep fires before the sim steps to the next shift, so name that shift directly
      // rather than reading a snapshot that still shows the old cycle and a past-midnight hour.
      const next = p.cycle + 1;
      this.barkPool().onCycle(next, BALANCE.clock.shiftStartHour);
      this.weather = weatherForCycle(this.runSeed, next);
      this.applyWeather();
    });
    // A filled clock plays the event graph of the same name (brief §4.2), once any open panel closes.
    this.bus.on('sim:clockFilled', (p) => p.event && DIALOGUE.has(p.event) && this.pendingEvents.push(p.event));
    this.hud.update(hudModel(this.sim.snapshot(), SIM_CONTENT, BALANCE));
    if (loaded.ok) this.restore(loaded.save);
    else {
      if (loaded.error !== 'none') this.hud.toast(`Couldn't load your save: ${loaded.error}. Starting a new run.`, 6000);
      if (DIALOGUE.has(INTRO)) this.pendingEvents.push(INTRO);
    }

    this.loop = new Loop({ hz: 60, maxFrameMs: 250, step: (dt) => this.step(dt), render: (a, now) => this.render(a, now) });
    window.__game = this;
    window.__bench = { measureFrameCost: (n = 300) => this.driver.measureFrameCost(n, () => this.render(1, performance.now())) };
  }

  start(): void {
    this.loop.start();
  }

  /**
   * Makes `id` the district in memory: disposes the old view and its interiors, generates the new
   * one, and switches the look, crowd, street targets and street chatter. Doesn't move the player.
   */
  private loadDistrict(id: string): void {
    const c = districtById(id);
    if (this.view) {
      this.exterior.remove(this.view.root);
      this.view.dispose();
    }
    this.interiorScene.clear();
    for (const room of this.interiors.values()) room.dispose();
    this.interiors.clear();
    this.roomTargets.clear();
    const p = c.params;
    this.district = generateDistrict(p.seed, p, c.plotRequests);
    this.view = new DistrictView(this.district, this.atlases, this.cam.backAxis());
    this.exterior.add(this.view.root);
    const d = this.district;
    const waypoints = sidewalkWaypoints(d.tiles, d.tilesW, d.nav, Rng.fromSeed(p.seed + 101), 80, 6);
    this.crowd = new Crowd(d.nav, waypoints, Rng.fromSeed(p.seed + 102), Array.from({ length: PEDESTRIAN_COUNT }, (_, i) => walkerFor(i)));
    this.streetTargets = exteriorInteractables(d.plots, c.locations);
    this.districtId = id;
    this.content = c;
    this.applyLook(c);
    this.applyHour(this.gradeHour);
    const s = this.sim.snapshot();
    this.useBarks(c, s.cycle, s.hour);
  }

  /** Where travel into the current district lands: the street outside its arrival plot. */
  private arrival(): Arrival {
    const plot = this.district.plots.find((pl) => pl.id === this.content.params.spawnPlot);
    if (!plot) throw new Error(`Game: district "${this.districtId}" has no arrival plot "${this.content.params.spawnPlot}"`);
    return exitPosition(plot, this.cam);
  }

  private travelToDistrict(id: string): void {
    if (id === this.districtId) return;
    this.scenes.switchDistrict(() => {
      this.loadDistrict(id);
      return this.arrival();
    });
  }

  private interior(id: string): InteriorScene {
    let s = this.interiors.get(id);
    if (!s) {
      const def = INTERIORS.get(id);
      if (!def) throw new Error(`Game: unknown interior "${id}"`);
      s = buildInterior(def, this.atlases, this.cam.backAxis());
      this.interiors.set(id, s);
    }
    return s;
  }

  private switchTo(to: string): void {
    if (to === 'exterior') {
      this.player.setNav(this.district.nav);
      this.active = this.exterior;
      // The rooftop borrows the rain mesh (Three.js add() re-parents), so take it back.
      this.exterior.add(this.rain.mesh);
    } else {
      const s = this.interior(to);
      this.interiorScene.clear();
      if (s.def.open) this.interiorScene.add(this.roofSky.mesh, this.rain.mesh);
      this.interiorScene.add(s.root);
      this.player.setNav(s.nav);
      this.active = this.interiorScene;
    }
    const entered = LOCATIONS.find((l) => l.interior === to);
    if (entered) this.discovered.add(entered.id);
    this.saveDue = true;
    this.active.add(this.actors.mesh);
    this.applyWeather();
    this.cam.jumpTo(new THREE.Vector3(this.player.pos.x, 0, this.player.pos.z));
    this.driver.resetWarmup();
    this.bus.emit('world:sceneChanged', { scene: to });
  }

  private speakerName(id: string): string {
    const sp = SPEAKERS[id];
    if (!sp) throw new Error(`Game: unknown speaker "${id}"`);
    return sp.name;
  }

  /** Opens the conversation for whoever speaks for the location; without one, the counter itself. */
  private talk(speaker: string, location: string | null): void {
    const loc = LOCATIONS.find((l) => l.speaker === speaker && l.dialogue) ?? (location ? LOCATIONS.find((l) => l.id === location) : undefined);
    if (location) this.discovered.add(location);
    const graph = loc?.dialogue ? DIALOGUE.get(loc.dialogue) : undefined;
    if (!graph) {
      if (location) this.slotView.open(location);
      else this.hud.toast(`${this.speakerName(speaker)} has nothing to say.`);
      return;
    }
    const runner = new DialogueRunner(graph, this.bus, () => this.sim.snapshot(), this.labels, this.memory.get(graph.id));
    this.openDialogue(runner, () => runner.start());
  }

  private playEvent(id: string): void {
    if (id === ENDING_COUNTER) {
      this.endView.showCounter();
      return;
    }
    const graph = DIALOGUE.get(id);
    if (!graph) throw new Error(`Game: no event dialogue "${id}"`);
    const runner = new DialogueRunner(graph, this.bus, () => this.sim.snapshot(), this.labels, this.memory.get(id));
    this.openDialogue(runner, () => runner.start());
  }

  private openDialogue(runner: DialogueRunner, begin: () => void): void {
    this.runner = runner;
    begin();
    this.dialogueView.show(runner, () => {
      this.memory.set(runner.state().graph, runner.memory());
      this.runner = null;
      this.saveDue = true;
    });
  }

  private snapshotSave(): SaveV2 {
    const memory = new Map(this.memory);
    if (this.runner) memory.set(this.runner.state().graph, this.runner.memory());
    return {
      version: 2,
      district: this.districtId,
      savedAt: new Date().toISOString(),
      seed: this.runSeed,
      sim: this.sim.serialize(),
      scene: this.scenes.current,
      player: { x: this.player.pos.x, z: this.player.pos.z, facing: this.player.facing },
      returnPlot: this.scenes.returnPlot,
      dialogue: this.runner?.state() ?? null,
      discovered: [...this.discovered].sort(),
      memory: Object.fromEntries(memory),
    };
  }

  private autosave(): void {
    const r = saveGame(this.snapshotSave());
    if (!r.ok) this.hud.toast(r.error, 5000);
  }

  private restore(save: SaveV2): void {
    for (const [g, m] of Object.entries(save.memory)) this.memory.set(g, m);
    for (const id of save.discovered) this.discovered.add(id);
    const facing = save.player.facing as Facing;
    if (save.scene === 'exterior') {
      this.player.teleport(save.player, facing);
      this.cam.jumpTo(new THREE.Vector3(save.player.x, 0, save.player.z));
    } else {
      const plot = this.district.plots.find((p) => p.id === save.returnPlot);
      if (!plot) throw new Error(`Game.restore: save is inside "${save.scene}" with unknown door "${String(save.returnPlot)}"`);
      this.scenes.restoreInside(save.scene, plot, save.player, facing);
    }
    if (save.dialogue) {
      const graph = DIALOGUE.get(save.dialogue.graph);
      if (!graph) throw new Error(`Game.restore: unknown dialogue "${save.dialogue.graph}"`);
      const state = save.dialogue;
      this.openDialogue(DialogueRunner.resume(graph, state, this.bus, () => this.sim.snapshot(), this.labels), () => undefined);
    }
  }

  private targets(): Interactable[] {
    const id = this.scenes.current;
    if (id === 'exterior') return this.streetTargets;
    let list = this.roomTargets.get(id);
    if (!list) {
      list = interiorInteractables(this.interior(id).def, LOCATIONS);
      this.roomTargets.set(id, list);
    }
    return list;
  }

  private step(dt: number): void {
    this.crowd.step(dt);
    const quiet = this.modals.active || this.scenes.busy || this.scenes.current !== 'exterior';
    this.barkDirector.update(dt, this.player.pos, this.crowd, quiet);
    if (this.saveDue && !this.scenes.busy) {
      this.saveDue = false;
      this.autosave();
    }
    const interact = this.input.consume('interact');
    const roll = this.input.consume('roll');
    const end = this.input.consume('endShift');
    const drives = this.input.consume('drives');
    const map = this.input.consume('map');
    if (this.input.consume('mute')) {
      this.audio.setMuted(!this.audio.muted);
      this.hud.toast(this.audio.muted ? 'Sound off (V)' : 'Sound on (V)');
    }
    if (!this.modals.active && !this.scenes.busy && this.pendingEvents.length) this.playEvent(this.pendingEvents.shift() as string);
    if (this.modals.active || this.scenes.busy) {
      this.input.flush();
      this.player.step({ x: 0, y: 0, run: false }, dt);
      this.hud.setPrompt(null);
      this.scenes.update(dt);
      return;
    }
    const move = this.input.move();
    const from = this.player.pos;
    this.player.step(move, dt);
    this.strideM += Math.hypot(this.player.pos.x - from.x, this.player.pos.z - from.z);
    if (this.strideM >= (move.run ? STRIDE_M.run : STRIDE_M.walk)) {
      this.strideM = 0;
      this.audio.step();
    }
    const near = nearestInteractable(this.player.pos, this.targets());
    this.hud.setPrompt(near ? promptText(near, SIM_CONTENT, this.interiorNames) : null);
    if (drives) this.hud.toggleDrives();
    if (map) this.openMap();
    if (roll) this.roll();
    else if (end) this.endShift();
    else if (interact && near) this.interact(near);
    else this.checkDoorTriggers();
    this.scenes.update(dt);
  }

  private openMap(): void {
    const here = this.scenes.current === 'exterior' ? null : (LOCATIONS.find((l) => l.interior === this.scenes.current)?.id ?? null);
    const d = this.district;
    const content = this.content;
    const m = mapModel(
      DISTRICTS.map((x) => x.meta),
      content.meta.id,
      content.locations,
      this.discovered,
      here,
      new Set(LOCATIONS.map((l) => l.id)),
    );
    // Indoors the player's position is in room coordinates, so the map highlights the place instead.
    const player = this.scenes.current === 'exterior' ? this.player.pos : null;
    const mini = minimapModel(content.locations, d.plots, m.places, here, player, d.sizeM, MINIMAP_PX);
    let image = this.minimapImages.get(this.districtId);
    if (!image) {
      image = minimapPixels(d.tiles, d.tilesW, d.sizeM, MINIMAP_PX);
      this.minimapImages.set(this.districtId, image);
    }
    this.mapView.open(m, mini, image, {
      place: (id) => this.travelTo(id),
      district: (id) => this.travelToDistrict(id),
    });
  }

  /** Map travel: fade to the street outside the place's door. */
  private travelTo(id: string): void {
    const plot = this.district.plots.find((p) => p.id === id);
    if (!plot) throw new Error(`Game: no plot for location "${id}"`);
    const { pos, facing } = exitPosition(plot, this.cam);
    this.scenes.travel(pos, facing);
  }

  private roll(): void {
    this.bus.emit('cmd:rollDice', {});
  }

  private endShift(): void {
    const s = this.sim.snapshot();
    const unspent = s.dice.filter((d) => !d.spent).length;
    if (s.phase === 'shift' && unspent > 0) this.cycleView.confirmEndShift(unspent, () => this.bus.emit('cmd:endCycle', {}));
    else this.bus.emit('cmd:endCycle', {});
  }

  private interact(t: Interactable): void {
    if (t.kind === 'npc') this.bus.emit('ui:talk', { speaker: t.speaker, location: t.location });
    else if (t.kind === 'location') this.bus.emit('ui:openLocation', { location: t.location });
    else if (t.target === 'exterior') this.scenes.exitToStreet();
    else {
      if (!t.plot) throw new Error(`Game: door to "${t.target}" has no plot`);
      this.scenes.enterInterior(t.target, t.plot);
    }
  }

  /** Walking into a door switches scenes (brief §4.4). Arrival points sit outside every trigger. */
  private checkDoorTriggers(): void {
    const { x, z } = this.player.pos;
    if (this.scenes.current === 'exterior') {
      for (const t of this.streetTargets) {
        if (t.kind !== 'door' || !t.plot) continue;
        if (Math.hypot(t.plot.x - x, t.plot.z - z) <= DOOR_TRIGGER_M) return this.scenes.enterInterior(t.target, t.plot);
      }
      return;
    }
    const d = interiorDoorPoint(this.interior(this.scenes.current).def);
    if (Math.hypot(d.x - x, d.z - z) <= DOOR_TRIGGER_M) this.scenes.exitToStreet();
  }

  /** Pedestrians share the actor batch; indoors they shrink to nothing rather than leave the batch. */
  private renderPedestrians(alpha: number, tS: number, outside: boolean): void {
    const sh = this.atlases.sprites.frame('shadow');
    const k = outside ? 1 / TEXELS_PER_M : 0;
    this.crowd.pedestrians.forEach((ped, i) => {
      const h = this.pedHandles[i];
      if (!h) throw new Error(`Game: no sprite for pedestrian ${i}`);
      const x = ped.prev.x + (ped.pos.x - ped.prev.x) * alpha;
      const z = ped.prev.z + (ped.pos.z - ped.prev.z) * alpha;
      const state = ped.walking ? 'walk' : 'idle';
      const n = state === 'walk' ? Math.floor(tS * 8 + ped.id * 3) % WALK_FRAMES : Math.floor(tS * 2 + ped.id) % IDLE_FRAMES;
      const cf = characterFrame(ped.look, facingFromWorldDir(ped.dir.x, ped.dir.z, this.cam), state, n);
      const f = this.atlases.sprites.frame(cf.name);
      this.actors.set(h.body, { ...this.actors.get(h.body), x, z, frame: f, flipX: cf.flipX, widthM: f.w * k, heightM: f.h * k });
      this.actors.set(h.shadow, { ...this.actors.get(h.shadow), x, z, widthM: sh.w * k, heightM: sh.h * k });
    });
    const css = this.renderer.cssSize;
    const rect = fitRect(css.w, css.h);
    this.barkLayer.sync(this.barkDirector.active, (id) => {
      const ped = this.crowd.pedestrians[id];
      if (!ped) throw new Error(`Game: bark from unknown pedestrian ${id}`);
      const p = this.cam.worldToScreen(new THREE.Vector3(ped.pos.x, BARK_HEAD_Y_M, ped.pos.z));
      if (p.x < 0 || p.x > INTERNAL_W || p.y < 0 || p.y > INTERNAL_H) return null;
      return { x: rect.x + p.x * rect.scale, y: rect.y + p.y * rect.scale };
    });
  }

  /** Rain and wet ground outdoors (the street and open rooms); dry floors indoors. */
  private applyWeather(): void {
    const here = this.scenes.current;
    const outdoors = here === 'exterior' || this.interior(here).def.open === true;
    shared.uRain.value = outdoors ? this.weather.rain : 0;
    shared.uWet.value = outdoors ? this.weather.wet : 0;
    this.audio.setAmbience({ rain: this.weather.rain, outdoors });
  }

  /** Switches street chatter to a district's pool, loading it (one request) on the first visit only. */
  private useBarks(d: DistrictContent, cycle: number, hour: number): void {
    let pool = this.barkPools.get(d.meta.id);
    if (!pool) {
      const seed = this.runSeed + 201 + this.barkPools.size * 1000;
      pool = new AmbientPool(this.barkClient, d.barks.barks, Rng.fromSeed(seed), d.barks.archetypes, d.meta.setting);
      this.barkPools.set(d.meta.id, pool);
      const clock = this.sim.snapshot().clocks[d.meta.moodClock];
      if (!clock) throw new Error(`Game: district "${d.meta.id}" mood clock "${d.meta.moodClock}" is not in the sim`);
      pool.onCycle(cycle, hour);
      pool.loadDistrict(moodForClock(clock.value, clock.segments), hour);
    }
    this.barks.use(pool);
  }

  private barkPool(): AmbientPool {
    const pool = this.barkPools.get(this.districtId);
    if (!pool) throw new Error(`Game: no bark pool for "${this.districtId}"`);
    return pool;
  }

  /** The district's night look: its time-of-day keyframes and its sky. */
  private applyLook(d: DistrictContent): void {
    this.keyframes = d.keyframes;
    const u = this.sky.uniforms;
    u.uSkyTop.value.set(d.meta.sky.top);
    u.uSkyHorizon.value.set(d.meta.sky.horizon);
    u.uSkyGlow.value.set(d.meta.sky.glow);
  }

  /** Grade, fog and ambient light for an hour of the shift. */
  private applyHour(hour: number): void {
    copyGrade(gradeForHour(hour, this.keyframes), this.grade);
    const a = ambientForHour(hour, this.keyframes);
    shared.uSkyAmbient.value.copy(a.sky);
    shared.uGroundAmbient.value.copy(a.ground);
  }

  private render(alpha: number, nowMs: number): void {
    const dt = this.lastRenderMs === null ? 0 : Math.min(0.1, (nowMs - this.lastRenderMs) / 1000);
    this.lastRenderMs = nowMs;
    const p = this.player;
    const x = p.prev.x + (p.pos.x - p.prev.x) * alpha;
    const z = p.prev.z + (p.pos.z - p.prev.z) * alpha;
    const target = new THREE.Vector3(x, 0, z);
    this.cam.follow(target, dt);
    this.rain.follow(this.cam);
    if (this.gradeHour !== this.targetHour) {
      // A new shift resets the clock to 20:00: jump rather than ease backwards through the night.
      const gap = this.targetHour - this.gradeHour;
      this.gradeHour = gap < 0 ? this.targetHour : Math.min(this.targetHour, this.gradeHour + GRADE_EASE_HOURS_PER_S * dt);
      this.applyHour(this.gradeHour);
    }

    const cf = characterFrame('player', p.facing, p.anim.state, p.anim.frame);
    const pf = this.atlases.sprites.frame(cf.name);
    this.actors.set(this.playerHandle, { ...this.actors.get(this.playerHandle), x, z, frame: pf, flipX: cf.flipX });
    this.actors.set(this.shadowHandle, { ...this.actors.get(this.shadowHandle), x, z });
    const outside = this.scenes.current === 'exterior';
    this.renderPedestrians(alpha, nowMs / 1000, outside);
    this.actors.flush();
    if (outside) {
      this.view.update(nowMs / 1000);
      this.view.requestLights(this.lights, target);
    } else {
      for (const { key, light } of this.interior(this.scenes.current).lights) this.lights.request(key, light);
    }
    this.lights.request('player', { ...PLAYER_GLOW, x, z });

    // Dither away whatever stands between the camera and the player (outside only).
    const s = this.cam.worldToScreen(new THREE.Vector3(x, 0.9, z));
    shared.uCutCenter.value.set(s.x, INTERNAL_H - s.y);
    shared.uCutRadius.value = outside ? CUT_RADIUS_PX : 0;
    shared.uCutDepth.value = s.depth * 0.5 + 0.5 - CUT_DEPTH_BIAS;

    this.roofSky.uniforms.uParallax.value.set(this.cam.focus.dot(this.cam.rightAxis()) * 16, 0);
    this.driver.post.fade = this.scenes.fade;
    this.driver.draw(this.active, this.cam, this.grade, nowMs / 1000, nowMs);
  }
}
