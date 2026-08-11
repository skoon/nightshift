/**
 * Budget enforcement (§2). Logs a console error the moment any ceiling is
 * exceeded. Deliberately noisy once, then rate-limited so a sustained
 * violation does not drown the console.
 */

export interface FrameSample {
  readonly frameMs: number;
  readonly drawCalls: number;
  readonly triangles: number;
  readonly textureBytes: number;
  readonly lights: number;
}

export const BUDGET = {
  frameMs: 33.3,
  drawCalls: 150,
  triangles: 120_000,
  textureBytes: 96 * 1024 * 1024,
  lights: 8,
} as const;

type BudgetKey = keyof typeof BUDGET;

const LABEL: Record<BudgetKey, string> = {
  frameMs: 'frame time (ms)',
  drawCalls: 'draw calls',
  triangles: 'triangles',
  textureBytes: 'texture bytes',
  lights: 'active dynamic lights',
};

/** Frame time is spiky; one long frame is not a budget failure. */
const FRAME_MS_STREAK = 8;

export class FrameBudget {
  #lastLog = new Map<BudgetKey, number>();
  #frameOverStreak = 0;
  readonly #violations = new Set<BudgetKey>();
  readonly #cooldownMs = 2000;

  /** Returns the keys currently over budget, and logs new violations. */
  check(sample: FrameSample, now: number): ReadonlySet<BudgetKey> {
    this.#violations.clear();

    this.#frameOverStreak = sample.frameMs > BUDGET.frameMs ? this.#frameOverStreak + 1 : 0;
    if (this.#frameOverStreak >= FRAME_MS_STREAK) this.#flag('frameMs', sample.frameMs, now);

    if (sample.drawCalls > BUDGET.drawCalls) this.#flag('drawCalls', sample.drawCalls, now);
    if (sample.triangles > BUDGET.triangles) this.#flag('triangles', sample.triangles, now);
    if (sample.textureBytes > BUDGET.textureBytes) this.#flag('textureBytes', sample.textureBytes, now);
    if (sample.lights > BUDGET.lights) this.#flag('lights', sample.lights, now);

    return this.#violations;
  }

  #flag(key: BudgetKey, value: number, now: number): void {
    this.#violations.add(key);
    const last = this.#lastLog.get(key) ?? -Infinity;
    if (now - last < this.#cooldownMs) return;
    this.#lastLog.set(key, now);
    console.error(
      `[FrameBudget] ${LABEL[key]} over budget: ${Math.round(value * 10) / 10} > ${BUDGET[key]}`,
    );
  }
}
