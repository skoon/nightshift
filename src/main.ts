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
import { AudioDirector } from './audio/AudioDirector'
import { EventBus, type GameEvents } from './core/EventBus'
import { Input, type MoveInput } from './core/Input'
import { Loop } from './core/Loop'
import { BenchScene } from './debug/BenchScene'
import { auditDistrict, auditSeeds } from './debug/DistrictAudit'
import { installDebugHandle } from './debug/DebugHandle'
import { DEFAULT_LIMITS, FrameBudget, type FrameMetrics } from './debug/FrameBudget'
import { PerfHUD } from './debug/PerfHUD'
import { StressTest } from './debug/StressTest'
import { Atmosphere, parseAtmosphere } from './render/Atmosphere'
import { Renderer } from './render/Renderer'
import { totalTextureBytes } from './render/TextureRegistry'
import { Ambient, parseBarkContent } from './narrative/Ambient'
import { DialogueDirector } from './narrative/DialogueGraph'
import { parseDialogueFile } from './narrative/DialogueSchema'
import { Random } from './sim/Random'
import { Simulation } from './sim/Simulation'
import type { LocationDefinition } from './sim/Slots'
import { AmbientView } from './ui/AmbientView'
import { DialogueView } from './ui/DialogueView'
import { CycleView } from './ui/CycleView'
import { HUD } from './ui/HUD'
import { SlotPanel } from './ui/SlotPanel'
import type { District, Plot } from './world/Block'
import { generateDistrict } from './world/DistrictGen'
import { DistrictView } from './world/DistrictView'
import { loadInteriors, type InteriorScene } from './world/Interior'
import { Player, type MoveBasis } from './world/Player'
import type { NavGrid } from './world/NavGrid'

const SIM_STEP_SECONDS = 1 / 60
const DEFAULT_SEED = 7
const AUDIT_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const BENCH_BUILDINGS = 300
const BENCH_SPRITES = 2000

/** Walk this close to a doorway to go in. */
const DOOR_RADIUS = 1.15
/** Walk this close to the exit pad to come back out. */
const EXIT_RADIUS = 0.95
/** How far into the street the player is placed when leaving. */
const EXIT_CLEARANCE = 1.6
/** After a transition, the player must walk this far away before it re-arms. */
const REARM_DISTANCE = 2.0
/** Close enough to a location for its slots to open. Beyond the 1.15 m door trigger. */
const NEAR_RADIUS = 2.6

const ZERO_INPUT: MoveInput = { forward: 0, right: 0 }

