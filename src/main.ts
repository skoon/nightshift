/**
 * NIGHTSHIFT — bootstrap.
 *
 * Order matters: the performance harness is wired before any game code, so
 * nothing enters the project without being measured.
 *
 * `?seed=N` picks a district, `?bench=1` re-runs the M1 stress scene.
 */

import { Color } from 'three'
import audioJson from './content/audio.json'
import atmosphereJson from './content/atmosphere.json'
import balanceJson from './content/balance.json'
import slotsJson from './content/district-01/slots.json'
import barksJson from './content/district-01/barks.json'
import drivesJson from './content/drives.json'
import { PortraitArt } from './content/art/portraitArt'
import { PORTRAIT_FILES } from './content/art/portraitFiles'
import { AudioDirector } from './audio/AudioDirector'
import { EventBus, type GameEvents } from './core/EventBus'
import { Input, type MoveInput } from './core/Input'
import { Loop } from './core/Loop'
import { readSave, writeSave, type SaveData } from './core/SaveGame'
import { BenchScene } from './debug/BenchScene'
import { auditDistrict, auditSeeds } from './debug/DistrictAudit'
import { installDebugHandle } from './debug/DebugHandle'
import { probeFrame } from './debug/FrameProbe'
import { DEFAULT_LIMITS, FrameBudget, type FrameMetrics } from './debug/FrameBudget'
import { PerfHUD } from './debug/PerfHUD'
import { PortraitSheet } from './debug/PortraitSheet'
import { StressTest } from './debug/StressTest'
import { Atmosphere, parseAtmosphere } from './render/Atmosphere'
import { INTERIOR_COVERAGE } from './render/Camera'
import { Renderer } from './render/Renderer'
import { totalTextureBytes } from './render/TextureRegistry'
import { Ambient, parseBarkContent } from './narrative/Ambient'
import { DialogueDirector } from './narrative/DialogueGraph'
import type { DialogueGraph } from './narrative/DialogueSchema'
import { parseDialogueFile } from './narrative/DialogueSchema'
import { Random } from './sim/Random'
import { Simulation } from './sim/Simulation'
import type { LocationDefinition } from './sim/Slots'
import { AmbientView } from './ui/AmbientView'
import { Briefing } from './ui/Briefing'
import { DialogueView } from './ui/DialogueView'
import { CycleView } from './ui/CycleView'
import { HUD } from './ui/HUD'
import { ObjectiveView, bearingArrow, type ObjectiveTone } from './ui/Objective'
import { SlotPanel } from './ui/SlotPanel'
import { TitleView } from './ui/TitleView'
import type { District, Plot } from './world/Block'
import { Crowd } from './world/Crowd'
import { generateDistrict } from './world/DistrictGen'
import { DistrictView } from './world/DistrictView'
import { INTERIOR_WALLS, loadInteriors, type InteriorScene } from './world/Interior'
import { Player, type MoveBasis } from './world/Player'
import type { NavGrid } from './world/NavGrid'

const SIM_STEP_SECONDS = 1 / 60
const DEFAULT_SEED = 7
const AUDIT_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const BENCH_BUILDINGS = 300
const BENCH_SPRITES = 2000

/**
 * Close enough to a location to be at it: its slots open and [L] goes in. One
 * radius for both, so the bar never offers a key that will refuse.
 */
const NEAR_RADIUS = 2.6
/** Walk this close to the exit pad to be offered the way out: [L] leaves. */
const EXIT_RADIUS = 0.95
/** How far into the street the player is placed when leaving. */
const EXIT_CLEARANCE = 1.6
/** The camera aims this far above the floor, standing or walking. */
const FOCUS_HEIGHT = 1.2
/** A job marker sits this far above the roof, and this far out from the wall. */
const MARKER_LIFT = 0.35
const MARKER_CLEARANCE = 0.3
/** A marker burns while its door has work left, and goes dark when it does not. */
const MARKER_EMISSIVE = 0.55
const MARKER_DIM_EMISSIVE = 0.2
const MARKER_OPEN_TINT = new Color(1, 1, 1)
const MARKER_DIM_TINT = new Color(0.55, 0.5, 0.42)

const ZERO_INPUT: MoveInput = { forward: 0, right: 0 }

// Cool blue-white street lamps: the district's warm light is the neon and the
// windows, so the pools on the asphalt read violet rather than sodium.
const DISTRICT_LIGHT = new Color(0.7, 0.78, 1.0)
const INTERIOR_LIGHT = new Color(1.0, 0.9, 0.8)

