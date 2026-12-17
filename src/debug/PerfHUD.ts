// On-screen performance readout (F3). Built before any game code (brief §7 M0).
import type { FrameMetrics } from './FrameBudget';

export class RollingStats {
  private readonly samples: { t: number; v: number }[] = [];

  constructor(private readonly windowMs: number) {}

  push(t: number, v: number): void {
    this.samples.push({ t, v });
    while (this.samples.length > 0 && (this.samples[0]?.t ?? t) <= t - this.windowMs) this.samples.shift();
  }

  summary(): { avg: number; max: number; fps: number } {
    if (this.samples.length === 0) return { avg: 0, max: 0, fps: 0 };
    let sum = 0;
    let max = 0;
    for (const s of this.samples) {
      sum += s.v;
      if (s.v > max) max = s.v;
    }
    return { avg: sum / this.samples.length, max, fps: this.samples.length };
  }
}

export class PerfHUD {
  private readonly el: HTMLPreElement;
  private readonly stats = new RollingStats(1000);
  private lastPaint = 0;
  private visible = true;
  /** Latest summary, readable by automation (window.__perf). */
  last: { fps: number; avgMs: number; maxMs: number; gpuMs: number | null } & FrameMetrics = {
    fps: 0,
    avgMs: 0,
    maxMs: 0,
    gpuMs: null,
    frameMs: 0,
    drawCalls: 0,
    triangles: 0,
    textureBytes: 0,
    activeLights: 0,
  };

  constructor(parent: HTMLElement) {
    this.el = document.createElement('pre');
    this.el.className = 'perf-hud';
    Object.assign(this.el.style, {
      position: 'fixed',
      bottom: '6px',
      right: '6px',
      margin: '0',
      padding: '6px 8px',
      font: '11px/1.35 ui-monospace, Consolas, monospace',
      color: '#b8ffcf',
      background: 'rgba(6, 8, 14, 0.78)',
      border: '1px solid rgba(120, 255, 180, 0.35)',
      zIndex: '1000',
      pointerEvents: 'none',
      whiteSpace: 'pre',
    } satisfies Partial<CSSStyleDeclaration>);
    parent.appendChild(this.el);
    window.addEventListener('keydown', (e) => {
      if (e.code === 'F3') {
        e.preventDefault();
        this.toggle();
      }
    });
  }

  toggle(): void {
    this.visible = !this.visible;
    this.el.style.display = this.visible ? 'block' : 'none';
  }

  update(m: FrameMetrics, gpuMs: number | null, nowMs: number): void {
    this.stats.push(nowMs, m.frameMs);
    const s = this.stats.summary();
    this.last = { ...m, fps: s.fps, avgMs: s.avg, maxMs: s.max, gpuMs };
    if (!this.visible || nowMs - this.lastPaint < 250) return;
    this.lastPaint = nowMs;
    this.el.textContent = [
      `fps   ${s.fps.toString().padStart(4)}`,
      `frame ${s.avg.toFixed(1).padStart(5)} ms  max ${s.max.toFixed(1)}`,
      `gpu   ${gpuMs === null ? '  n/a' : gpuMs.toFixed(2).padStart(5) + ' ms'}`,
      `calls ${m.drawCalls.toString().padStart(5)}`,
      `tris  ${m.triangles.toString().padStart(5)}`,
      `tex   ${(m.textureBytes / 1048576).toFixed(1).padStart(5)} MB`,
      `light ${m.activeLights.toString().padStart(5)}`,
    ].join('\n');
  }
}
