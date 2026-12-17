// Fixed-timestep simulation decoupled from rendering (brief §3).
// The sim always advances in whole 1/hz steps, so how frames are split never changes outcomes.

const EPS = 1e-6;

export interface LoopOptions {
  hz: number;
  /** Longest real gap counted per tick; a backgrounded tab doesn't trigger a catch-up burst. */
  maxFrameMs: number;
  step(dtS: number): void;
  render(alpha: number, nowMs: number): void;
}

export class Loop {
  private readonly stepMs: number;
  private last: number | null = null;
  private acc = 0;
  private raf = 0;

  constructor(private readonly o: LoopOptions) {
    this.stepMs = 1000 / o.hz;
  }

  tick(nowMs: number): void {
    if (this.last === null) this.last = nowMs;
    const frame = Math.min(nowMs - this.last, this.o.maxFrameMs);
    this.last = nowMs;
    this.acc += Math.max(0, frame);
    const dtS = this.stepMs / 1000;
    // EPS absorbs float drift so exactly n steps' worth of time yields n steps.
    while (this.acc + EPS >= this.stepMs) {
      this.o.step(dtS);
      this.acc = Math.max(0, this.acc - this.stepMs);
    }
    this.o.render(this.acc / this.stepMs, nowMs);
  }

  start(): void {
    const frame = (t: number): void => {
      this.raf = requestAnimationFrame(frame);
      this.tick(t);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.last = null;
    this.acc = 0;
  }
}
