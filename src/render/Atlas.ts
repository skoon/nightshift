/**
 * One texture atlas, generated procedurally at load into a canvas.
 *
 * There are no image files in this project. Every sprite and facade is drawn
 * by code at boot, which keeps the texture budget (§2: ≤96 MB) trivially met,
 * makes time-to-interactive (§2: ≤5s) a non-issue, and lets the whole palette
 * be re-graded per cycle from one place.
 *
 * Each cell writes to two canvases with identical layout: albedo (RGBA, alpha
 * = cutout) and emissive (R = bloom mask). Materials sample both with the same
 * UV rect.
 */

import {
  ClampToEdgeWrapping,
  type ColorSpace,
  LinearSRGBColorSpace,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
} from 'three';
import { trackTexture } from '../debug/PerfHUD';

export interface Region {
  readonly name: string;
  /** Pixel rect within the atlas. */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Normalised uv rect: [u0, v0, du, dv]. */
  readonly uv: readonly [number, number, number, number];
}

export type DrawFn = (albedo: CanvasRenderingContext2D, emissive: CanvasRenderingContext2D) => void;

/** Shelf packer. Cells are small and mostly uniform; nothing cleverer is warranted. */
export class Atlas {
  readonly #albedo: HTMLCanvasElement;
  readonly #emissive: HTMLCanvasElement;
  readonly #actx: CanvasRenderingContext2D;
  readonly #ectx: CanvasRenderingContext2D;
  readonly #regions = new Map<string, Region>();

  #penX = 0;
  #penY = 0;
  #shelfH = 0;
  #texture: Texture | null = null;
  #emissiveTexture: Texture | null = null;

  constructor(readonly size = 1024) {
    this.#albedo = makeCanvas(size);
    this.#emissive = makeCanvas(size);
    this.#actx = ctx2d(this.#albedo);
    this.#ectx = ctx2d(this.#emissive);
    // Emissive defaults to black = no bloom.
    this.#ectx.fillStyle = '#000';
    this.#ectx.fillRect(0, 0, size, size);
  }

  has(name: string): boolean {
    return this.#regions.has(name);
  }

  get(name: string): Region {
    const r = this.#regions.get(name);
    if (!r) throw new Error(`Atlas: no region "${name}". Registered: ${[...this.#regions.keys()]}`);
    return r;
  }

  /** Draw a cell. `draw` receives contexts already translated to the cell origin. */
  add(name: string, w: number, h: number, draw: DrawFn): Region {
    if (this.#regions.has(name)) throw new Error(`Atlas: duplicate region "${name}"`);
    // 1px gutter stops neighbouring cells bleeding in under any filtering.
    const pad = 1;
    if (this.#penX + w + pad > this.size) {
      this.#penX = 0;
      this.#penY += this.#shelfH + pad;
      this.#shelfH = 0;
    }
    if (this.#penY + h + pad > this.size) {
      throw new Error(`Atlas: out of space adding "${name}" (${w}×${h}) to ${this.size}px atlas`);
    }

    const x = this.#penX;
    const y = this.#penY;
    this.#penX += w + pad;
    this.#shelfH = Math.max(this.#shelfH, h);

    for (const c of [this.#actx, this.#ectx]) {
      c.save();
      c.beginPath();
      c.rect(x, y, w, h);
      c.clip();
      c.translate(x, y);
      c.imageSmoothingEnabled = false;
    }
    draw(this.#actx, this.#ectx);
    this.#actx.restore();
    this.#ectx.restore();

    // Half-texel inset: at NearestFilter with a 480×270 target this is what
    // stops a sprite occasionally sampling its neighbour's edge column.
    const s = this.size;
    const region: Region = {
      name,
      x,
      y,
      w,
      h,
      uv: [(x + 0.5) / s, (y + 0.5) / s, (w - 1) / s, (h - 1) / s],
    };
    this.#regions.set(name, region);
    this.#texture = null;
    return region;
  }

  get texture(): Texture {
    if (!this.#texture) this.#texture = this.#makeTexture(this.#albedo, SRGBColorSpace);
    return this.#texture;
  }

  get emissiveTexture(): Texture {
    if (!this.#emissiveTexture) {
      this.#emissiveTexture = this.#makeTexture(this.#emissive, LinearSRGBColorSpace);
    }
    return this.#emissiveTexture;
  }

  #makeTexture(canvas: HTMLCanvasElement, colorSpace: ColorSpace): Texture {
    const t = new Texture(canvas);
    t.magFilter = NearestFilter;
    t.minFilter = NearestFilter;
    t.generateMipmaps = false;
    t.wrapS = ClampToEdgeWrapping;
    t.wrapT = ClampToEdgeWrapping;
    t.colorSpace = colorSpace;
    t.flipY = false;
    t.needsUpdate = true;
    trackTexture(t);
    return t;
  }

  /** Debug: dump the packed sheet so a critic can eyeball the art directly. */
  toDataURL(): string {
    return this.#albedo.toDataURL();
  }
}

/**
 * A standalone tiling texture. The ground needs RepeatWrapping, which an atlas
 * cell cannot give it, so it gets its own texture and its own draw call.
 */
export function createTileTexture(size: number, draw: DrawFn, repeat = 1): Texture {
  const canvas = makeCanvas(size);
  const ctx = ctx2d(canvas);
  draw(ctx, ctx);
  const t = new Texture(canvas);
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = SRGBColorSpace;
  t.flipY = false;
  t.needsUpdate = true;
  trackTexture(t);
  return t;
}

function makeCanvas(size: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d', { willReadFrequently: false });
  if (!ctx) throw new Error('Atlas: 2D canvas context unavailable');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}
