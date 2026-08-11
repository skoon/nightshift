/**
 * §7 M0: displays frame time, draw calls, triangles, texture memory, active
 * lights. Plain DOM — it must not consume the frame budget it is measuring.
 * Toggle with F3.
 */

import type { WebGLRenderer } from 'three';
import { BUDGET, FrameBudget, type FrameSample } from './FrameBudget';

const ROWS = ['frame', 'fps', 'draws', 'tris', 'texmem', 'lights'] as const;
type Row = (typeof ROWS)[number];

export class PerfHUD {
  readonly #root: HTMLDivElement;
  readonly #cells = new Map<Row, HTMLSpanElement>();
  readonly #budget = new FrameBudget();
  readonly #history = new Float32Array(120);
  #cursor = 0;
  #visible = true;

  constructor(parent: HTMLElement = document.body) {
    this.#root = document.createElement('div');
    this.#root.style.cssText = [
      'position:fixed',
      'top:8px',
      'left:8px',
      'z-index:10',
      'font:11px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace',
      'color:#8ef',
      'background:rgba(4,6,12,.72)',
      'border:1px solid rgba(120,220,255,.22)',
      'padding:6px 9px',
      'pointer-events:none',
      'white-space:pre',
      'letter-spacing:.02em',
    ].join(';');

    for (const row of ROWS) {
      const line = document.createElement('div');
      const label = document.createElement('span');
      label.textContent = row.padEnd(7, ' ');
      label.style.opacity = '.55';
      const value = document.createElement('span');
      line.append(label, value);
      this.#root.append(line);
      this.#cells.set(row, value);
    }
    parent.append(this.#root);

    addEventListener('keydown', (e) => {
      if (e.code !== 'F3') return;
      e.preventDefault();
      this.#visible = !this.#visible;
      this.#root.style.display = this.#visible ? '' : 'none';
    });
  }

  /** Call once per rendered frame, after renderer.render(). */
  update(renderer: WebGLRenderer, frameMs: number, lights: number, now: number): void {
    this.#history[this.#cursor++ % this.#history.length] = frameMs;

    const info = renderer.info;
    const sample: FrameSample = {
      frameMs,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      textureBytes: estimateTextureBytes(renderer),
      lights,
    };
    const over = this.#budget.check(sample, now);
    if (!this.#visible) return;

    const avg = mean(this.#history);
    this.#set('frame', `${frameMs.toFixed(1)}ms  avg ${avg.toFixed(1)}`, over.has('frameMs'));
    this.#set('fps', `${avg > 0 ? (1000 / avg).toFixed(0) : '--'}`, false);
    this.#set('draws', `${sample.drawCalls} / ${BUDGET.drawCalls}`, over.has('drawCalls'));
    this.#set('tris', `${fmtK(sample.triangles)} / ${fmtK(BUDGET.triangles)}`, over.has('triangles'));
    this.#set(
      'texmem',
      `${fmtMB(sample.textureBytes)} / ${fmtMB(BUDGET.textureBytes)}`,
      over.has('textureBytes'),
    );
    this.#set('lights', `${sample.lights} / ${BUDGET.lights}`, over.has('lights'));
  }

  #set(row: Row, text: string, over: boolean): void {
    const cell = this.#cells.get(row);
    if (!cell) return;
    if (cell.textContent !== text) cell.textContent = text;
    const color = over ? '#ff5f6d' : '#8ef';
    if (cell.style.color !== color) cell.style.color = color;
  }
}

function mean(a: Float32Array): number {
  let sum = 0;
  let n = 0;
  for (const v of a) {
    if (v > 0) {
      sum += v;
      n++;
    }
  }
  return n === 0 ? 0 : sum / n;
}

const fmtK = (n: number): string => (n < 1000 ? `${n}` : `${(n / 1000).toFixed(0)}k`);
const fmtMB = (n: number): string => `${(n / 1048576).toFixed(1)}MB`;

/**
 * three exposes no byte counter, only `info.memory.textures` (a count).
 * We walk the renderer's tracked textures once per second and sum
 * width*height*bytesPerPixel*mipFactor.
 * ponytail: sampled estimate, not exact GPU residency — swap for
 * WEBGL_memory_info if browsers ever ship it.
 */
let texCache = { bytes: 0, at: -Infinity, count: -1 };
function estimateTextureBytes(renderer: WebGLRenderer): number {
  const count = renderer.info.memory.textures;
  const now = performance.now();
  if (count === texCache.count && now - texCache.at < 1000) return texCache.bytes;

  let bytes = 0;
  // `properties` is internal but is the only handle on live textures.
  const props = (renderer as unknown as { properties?: { get(o: object): unknown } }).properties;
  for (const tex of trackedTextures) {
    const img = tex.image as { width?: number; height?: number } | undefined;
    const w = img?.width ?? 0;
    const h = img?.height ?? 0;
    if (!w || !h) continue;
    const mip = tex.generateMipmaps ? 4 / 3 : 1;
    bytes += w * h * 4 * mip;
    void props;
  }
  texCache = { bytes, at: now, count };
  return bytes;
}

/**
 * three gives no enumerable texture registry, so textures register themselves
 * here via `trackTexture` when we create them. Anything we do not create
 * ourselves (there is very little) goes uncounted.
 */
const trackedTextures = new Set<{ image?: unknown; generateMipmaps: boolean }>();

export function trackTexture(tex: { image?: unknown; generateMipmaps: boolean }): void {
  trackedTextures.add(tex);
  texCache.count = -1;
}

export function untrackTexture(tex: { image?: unknown; generateMipmaps: boolean }): void {
  trackedTextures.delete(tex);
  texCache.count = -1;
}
