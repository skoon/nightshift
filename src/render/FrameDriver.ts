// One frame of the full pipeline plus metrics: world pass → post → blit, then budget + HUD.
import type * as THREE from 'three';
import budgetJson from '../config/budget.json';
import { FrameBudget, type Budget, type FrameMetrics } from '../debug/FrameBudget';
import { PerfHUD } from '../debug/PerfHUD';
import type { IsoCamera } from './Camera';
import type { LightPool } from './Lighting';
import { PostFX, type GradeParams } from './PostFX';
import type { Renderer } from './Renderer';
import { shared } from './shaders/common';
import { totalTextureBytes } from './TextureRegistry';

declare global {
  interface Window {
    __perf?: PerfHUD['last'];
    __bench?: { measureFrameCost(n?: number): { meanMs: number; p95Ms: number; maxMs: number; frames: number } };
  }
}

export class FrameDriver {
  readonly post: PostFX;
  readonly hud: PerfHUD;
  readonly budget: FrameBudget;
  private lastT: number | null = null;

  constructor(
    readonly renderer: Renderer,
    readonly lights: LightPool,
    ui: HTMLElement,
  ) {
    this.post = new PostFX(renderer);
    this.hud = new PerfHUD(ui);
    this.budget = new FrameBudget(budgetJson as Budget);
    this.budget.resetWarmup(performance.now());
  }

  /** Renders a frame. Lights must already be requested for this frame. */
  draw(scene: THREE.Scene, cam: IsoCamera, grade: GradeParams, timeS: number, nowMs: number): FrameMetrics {
    const r = this.renderer;
    r.beginFrame();
    shared.uTime.value = timeS;
    this.lights.commit(cam.focus, 0);
    r.renderWorld(scene, cam.camera);
    this.post.render(grade, timeS, cam);
    const info = r.three.info.render;
    const m: FrameMetrics = {
      frameMs: this.lastT === null ? 0 : nowMs - this.lastT,
      drawCalls: info.calls,
      triangles: info.triangles,
      textureBytes: totalTextureBytes(),
      activeLights: this.lights.activeCount,
    };
    this.lastT = nowMs;
    this.budget.observe(m, nowMs);
    this.hud.update(m, null, nowMs);
    window.__perf = this.hud.last;
    return m;
  }

  /**
   * True per-frame cost independent of vsync and rAF throttling: renders n frames back to back,
   * forcing GPU completion after each with a 1-pixel readback.
   */
  measureFrameCost(
    n: number,
    frame: (i: number) => void,
  ): { meanMs: number; p95Ms: number; maxMs: number; frames: number } {
    const times: number[] = [];
    for (let i = 0; i < n; i++) {
      const t0 = performance.now();
      frame(i);
      this.post.syncReadback();
      times.push(performance.now() - t0);
    }
    const sorted = [...times].sort((a, b) => a - b);
    const mean = times.reduce((a, b) => a + b, 0) / n;
    return {
      meanMs: +mean.toFixed(3),
      p95Ms: +(sorted[Math.floor(n * 0.95)] ?? 0).toFixed(3),
      maxMs: +(sorted[n - 1] ?? 0).toFixed(3),
      frames: n,
    };
  }

  resetWarmup(): void {
    this.budget.resetWarmup(performance.now());
    this.lastT = null;
  }
}