interface OutsideRef {
  readonly grid: NavGrid
  readonly offsetX: number
  readonly offsetZ: number
  readonly x: number
  readonly z: number
}

function seedFromUrl(params: URLSearchParams): number {
  const raw = params.get('seed')
  if (raw === null) return DEFAULT_SEED
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) ? parsed : DEFAULT_SEED
}


function bootstrap(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas')
  if (canvas === null) throw new Error('NIGHTSHIFT: #game-canvas missing from index.html')

  const params = new URLSearchParams(window.location.search)
  const bus = new EventBus<GameEvents>()
  const renderer = new Renderer(canvas)
  const hud = new PerfHUD()
  const budget = new FrameBudget(DEFAULT_LIMITS, bus)
  const stress = new StressTest(renderer.scene)
  const input = new Input()
  const interiors = loadInteriors()
  const view = new DistrictView(renderer.scene, renderer.sprites, renderer.buildings, renderer.lights)
  const sim = Simulation.fromContent(bus, balanceJson, drivesJson, slotsJson, DEFAULT_SEED)
  console.info(
    `[NIGHTSHIFT] sim: condition ${sim.resources.condition}, energy ${sim.resources.energy}, ` +
      `cred ${sim.resources.cred}, ${sim.drives.list().length} drives`,
  )

  // Story is discovered from disk, so a new thread is a new JSON file and no
  // TypeScript change at all.
  const dialogueGraphs = Object.entries(
    import.meta.glob<{ default: unknown }>('./content/district-01/dialogue/*.json', { eager: true }),
  ).flatMap(([path, module]) => parseDialogueFile(module.default, path).graphs)

  let district: District | null = null
  let districtSeed = DEFAULT_SEED
  let player: Player | null = null
  let crowd: Crowd | null = null
  let activeInterior: InteriorScene | null = null
  let outside: OutsideRef | null = null

  const groundForward = renderer.rig.forward.clone().setY(0).normalize()
  const basis: MoveBasis = {
    forwardX: groundForward.x,
    forwardZ: groundForward.z,
    rightX: renderer.rig.right.x,
    rightZ: renderer.rig.right.z,
  }

  const atmosphere = new Atmosphere(parseAtmosphere(atmosphereJson), renderer)
  const audio = new AudioDirector(audioJson)
  bus.on('cycle:begin', ({ cycle }) => atmosphere.setPhase(cycle % atmosphere.phaseCount))

  const cycleView = new CycleView(sim)
  const panel = new SlotPanel(sim, (slotId, dieIndex) => {
    const slot = sim.slots.get(slotId)
    const spent = sim.spendDie(dieIndex, slot.risk)
    cycleView.showOutcome(sim.resolveSlot(slotId, spent.band))
  })
  new HUD(sim)
  const objective = new ObjectiveView()
  const briefing = new Briefing()

  const dialogue = new DialogueDirector(
    bus,
    sim.resources,
    sim.clocks,
    sim.drives,
    dialogueGraphs,
    new Set(sim.locations.map((location) => location.id)),
  )
  // Finished portraits are files, not code: the dossier prefers a drawing from
  // content/art/portrait-art/ and falls back to the glyph bust underneath it.
  const portraitArt = new PortraitArt(PORTRAIT_FILES)
  const dialogueView = new DialogueView(dialogue, portraitArt)

  // The pool is filled from barks.json before the first frame, so ambient
  // chatter exists whether or not the optional proxy ever answers.
  const ambientView = new AmbientView()
  const ambient = new Ambient({
    content: parseBarkContent(barksJson),
    random: new Random(DEFAULT_SEED ^ 0x5bd1e995),
    onBark: (bark) => ambientView.show(bark),
  })

  // Read once for the title, which decides whether to offer Continue. The save
  // itself is re-read on F9 or C so a stale title never overwrites a new run.
  const storedSave = readSave()
  const titleView = new TitleView(storedSave !== null, storedSave?.simulation.cycle.index ?? null)
  let started = false
  let ended = false

  let nearbyLocation: LocationDefinition | null = null
  /** Standing on the exit pad, so the bar can drop the arrow to the door. */
  let atExit = false
  let talkGraph: DialogueGraph | null = null
  /** Every job marker, with the door it advertises, so it can dim or light up. */
  const markers: Array<{ readonly location: LocationDefinition; readonly index: number }> = []
  const locationByPlot = new Map(sim.locations.map((location) => [location.plot, location]))

  /** A location, the plot whose door leads to it, and the thread open there. */
  interface GuideTarget {
    readonly location: LocationDefinition
    readonly plot: Plot
    readonly thread: DialogueGraph | null
  }

  /** Nearest location by door distance, for the candidates the filter accepts. */
  const nearestWhere = (accept: (target: GuideTarget) => boolean): GuideTarget | null => {
    if (player === null || district === null) return null
    let found: GuideTarget | null = null
    let best = Number.POSITIVE_INFINITY
    for (const location of sim.locations) {
      const plot = district.plots.find((entry) => entry.id === location.plot)
      if (plot === undefined) continue
      const candidate = { location, plot, thread: dialogue.availableAt(location.id) }
      if (!accept(candidate)) continue
      const distance = Math.hypot(player.x - plot.door.x, player.z - plot.door.z)
      if (distance >= best) continue
      best = distance
      found = candidate
    }
    return found
  }

  /**
   * One instruction, and the door to walk to when it names one. A destination
   * keeps its coordinates, so walking re-reads one bearing instead of
   * re-scanning the district's doors.
   */
  interface Guide {
    readonly label: string
    readonly text: string
    readonly tone: ObjectiveTone
    readonly target: { readonly x: number; readonly z: number } | null
  }

  /** The expensive half: runs when state changed, not once per sim step. */
  const computeGuide = (): Guide | null => {
    if (!started || ended || titleView.isOpen || player === null || district === null) return null

    const snapshot = sim.snapshot
    const prompt = (label: string, text: string, tone: ObjectiveTone = 'neutral'): Guide => ({
      label,
      text,
      tone,
      target: null,
    })

    if (snapshot.phase === 'idle' || snapshot.phase === 'ended') {
      const next = Math.min(snapshot.cycle + 1, sim.maxCycles)
      return prompt('The shift', `[R] roll for cycle ${next}/${sim.maxCycles}`)
    }
    if (snapshot.phase === 'ready') return prompt('The shift', '[R] roll the dice')
    if (snapshot.dice.length === 0) {
      return prompt('Out of dice', '[Space] ends the shift', 'urgent')
    }
    if (nearbyLocation !== null) {
      // Under a beacon the bar names the place and then the keys it answers to:
      // work here, take the thread, and the door itself. Walking no longer
      // enters anything, so the key has to be on screen where it is needed.
      const name = nearbyLocation.name
      const work =
        talkGraph === null
          ? '[E] spend a die'
          : `[E] spend a die \u00b7 [T] ${talkGraph.speaker}`
      const tone: ObjectiveTone = talkGraph === null ? 'neutral' : 'thread'
      if (activeInterior === null) return prompt(name, `${work} \u00b7 [L] enter`, tone)

      return {
        label: name,
        text: `${work} \u00b7 [L] leave`,
        tone,
        // Away from the door the bar walks the player back to it; on the pad the
        // key is enough and the arrow goes away.
        target: atExit
          ? null
          : {
              x: activeInterior.originX + activeInterior.exit.x,
              z: activeInterior.originZ + activeInterior.exit.z,
            },
      }
    }

    const thread = nearestWhere((target) => target.thread !== null)
    if (thread !== null && thread.thread !== null) {
      return {
        label: 'A thread waits',
        text: `[T] ${thread.thread.speaker} \u00b7 ${thread.location.name}`,
        tone: 'thread',
        target: thread.plot.door,
      }
    }

    const job = nearestWhere(() => true)
    if (job === null) return prompt(`${snapshot.dice.length} dice`, '[E] at a door')
    return {
      label: `${snapshot.dice.length} dice left`,
      text: `[E] ${job.location.name}`,
      tone: 'neutral',
      target: job.plot.door,
    }
  }

  let guide: Guide | null = null

  /** The cheap half: one bearing for the chosen door. The view dedupes writes. */
  const renderGuide = (): void => {
    if (guide === null) {
      objective.hide()
      return
    }
    if (guide.target === null) {
      objective.set(guide.label, guide.text, guide.tone)
      return
    }
    if (player === null) return
    const dx = guide.target.x - player.x
    const dz = guide.target.z - player.z
    const arrow = bearingArrow(dx, dz, basis.forwardX, basis.forwardZ, basis.rightX, basis.rightZ)
    const metres = Math.max(1, Math.round(Math.hypot(dx, dz)))
    objective.set(guide.label, `${guide.text} ${arrow} ${metres} m`, guide.tone)
  }

  /**
   * A marker burns while its door still offers a slot, and goes dark when every
   * slot there is gated. Paid for on state changes only: Cred and clocks are
   * what open and close slots, so nothing here changes between them.
   */
  const paintMarkers = (): void => {
    for (const marker of markers) {
      const open = sim.slots.listAt(marker.location.id).some((slot) => slot.unlocked)
      renderer.sprites.setTint(marker.index, open ? MARKER_OPEN_TINT : MARKER_DIM_TINT)
      renderer.sprites.setEmissive(marker.index, open ? MARKER_EMISSIVE : MARKER_DIM_EMISSIVE)
    }
    renderer.sprites.commit()
  }

  /** Re-plans the destination. Every call site is a state change, never a step. */
  const refreshGuide = (): void => {
    guide = computeGuide()
    renderGuide()
    paintMarkers()
  }

  // Threads that have already been announced once, so a slot that unlocks a
  // conversation says so exactly once instead of on every frame.
  const announcedThreads = new Set<string>()
  let threadTimer = 0
  const scanThreads = (announce: boolean): void => {
    const fresh: string[] = []
    for (const location of sim.locations) {
      const graph = dialogue.availableAt(location.id)
      if (graph === null || announcedThreads.has(graph.id)) continue
      announcedThreads.add(graph.id)
      if (graph.id !== talkGraph?.id) fresh.push(`${graph.title} at ${location.name}`)
    }
    if (!announce || fresh.length === 0) return
    // Deferred: the slot outcome or the upkeep line owns the message line for
    // the moment, and an unlock notice would otherwise overwrite it.
    window.clearTimeout(threadTimer)
    threadTimer = window.setTimeout(() => {
      cycleView.showNote(
        fresh.length === 1
          ? `New thread \u00b7 ${fresh[0] ?? ''} \u00b7 [T]`
          : `${fresh.length} new threads \u00b7 the bar points at the nearest`,
      )
    }, 900)
  }

  // Every state change that can alter the next action re-plans the guide here;
  // the per-step path only refreshes the distance to the target already chosen.
  const GUIDE_EVENTS = [
    'cycle:begin',
    'cycle:end',
    'dice:rolled',
    'die:spent',
    'slot:resolved',
    'dialogue:end',
    'clock:changed',
    'resources:changed',
  ] as const
  for (const key of GUIDE_EVENTS) bus.on(key, () => refreshGuide())

  for (const key of ['cycle:begin', 'cycle:end', 'die:spent', 'slot:resolved', 'dialogue:end'] as const) {
    bus.on(key, () => scanThreads(true))
  }

  const refreshNearby = (): void => {
    if (player === null) return
    let found: LocationDefinition | null = null
    if (activeInterior !== null) {
      found = locationByPlot.get(activeInterior.plot) ?? null
    } else if (district !== null) {
      let best = NEAR_RADIUS
      for (const location of sim.locations) {
        const plot = district.plots.find((entry) => entry.id === location.plot)
        if (plot === undefined) continue
        const distance = Math.hypot(player.x - plot.door.x, player.z - plot.door.z)
        if (distance < best) {
          best = distance
          found = location
        }
      }
    }
    let changed = false
    if (found?.id !== nearbyLocation?.id) {
      nearbyLocation = found
      changed = true
    }
    // Reaching or leaving the exit pad changes what the bar asks for, so it is
    // part of the same change check rather than a per-frame re-plan.
    if (exitWithinReach() !== atExit) {
      atExit = !atExit
      changed = true
    }

    // Re-checked every step, because a slot can unlock a thread while the
    // player is standing still in front of it.
    const talk = nearbyLocation === null ? null : dialogue.availableAt(nearbyLocation.id)
    if (talk?.id !== talkGraph?.id) {
      talkGraph = talk
      changed = true
    }

    if (changed) refreshGuide()
    else renderGuide()
  }

  const followPlayer = (): void => {
    if (player === null) return
    const floor = activeInterior === null ? 0 : activeInterior.floorY
    renderer.rig.setTarget(player.x, floor + FOCUS_HEIGHT, player.z)
  }

  const enterInterior = (plot: Plot): InteriorScene | null => {
    if (district === null || player === null || activeInterior !== null) return null
    const interior = interiors.find((scene) => scene.plot === plot.id)
    if (interior === undefined) return null

    outside = {
      grid: district.nav,
      offsetX: 0,
      offsetZ: 0,
      x: plot.door.x + plot.door.nx * EXIT_CLEARANCE,
      z: plot.door.z + plot.door.nz * EXIT_CLEARANCE,
    }
    activeInterior = interior
    player.setScene(interior.nav, interior.originX, interior.originZ)
    player.teleport(interior.originX + interior.entry.x, interior.originZ + interior.entry.z)
    view.setLights(interior.lights, INTERIOR_LIGHT, interior.originX, interior.originZ)
    atmosphere.setSheltered(true)
    audio.setSheltered(true)
    // A room is 12-16 m wide and the street lens frames 40, so the lens moves in
    // with the player. Each room gets the zoom that gives it the same share of
    // the frame rather than one factor for all three, because the rooms are not
    // the same shape. Projection only, so fog and the cutaway stay as they are.
    renderer.rig.setZoom(
      renderer.rig.fitZoom(
        interior.width,
        interior.depth,
        INTERIOR_WALLS.height,
        FOCUS_HEIGHT,
        INTERIOR_COVERAGE,
      ),
    )
    followPlayer()
    renderer.rig.snap()
    console.info(`[NIGHTSHIFT] entered ${interior.title}`)
    refreshGuide()
    return interior
  }

  const exitInterior = (): InteriorScene | null => {
    if (activeInterior === null || outside === null || player === null || district === null) return null
    const previous = activeInterior
    activeInterior = null
    player.setScene(outside.grid, outside.offsetX, outside.offsetZ)
    player.teleport(outside.x, outside.z)
    view.setLights(district.lamps, DISTRICT_LIGHT)
    atmosphere.setSheltered(false)
    audio.setSheltered(false)
    renderer.rig.setZoom(1)
    followPlayer()
    renderer.rig.snap()
    outside = null
    atExit = false
    console.info(`[NIGHTSHIFT] left ${previous.title}`)
    refreshGuide()
    return previous
  }

  /**
   * The door the walk has brought the player to, if any. Deliberately a query
   * rather than a trigger: walking past a door no longer takes the player
   * inside, so standing in a doorway is a place to press [L], not a trap.
   */
  const doorWithinReach = (): Plot | null => {
    if (player === null || district === null || activeInterior !== null) return null
    let found: Plot | null = null
    let best = NEAR_RADIUS
    for (const plot of district.plots) {
      const distance = Math.hypot(player.x - plot.door.x, player.z - plot.door.z)
      if (distance >= best) continue
      best = distance
      found = plot
    }
    return found
  }

  /** Standing on the interior's exit pad, where [L] leads back out. */
  const exitWithinReach = (): boolean => {
    if (activeInterior === null || player === null) return false
    const exitX = activeInterior.originX + activeInterior.exit.x
    const exitZ = activeInterior.originZ + activeInterior.exit.z
    return Math.hypot(player.x - exitX, player.z - exitZ) < EXIT_RADIUS
  }

  const loadDistrict = (seed: number): District => {
    // The props are dressed for the fixed lens, so the scatter gets its angle.
    const generated = generateDistrict(seed, renderer.rig.forward)
    view.build(generated, interiors, DISTRICT_LIGHT)
    view.setLights(generated.lamps, DISTRICT_LIGHT)

    district = generated
    districtSeed = seed
    activeInterior = null
    outside = null
    atExit = false
    // Loading a district is always a street view, even if the player was indoors.
    renderer.rig.setZoom(1)

    // A doorway sits on the far face of its plot, so a marker at door height is
    // behind the block from this lens. The marker rides clear above the roofline
    // instead, stepped out of the wall along the door's normal, in the sprite
    // batch the district already draws.
    markers.length = 0
    for (const location of sim.locations) {
      const plot = generated.plots.find((entry) => entry.id === location.plot)
      if (plot === undefined) continue
      const block = generated.blocks.find((entry) => entry.id === plot.blockId)
      if (block === undefined) continue
      const { x, z, nx, nz } = plot.door
      const index = renderer.sprites.add(
        'job-marker',
        x + nx * MARKER_CLEARANCE,
        block.height + MARKER_LIFT,
        z + nz * MARKER_CLEARANCE,
        // Never dissolved: the marker is the wayfinding layer, and the cutaway
        // disc opens exactly where a door's beacon sits once the player walks up
        // to it, so a cuttable marker vanished at the moment it mattered.
        { tint: MARKER_OPEN_TINT, emissive: MARKER_EMISSIVE, scale: 1.9, cuttable: false },
      )
      markers.push({ location, index })
    }

    const controller = new Player(generated.nav)
    controller.teleport(generated.spawn.x, generated.spawn.z)
    view.setLights(generated.lamps, DISTRICT_LIGHT)
    // Appended after the district props: beginning the batch again here would
    // discard every prop the view just added.
    // The player is the focus of the cutaway, never a casualty of it.
    const instance = renderer.sprites.add('player-s-idle', controller.x, 0, controller.z, {
      emissive: 0.5,
      cuttable: false,
    })
    // The street's population goes into the same batch as the props and the
    // player: thirty-odd people and cars cost instances, not draw calls.
    const population = new Crowd(renderer.sprites, generated, seed)
    crowd = population
    renderer.sprites.end()
    paintMarkers()
    controller.attachSprite(instance)
    player = controller

    followPlayer()
    renderer.rig.snap()

    console.info(
      `[NIGHTSHIFT] district (seed ${seed}): ${generated.blocks.length} blocks, ` +
        `${generated.plots.length} plots, ${generated.props.length} props, ` +
        `${generated.lamps.length} lamps, ${generated.repairs} repairs, ` +
        `${population.pedestrianCount} pedestrians, ${population.vehicleCount} vehicles`,
    )
    refreshNearby()
    ambient.onDistrictLoad()
    return generated
  }

  const buildSave = (): SaveData | null => {
    if (district === null || player === null) return null
    const snapshot = sim.snapshot
    const clocks: Record<string, number> = {}
    for (const clock of snapshot.clocks) clocks[clock.id] = clock.value
    return {
      version: 1,
      seed: districtSeed,
      savedAt: Date.now(),
      simulation: {
        resources: snapshot.resources,
        clocks,
        cycle: {
          index: snapshot.cycle,
          phase: snapshot.phase,
          poolSize: snapshot.poolSize,
          dice: [...snapshot.dice],
        },
      },
      dialogue: dialogue.save(),
      player: {
        x: player.x,
        z: player.z,
        plot: activeInterior === null ? null : activeInterior.plot,
      },
    }
  }

  const applySave = (save: SaveData): void => {
    const loaded = loadDistrict(save.seed)
    sim.restore(save.simulation)
    dialogue.restore(save.dialogue)

    if (player !== null) {
      const plot =
        save.player.plot === null
          ? undefined
          : loaded.plots.find((entry) => entry.id === save.player.plot)
      if (plot !== undefined) enterInterior(plot)
      // If the saved interior no longer exists, keep the spawn rather than
      // dropping the player at coordinates that belong to another scene.
      if (save.player.plot === null || plot !== undefined) {
        player.teleport(save.player.x, save.player.z)
      }
      followPlayer()
      renderer.rig.snap()
      refreshNearby()
    }

    if (dialogue.active !== null) dialogueView.show(dialogue.active)
    refreshGuide()
  }

  const beginRun = (save: SaveData | null): void => {
    started = true
    if (save !== null) applySave(save)
    if (!ended) titleView.hide()
    // Seed the known threads so the first shift does not announce the two
    // conversations that were always there as if they had just opened.
    scanThreads(false)
    if (save === null) briefing.show()
    cycleView.showNote(save === null ? 'Shift started \u00b7 F6 saves' : `Loaded cycle ${save.simulation.cycle.index}`)
    refreshGuide()
  }

  const endRun = (heading: string, detail: string): void => {
    if (ended) return
    ended = true
    panel.close()
    dialogueView.dismiss()
    ambient.setPaused(true)
    const drives = sim.drives.list()
    titleView.showEnd(heading, detail, {
      cycle: sim.cycle.index,
      cred: sim.resources.cred,
      drives: drives.filter((drive) => drive.complete).length,
      total: drives.length,
    })
  }

  bus.on('run:ended', ({ cycle }) => {
    if (started) endRun('SHIFT OVER', `Condition spent on cycle ${cycle}.`)
  })
  bus.on('resources:changed', ({ after }) => {
    if (started && after.condition <= 0) endRun('SHIFT OVER', 'Condition spent before the shift could close.')
  })
  bus.on('drive:completed', () => {
    if (!started) return
    const drives = sim.drives.list()
    if (drives.length > 0 && drives.every((drive) => drive.complete)) {
      endRun('SHIFT COMPLETE', 'Every thread in the district is closed. The night can end here.')
    }
  })

  if (params.has('bench')) {
    const bench = new BenchScene(renderer.scene, renderer.sprites, renderer.buildings, renderer.lights)
    bench.build({ buildings: BENCH_BUILDINGS, sprites: BENCH_SPRITES })
    renderer.rig.setTarget(0, 2, 6)
    renderer.rig.snap()
    titleView.hide()
    started = true
    console.info(`[NIGHTSHIFT] M1 bench: ${BENCH_BUILDINGS} boxes, ${BENCH_SPRITES} sprites`)
  } else {
    loadDistrict(seedFromUrl(params))
  }

  bus.on('budget:violation', ({ metric }) => hud.flagViolation(metric))
  bus.on('budget:recovered', ({ metric }) => hud.clearViolation(metric))

  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyB' && !event.repeat) stress.toggle()
  })

  window.addEventListener('keydown', (event) => {
    // Browsers only allow audio after a gesture; the first key press is it.
    audio.unlock()
    if (event.repeat) return
    if (titleView.isOpen) {
      const action = titleView.handleKey(event.code)
      if (action === 'start') {
        beginRun(null)
      } else if (action === 'continue') {
        const save = readSave()
        if (save === null) cycleView.showNote('No readable save')
        else beginRun(save)
      }
      event.preventDefault()
      return
    }
    if (briefing.isOpen) {
      briefing.hide()
      event.preventDefault()
      return
    }
    if (event.code === 'KeyM') {
      const muted = audio.toggleMute()
      cycleView.showNote(muted ? 'Sound off' : 'Sound on')
      event.preventDefault()
      return
    }
    if (event.code === 'KeyH') {
      briefing.show()
      event.preventDefault()
      return
    }
    if (dialogueView.isOpen) {
      dialogueView.handleKey(event.code)
      audio.ui('tick')
      event.preventDefault()
      return
    }
    if (panel.isOpen) {
      panel.handleKey(event.code)
      audio.ui('tick')
      event.preventDefault()
      return
    }
    if (event.code === 'F6') {
      event.preventDefault()
      if (ended || dialogueView.isOpen || panel.isOpen) return
      const save = buildSave()
      if (save === null) {
        cycleView.showNote('Nothing to save yet')
        return
      }
      cycleView.showNote(writeSave(save) ? `Saved cycle ${sim.cycle.index}` : 'Could not save')
      return
    }
    if (event.code === 'F9') {
      event.preventDefault()
      const save = readSave()
      if (save === null) {
        cycleView.showNote('No readable save')
        return
      }
      beginRun(save)
      cycleView.showNote(`Loaded cycle ${save.simulation.cycle.index}`)
      return
    }
    if (event.code === 'KeyT') {
      if (talkGraph === null) {
        cycleView.showNote(
          nearbyLocation === null
            ? 'Nobody to talk to here \u00b7 the bar points at a thread'
            : `Nothing more at ${nearbyLocation.name} yet`,
        )
        event.preventDefault()
        return
      }
      dialogueView.show(dialogue.start(talkGraph.id))
      audio.ui('tick')
      event.preventDefault()
      return
    }
    if (event.code === 'KeyL') {
      if (activeInterior !== null) {
        if (!exitWithinReach()) {
          cycleView.showNote('Walk to the exit \u00b7 [L] leads out from the door')
        } else {
          exitInterior()
          audio.ui('confirm')
        }
      } else {
        const door = doorWithinReach()
        if (door === null) {
          cycleView.showNote('No door within reach \u00b7 the bar points at the nearest')
        } else {
          enterInterior(door)
          audio.ui('confirm')
        }
      }
      event.preventDefault()
      return
    }
    if (event.code === 'KeyE') {
      if (nearbyLocation === null) {
        cycleView.showNote('No job within reach \u00b7 the bar points at the nearest')
        event.preventDefault()
        return
      }
      if (sim.cycle.phase !== 'active') {
        cycleView.showNote('Roll the shift first \u00b7 [R]')
        event.preventDefault()
        return
      }
      if (sim.pool.remaining === 0) {
        cycleView.showNote('No dice left \u00b7 [Space] ends the shift')
        event.preventDefault()
        return
      }
      panel.open(nearbyLocation)
      audio.ui('tick')
      event.preventDefault()
      return
    }
    if (event.code === 'KeyR') {
      if (sim.cycle.phase === 'active') {
        cycleView.showNote(
          sim.pool.remaining === 0
            ? 'Out of dice \u00b7 [Space] ends the shift'
            : `${sim.pool.remaining} dice unspent \u00b7 [E] at a door`,
        )
      } else {
        if (sim.cycle.phase !== 'ready') sim.beginCycle()
        sim.roll()
        cycleView.showRoll(sim.cycle.index, sim.cycle.poolSize)
      }
      event.preventDefault()
      return
    }
    if (event.code === 'Space') {
      if (sim.cycle.phase === 'active' || sim.cycle.phase === 'ready') {
        const upkeep = sim.endCycle()
        cycleView.showUpkeep(upkeep)
        audio.ui('confirm')
        if (!upkeep.dead && upkeep.cycle >= sim.maxCycles) {
          // Surviving to the last cycle is not the win: a thread has to close.
          const drives = sim.drives.list()
          const closed = drives.filter((drive) => drive.complete).length
          endRun(
            closed === 0 ? 'SHIFT OVER' : 'SHIFT COMPLETE',
            closed === 0
              ? `The shift closed after ${sim.maxCycles} cycles with all ${drives.length} threads still open.`
              : `${closed}/${drives.length} threads closed in ${sim.maxCycles} cycles. The night can end here.`,
          )
        }
      } else {
        cycleView.showNote('Nothing to close \u00b7 [R] rolls the shift')
      }
      event.preventDefault()
    }
  })

  window.addEventListener('resize', () => renderer.resize())

  const loop = new Loop(
    SIM_STEP_SECONDS,
    (step) => {
      if (player !== null) {
        const blocked = titleView.isOpen || briefing.isOpen || ended || panel.isOpen || dialogueView.isOpen
        player.update(step, blocked ? ZERO_INPUT : input.sample(), basis)
        // The crowd walks whether or not the player is driving it: a street that
        // freezes whenever a panel opens reads as a diorama.
        crowd?.update(step, basis)
        ambient.setPaused(blocked || activeInterior !== null)
        ambient.update(step)
        followPlayer()
        refreshNearby()
      }
      renderer.rig.update(step)
    },
    (_alpha, frameMs) => {
      if (player !== null) {
        const floor = activeInterior === null ? 0 : activeInterior.floorY
        renderer.sprites.setPosition(player.instanceIndex, player.x, floor + player.bob, player.z)
        renderer.sprites.setSprite(player.instanceIndex, player.spriteId, player.facing.flip)
        renderer.sprites.commit()
        renderer.setFocus(player.x, floor + player.bob + 1.0, player.z)
      } else {
        renderer.clearFocus()
      }

      atmosphere.update(frameMs / 1000)
      renderer.render(frameMs / 1000)

      const { render } = renderer.info
      const metrics: FrameMetrics = {
        frameMs,
        drawCalls: render.calls,
        triangles: render.triangles,
        activeLights: renderer.activeLights,
        textureBytes: totalTextureBytes(),
      }

      budget.check(metrics)
      hud.update(metrics)
    },
  )

  loop.start()
  window.addEventListener('beforeunload', () => {
    loop.stop()
    input.dispose()
    audio.dispose()
  })

  if (import.meta.env.DEV) {
    // Every portrait on one sheet: a finished file can be checked without
    // finding the speaker who wears it.
    const portraitSheet = new PortraitSheet(portraitArt)
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyP' && !event.repeat) portraitSheet.toggle()
    })

    installDebugHandle({
      renderer,
      loop,
      hud,
      budget,
      stress,
      bus,
      input,
      sim,
      dialogue,
      ambient,
      atmosphere,
      audio,
      title: titleView,
      getDistrict: () => district,
      loadDistrict,
      auditSeeds: (seeds: readonly number[] = AUDIT_SEEDS) => auditSeeds(seeds),
      auditDistrict,
      getPlayer: () => player,
      getInterior: () => activeInterior,
      enterInterior: (plotId: string) => {
        const plot = district?.plots.find((entry) => entry.id === plotId)
        if (plot === undefined) return `no plot ${plotId}`
        const entered = enterInterior(plot)
        return entered === null ? `cannot enter ${plotId}` : `entered ${entered.id}`
      },
      exitInterior: () => {
        const left = exitInterior()
        return left === null ? 'not inside' : `left ${left.id}`
      },
      probe: (options) => probeFrame(renderer, options),
      teleport: (x: number, z: number) => {
        if (player === null) return 'no player'
        player.teleport(x, z)
        followPlayer()
        refreshNearby()
        renderer.rig.snap()
        return `player at ${x.toFixed(2)}, ${z.toFixed(2)}`
      },
      step: (move, steps = 1) => {
        if (player === null) return 'no player'
        const controller = player
        for (let index = 0; index < steps; index += 1) {
          controller.update(SIM_STEP_SECONDS, move, basis)
          followPlayer()
        }
        refreshNearby()
        renderer.rig.snap()
        return JSON.stringify({
          x: Number(controller.x.toFixed(2)),
          z: Number(controller.z.toFixed(2)),
          interior: activeInterior === null ? null : activeInterior.id,
        })
      },
    })

    const audit = auditSeeds(AUDIT_SEEDS)
    console.info(
      `[NIGHTSHIFT] M2 audit ${audit.pass ? 'PASS' : 'FAIL'}: ` +
        `${audit.distinct}/${audit.reports.length} distinct seeds, ` +
        `slowest generation ${audit.slowestMs}ms, total ${audit.totalMs}ms`,
    )
  }
}

bootstrap()