const DISTRICT_LIGHT = new Color(1.0, 0.68, 0.32)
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
  let player: Player | null = null
  let activeInterior: InteriorScene | null = null
  let outside: OutsideRef | null = null
  let doorArmed = true
  let exitArmed = false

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

  const dialogue = new DialogueDirector(
    bus,
    sim.resources,
    sim.clocks,
    sim.drives,
    dialogueGraphs,
    new Set(sim.locations.map((location) => location.id)),
  )
  const dialogueView = new DialogueView(dialogue)

  // The pool is filled from barks.json before the first frame, so ambient
  // chatter exists whether or not the optional proxy ever answers.
  const ambientView = new AmbientView()
  const ambient = new Ambient({
    content: parseBarkContent(barksJson),
    random: new Random(DEFAULT_SEED ^ 0x5bd1e995),
    onBark: (bark) => ambientView.show(bark),
  })

  let nearbyLocation: LocationDefinition | null = null
  let talkGraphId: string | null = null
  const locationByPlot = new Map(sim.locations.map((location) => [location.plot, location]))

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
    if (found?.id !== nearbyLocation?.id) {
      nearbyLocation = found
      cycleView.setNearby(found === null ? null : found.name)
    }

    // Re-checked every step, because a slot can unlock a thread while the
    // player is standing still in front of it.
    const talk = nearbyLocation === null ? null : dialogue.availableAt(nearbyLocation.id)
    const talkId = talk === null ? null : talk.id
    if (talkId !== talkGraphId) {
      talkGraphId = talkId
      cycleView.setTalk(talk === null ? null : talk.speaker)
    }
  }

  const followPlayer = (): void => {
    if (player === null) return
    const floor = activeInterior === null ? 0 : activeInterior.floorY
    renderer.rig.setTarget(player.x, floor + 1.2, player.z)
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
    followPlayer()
    renderer.rig.snap()
    doorArmed = false
    exitArmed = true
    console.info(`[NIGHTSHIFT] entered ${interior.title}`)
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
    followPlayer()
    renderer.rig.snap()
    outside = null
    doorArmed = false
    exitArmed = false
    console.info(`[NIGHTSHIFT] left ${previous.title}`)
    return previous
  }

  const updateTriggers = (): void => {
    if (player === null || district === null) return

    if (activeInterior === null) {
      let nearest: Plot | null = null
      let best = DOOR_RADIUS
      for (const plot of district.plots) {
        const distance = Math.hypot(player.x - plot.door.x, player.z - plot.door.z)
        if (distance < best) {
          best = distance
          nearest = plot
        }
      }
      if (nearest === null) {
        doorArmed = true
        return
      }
      if (doorArmed) enterInterior(nearest)
      return
    }

    const exitX = activeInterior.originX + activeInterior.exit.x
    const exitZ = activeInterior.originZ + activeInterior.exit.z
    const distance = Math.hypot(player.x - exitX, player.z - exitZ)
    if (distance > REARM_DISTANCE) {
      exitArmed = true
      return
    }
    if (exitArmed && distance < EXIT_RADIUS) exitInterior()
  }

  const loadDistrict = (seed: number): District => {
    const generated = generateDistrict(seed)
    view.build(generated, interiors)
    view.setLights(generated.lamps, DISTRICT_LIGHT)

    district = generated
    activeInterior = null
    outside = null
    doorArmed = false
    exitArmed = false

    const controller = new Player(generated.nav)
    controller.teleport(generated.spawn.x, generated.spawn.z)
    view.setLights(generated.lamps, DISTRICT_LIGHT)
    // Appended after the district props: beginning the batch again here would
    // discard every prop the view just added.
    const instance = renderer.sprites.add('player-s-idle', controller.x, 0, controller.z, { emissive: 0.5 })
    renderer.sprites.end()
    controller.attachSprite(instance)
    player = controller

    followPlayer()
    renderer.rig.snap()

    console.info(
      `[NIGHTSHIFT] district (seed ${seed}): ${generated.blocks.length} blocks, ` +
        `${generated.plots.length} plots, ${generated.props.length} props, ` +
        `${generated.lamps.length} lamps, ${generated.repairs} repairs`,
    )
    refreshNearby()
    ambient.onDistrictLoad()
    return generated
  }

  if (params.has('bench')) {
    const bench = new BenchScene(renderer.scene, renderer.sprites, renderer.buildings, renderer.lights)
    bench.build({ buildings: BENCH_BUILDINGS, sprites: BENCH_SPRITES })
    renderer.rig.setTarget(0, 2, 6)
    renderer.rig.snap()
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
    if (event.code === 'KeyM') {
      const muted = audio.toggleMute()
      cycleView.showNote(muted ? 'Sound off' : 'Sound on')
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
    if (event.code === 'KeyT') {
      if (nearbyLocation !== null && dialogue.active === null) {
        const graph = dialogue.availableAt(nearbyLocation.id)
        if (graph !== null) {
          dialogueView.show(dialogue.start(graph.id))
          audio.ui('tick')
          event.preventDefault()
        }
      }
      return
    }
    if (event.code === 'KeyE') {
      if (nearbyLocation !== null && sim.cycle.phase === 'active') {
        panel.open(nearbyLocation)
        audio.ui('tick')
        event.preventDefault()
      }
      return
    }
    if (event.code === 'KeyR') {
      if (sim.cycle.phase === 'idle' || sim.cycle.phase === 'ended') {
        sim.beginCycle()
        sim.roll()
        cycleView.showRoll(sim.cycle.index, sim.cycle.poolSize)
        event.preventDefault()
      }
      return
    }
    if (event.code === 'Space') {
      if (sim.cycle.phase === 'active' || sim.cycle.phase === 'ready') {
        const upkeep = sim.endCycle()
        cycleView.showUpkeep(upkeep)
        audio.ui('confirm')
        event.preventDefault()
      }
    }
  })

  window.addEventListener('resize', () => renderer.resize())

  const loop = new Loop(
    SIM_STEP_SECONDS,
    (step) => {
      if (player !== null) {
        player.update(step, panel.isOpen || dialogueView.isOpen ? ZERO_INPUT : input.sample(), basis)
        ambient.setPaused(panel.isOpen || dialogueView.isOpen || activeInterior !== null)
        ambient.update(step)
        updateTriggers()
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
          updateTriggers()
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
