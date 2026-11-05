/**
 * NIGHTSHIFT — bootstrap.
 *
 * Order matters: the performance harness is wired before any game code, so
 * nothing enters the project without being measured.
 *
 * `?seed=N` picks a district, `?bench=1` re-runs the M1 stress scene.
 */

import { EventBus, type GameEvents } from './core/EventBus'
import { Loop } from './core/Loop'
import { BenchScene } from './debug/BenchScene'
import { auditDistrict, auditSeeds } from './debug/DistrictAudit'
import { installDebugHandle } from './debug/DebugHandle'
import { DEFAULT_LIMITS, FrameBudget, type FrameMetrics } from './debug/FrameBudget'
import { PerfHUD } from './debug/PerfHUD'
import { StressTest } from './debug/StressTest'
import { Renderer } from './render/Renderer'
import { totalTextureBytes } from './render/TextureRegistry'
import type { District } from './world/Block'
import { generateDistrict } from './world/DistrictGen'
import { DistrictView } from './world/DistrictView'

const SIM_STEP_SECONDS = 1 / 60
const DEFAULT_SEED = 7
const AUDIT_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const BENCH_BUILDINGS = 300
const BENCH_SPRITES = 2000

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
  const view = new DistrictView(renderer.scene, renderer.sprites, renderer.buildings, renderer.lights)

  let district: District | null = null

  const loadDistrict = (seed: number): District => {
    const generated = generateDistrict(seed)
    view.build(generated)
    renderer.rig.setTarget(generated.spawn.x, 1.6, generated.spawn.z)
    renderer.rig.snap()
    district = generated
    console.info(
      `[NIGHTSHIFT] district (seed ${seed}): ${generated.blocks.length} blocks, ` +
        `${generated.plots.length} plots, ${generated.props.length} props, ` +
        `${generated.lamps.length} lamps, ${generated.repairs} repairs`,
    )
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

  window.addEventListener('resize', () => renderer.resize())

  const loop = new Loop(
    SIM_STEP_SECONDS,
    (step) => {
      // M3 owns the player; until then the camera is the only moving thing.
      renderer.rig.update(step)
    },
    (_alpha, frameMs) => {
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
  window.addEventListener('beforeunload', () => loop.stop())

  if (import.meta.env.DEV) {
    installDebugHandle({
      renderer,
      loop,
      hud,
      budget,
      stress,
      bus,
      getDistrict: () => district,
      loadDistrict,
      auditSeeds: (seeds: readonly number[] = AUDIT_SEEDS) => auditSeeds(seeds),
      auditDistrict,
    })

    const audit = auditSeeds(AUDIT_SEEDS)
    console.info(
      `[NIGHTSHIFT] M2 audit ${audit.pass ? 'PASS' : 'FAIL'}: ` +
        `${audit.distinct}/${audit.reports.length} distinct seeds, ` +
        `slowest generation ${audit.slowestMs}ms, total ${audit.totalMs}ms`,
    )
    for (const report of audit.reports) {
      console.info(
        `[NIGHTSHIFT]   seed ${String(report.seed).padStart(2)} · ` +
          `${report.blocks} blocks · ${report.plots} plots · ${report.props} props · ` +
          `${report.generationMs}ms · unreachable ${report.unreachableCells} · ` +
          `overlaps ${report.overlaps} · reach ${(report.reachableFraction * 100).toFixed(1)}% · ` +
          `${report.hash}`,
      )
    }
  }
}

bootstrap()
