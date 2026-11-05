/**
 * NIGHTSHIFT — bootstrap.
 *
 * Order matters: the performance harness is wired before any game code, so
 * nothing enters the project without being measured.
 */

import { EventBus, type GameEvents } from './core/EventBus'
import { Loop } from './core/Loop'
import { BenchScene } from './debug/BenchScene'
import { installDebugHandle } from './debug/DebugHandle'
import { DEFAULT_LIMITS, FrameBudget, type FrameMetrics } from './debug/FrameBudget'
import { PerfHUD } from './debug/PerfHUD'
import { StressTest } from './debug/StressTest'
import { Renderer } from './render/Renderer'
import { totalTextureBytes } from './render/TextureRegistry'

const SIM_STEP_SECONDS = 1 / 60

const BENCH_BUILDINGS = 300
const BENCH_SPRITES = 2000

function bootstrap(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas')
  if (canvas === null) throw new Error('NIGHTSHIFT: #game-canvas missing from index.html')

  const bus = new EventBus<GameEvents>()
  const renderer = new Renderer(canvas)
  const hud = new PerfHUD()
  const budget = new FrameBudget(DEFAULT_LIMITS, bus)
  const stress = new StressTest(renderer.scene)
  const bench = new BenchScene(renderer.scene, renderer.sprites, renderer.buildings, renderer.lights)

  bench.build({ buildings: BENCH_BUILDINGS, sprites: BENCH_SPRITES })
  renderer.rig.setTarget(0, 2, 6)
  renderer.rig.snap()

  bus.on('budget:violation', ({ metric }) => hud.flagViolation(metric))
  bus.on('budget:recovered', ({ metric }) => hud.clearViolation(metric))

  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyB' && !event.repeat) stress.toggle()
  })

  window.addEventListener('resize', () => renderer.resize())

  const loop = new Loop(
    SIM_STEP_SECONDS,
    (step) => {
      // M4 owns simulation; for now the camera is the only thing that moves.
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

  console.info(
    `[NIGHTSHIFT] M1 bench: ${BENCH_BUILDINGS} boxes, ${BENCH_SPRITES} sprites, ` +
      `${renderer.atlas.width}x${renderer.atlas.height} atlas`,
  )

  if (import.meta.env.DEV) {
    installDebugHandle({ renderer, loop, hud, budget, stress, bus })
  }
}

bootstrap()
