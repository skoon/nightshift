/**
 * Fixed-timestep loop.
 *
 * The simulation advances in whole 60 Hz steps no matter what the display does;
 * rendering receives an interpolation factor in [0,1). A dropped frame can
 * therefore never change a simulation outcome — it only delays it.
 */

export type SimStep = (stepSeconds: number) => void
export type RenderFrame = (alpha: number, frameMs: number) => void

/** Never simulate more than this much wall time in one frame (tab wake, hitches). */
const MAX_CATCH_UP_SECONDS = 0.25
/** Never run more than this many sim steps in one frame; drop time instead of spiralling. */
const MAX_STEPS_PER_FRAME = 8

export class Loop {
  private handle = 0
  private lastTimestamp = 0
  private accumulator = 0
  private running = false

  constructor(
    private readonly stepSeconds: number,
    private readonly onSim: SimStep,
    private readonly onRender: RenderFrame,
  ) {}

  get isRunning(): boolean {
    return this.running
  }

  start(): void {
    if (this.running) return
    this.running = true
    this.accumulator = 0
    this.lastTimestamp = performance.now()
    this.handle = requestAnimationFrame(this.tick)
  }

  stop(): void {
    if (!this.running) return
    this.running = false
    cancelAnimationFrame(this.handle)
  }

  private readonly tick = (timestamp: number): void => {
    if (!this.running) return

    const rawSeconds = (timestamp - this.lastTimestamp) / 1000
    this.lastTimestamp = timestamp
    const frameMs = rawSeconds * 1000

    this.accumulator += Math.min(rawSeconds, MAX_CATCH_UP_SECONDS)

    let steps = 0
    while (this.accumulator >= this.stepSeconds) {
      this.onSim(this.stepSeconds)
      this.accumulator -= this.stepSeconds
      steps += 1
      if (steps >= MAX_STEPS_PER_FRAME) {
        // Gave up catching up: discard the backlog rather than stalling further.
        this.accumulator = 0
        break
      }
    }

    this.onRender(this.accumulator / this.stepSeconds, frameMs)
    this.handle = requestAnimationFrame(this.tick)
  }
}
