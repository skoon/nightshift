// Watches per-frame metrics against the brief §2 budgets and reports the moment one is exceeded.

export interface FrameMetrics {
  frameMs: number;
  drawCalls: number;
  triangles: number;
  textureBytes: number;
  activeLights: number;
}

export type Metric = keyof FrameMetrics;

export interface Budget extends FrameMetrics {
  warmupMs: number;
  repeatReportMs: number;
}

export interface Violation {
  metric: Metric;
  value: number;
  limit: number;
}

const METRICS: readonly Metric[] = ['frameMs', 'drawCalls', 'triangles', 'textureBytes', 'activeLights'];

export function checkBudget(m: FrameMetrics, b: Budget): Violation[] {
  const out: Violation[] = [];
  for (const metric of METRICS) {
    if (m[metric] > b[metric]) out.push({ metric, value: m[metric], limit: b[metric] });
  }
  return out;
}

function format(v: Violation): string {
  const value = v.metric === 'frameMs' ? v.value.toFixed(1) : String(v.value);
  return `FrameBudget: ${v.metric} ${value} > ${v.limit}`;
}

export class FrameBudget {
  private readonly lastReport = new Map<Metric, number>();
  private warmupUntil = -Infinity;

  constructor(
    private readonly budget: Budget,
    private readonly report: (msg: string) => void = (msg) => console.error(msg),
  ) {}

  /** Frame time is ignored for `warmupMs` after this (shader compiles on scene change). */
  resetWarmup(nowMs: number): void {
    this.warmupUntil = nowMs + this.budget.warmupMs;
  }

  observe(m: FrameMetrics, nowMs: number): Violation[] {
    const violations = checkBudget(m, this.budget).filter((v) => v.metric !== 'frameMs' || nowMs >= this.warmupUntil);
    for (const v of violations) {
      const last = this.lastReport.get(v.metric);
      if (last === undefined || nowMs - last >= this.budget.repeatReportMs) {
        this.lastReport.set(v.metric, nowMs);
        this.report(format(v));
      }
    }
    return violations;
  }
}
