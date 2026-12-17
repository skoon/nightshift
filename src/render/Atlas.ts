// Texture atlas drawn by code. Each entry gets a color region and the same region in a parallel
// emissive sheet, so one UV rect addresses both (neon = emissive texture + bloom, brief §2).
import * as THREE from 'three';
import { ShelfPacker } from './ShelfPacker';
import { registerTexture } from './TextureRegistry';

export type Ctx2D = CanvasRenderingContext2D;

export interface AtlasFrame {
  /** UVs with v measured from the top (textures use flipY = false). */
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  /** Size in texels. */
  w: number;
  h: number;
  x: number;
  y: number;
}

export type DrawFn = (color: Ctx2D, emissive: Ctx2D) => void;

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: Ctx2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  if (!ctx) throw new Error('Atlas: 2D canvas context unavailable');
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

export class Atlas {
  private readonly packer: ShelfPacker;
  private readonly frames = new Map<string, AtlasFrame>();
  readonly color: { canvas: HTMLCanvasElement; ctx: Ctx2D };
  readonly emissive: { canvas: HTMLCanvasElement; ctx: Ctx2D };
  private built: { color: THREE.CanvasTexture; emissive: THREE.CanvasTexture } | null = null;

  constructor(
    readonly name: string,
    readonly width: number,
    readonly height: number,
  ) {
    this.packer = new ShelfPacker(width, height, 1);
    this.color = makeCanvas(width, height);
    this.emissive = makeCanvas(width, height);
    this.emissive.ctx.fillStyle = '#000';
    this.emissive.ctx.fillRect(0, 0, width, height);
  }

  add(name: string, w: number, h: number, draw: DrawFn): AtlasFrame {
    if (this.frames.has(name)) throw new Error(`Atlas ${this.name}: duplicate frame "${name}"`);
    if (this.built) throw new Error(`Atlas ${this.name}: already built, cannot add "${name}"`);
    const { x, y } = this.packer.place(w, h);
    for (const c of [this.color.ctx, this.emissive.ctx]) {
      c.save();
      c.translate(x, y);
      c.beginPath();
      c.rect(0, 0, w, h);
      c.clip();
    }
    draw(this.color.ctx, this.emissive.ctx);
    this.color.ctx.restore();
    this.emissive.ctx.restore();
    const f: AtlasFrame = {
      u0: x / this.width,
      v0: y / this.height,
      u1: (x + w) / this.width,
      v1: (y + h) / this.height,
      w,
      h,
      x,
      y,
    };
    this.frames.set(name, f);
    return f;
  }

  has(name: string): boolean {
    return this.frames.has(name);
  }

  frame(name: string): AtlasFrame {
    const f = this.frames.get(name);
    if (!f) throw new Error(`Atlas ${this.name}: unknown frame "${name}"`);
    return f;
  }

  names(): string[] {
    return [...this.frames.keys()];
  }

  build(): { color: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
    if (this.built) return this.built;
    const mk = (canvas: HTMLCanvasElement, label: string): THREE.CanvasTexture => {
      const t = new THREE.CanvasTexture(canvas);
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.flipY = false;
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = THREE.ClampToEdgeWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.needsUpdate = true;
      registerTexture(`atlas:${this.name}.${label}`, this.width, this.height, 4, false);
      return t;
    };
    this.built = { color: mk(this.color.canvas, 'color'), emissive: mk(this.emissive.canvas, 'emissive') };
    return this.built;
  }
}
