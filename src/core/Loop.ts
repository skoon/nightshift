/**
 * Fixed-timestep sim (60Hz) decoupled from render (§3). Rendering interpolates
 * via `alpha`. A dropped frame must never change simulation outcomes, so the
 * accumulator is clamped rather than allowed to spiral.
 */

import { realClock, type Clock } from './Clock';

export const SIM_HZ = 60;
export const SIM_STEP_MS = 1000 / SIM_HZ;

/** After a tab-switch the accumulator can hold seconds of work. Drop it. */
const MAX_ACCUM_MS = SIM_STEP_MS * 5;

export type StepFn = (dtSeconds: number) => void;
export type RenderFn = (alpha: number, frameMs: number) => void;

export class Loop {
  #accum = 0;
  #last = 0;
  #raf = 0;
  #running = false;

  constructor(
    private readonly step: StepFn,
    private readonly render: RenderFn,
    private readonly clock: Clock = realClock,
  ) {}

  start(): void {
    if (this.#running) return;
    this.#running = true;
    this.#last = this.clock.now();
    this.#accum = 0;
    const tick = (): void => {
      if (!this.#running) return;
      this.#raf = requestAnimationFrame(tick);
      this.frame();
    };
    this.#raf = requestAnimationFrame(tick);
  }

  stop(): void {
    this.#running = false;
    cancelAnimationFrame(this.#raf);
  }

  /** Exposed for tests: run exactly one frame against the injected clock. */
  frame(): void {
    const now = this.clock.now();
    const frameMs = now - this.#last;
    this.#last = now;

    this.#accum = Math.min(this.#accum + frameMs, MAX_ACCUM_MS);
    while (this.#accum >= SIM_STEP_MS) {
      this.step(SIM_STEP_MS / 1000);
      this.#accum -= SIM_STEP_MS;
    }
    this.render(this.#accum / SIM_STEP_MS, frameMs);
  }
}
