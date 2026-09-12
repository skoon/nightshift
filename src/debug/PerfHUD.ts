import type { Metrics } from './FrameBudget.ts';
export class PerfHUD {
    readonly element = document.createElement('div');
    constructor() { this.element.id = 'perf'; document.body.append(this.element); }
    private last = 0;
    update(m: Metrics) { if (performance.now() - this.last < 250)
        return; this.last = performance.now(); this.element.textContent = `${Math.round(1000 / Math.max(1, m.ms))} FPS · ${m.ms.toFixed(1)} ms · ${m.calls} draws · ${(m.triangles / 1000).toFixed(1)}k tris · ${m.textureMB.toFixed(1)} MB tex · ${m.lights} lights`; }
}
