/**
 * Every character, prop and sign in the game is one instance in here (§5).
 * Explicitly NOT THREE.Sprite — that does not batch and would blow the
 * ≤150 draw-call budget by M3.
 *
 * One SpriteBatch = one draw call, regardless of instance count.
 */

import {
  BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Sphere,
  Vector3,
  type Material,
} from 'three';
import type { Region } from './Atlas';
import { PIXELS_PER_METRE } from './Camera';

export interface SpriteHandle {
  readonly index: number;
}

export interface SpriteInit {
  readonly region: Region;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** World width/height in metres. Omit to derive from region pixels. */
  readonly width?: number;
  readonly height?: number;
  readonly emissive?: number;
  readonly tint?: readonly [number, number, number];
  readonly alpha?: number;
}

/** Sprite art is authored at exactly the camera's pixel density, so a sprite
 *  texel lands on precisely one screen texel and never resamples. */
const PPM = PIXELS_PER_METRE;

export class SpriteBatch {
  readonly mesh: Mesh;
  readonly #geometry: InstancedBufferGeometry;
  readonly #uvRect: InstancedBufferAttribute;
  readonly #params: InstancedBufferAttribute;
  readonly #offset: InstancedBufferAttribute;
  readonly #tint: InstancedBufferAttribute;
  readonly #free: number[] = [];
  #count = 0;

  constructor(
    material: Material,
    readonly capacity: number,
  ) {
    const g = new InstancedBufferGeometry();
    // Unit quad, origin at the sprite's feet so ground placement is trivial.
    // prettier-ignore
    g.setAttribute('position', new BufferAttribute(new Float32Array([
      -0.5, 0, 0,   0.5, 0, 0,   0.5, 1, 0,   -0.5, 1, 0,
    ]), 3));
    // prettier-ignore
    g.setAttribute('uv', new BufferAttribute(new Float32Array([
      0, 1,  1, 1,  1, 0,  0, 0,
    ]), 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);

    this.#uvRect = instAttr(capacity, 4);
    this.#params = instAttr(capacity, 4);
    this.#offset = instAttr(capacity, 3);
    this.#tint = instAttr(capacity, 4);
    g.setAttribute('aUvRect', this.#uvRect);
    g.setAttribute('aParams', this.#params);
    g.setAttribute('aOffset', this.#offset);
    g.setAttribute('aTint', this.#tint);
    g.instanceCount = 0;

    // Billboards are built in the vertex shader, so three cannot compute a
    // meaningful bounding volume. Give it a generous one and cull per-district
    // rather than per-sprite.
    g.boundingSphere = new Sphere(new Vector3(0, 0, 0), 10_000);

    this.#geometry = g;
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
  }

  get count(): number {
    return this.#count;
  }

  add(init: SpriteInit): SpriteHandle {
    const index = this.#free.pop() ?? this.#count++;
    if (index >= this.capacity) {
      throw new Error(`SpriteBatch: capacity ${this.capacity} exceeded`);
    }
    this.#geometry.instanceCount = this.#count;
    this.set(index, init);
    return { index };
  }

  set(index: number, init: SpriteInit): void {
    const r = init.region;
    this.#uvRect.setXYZW(index, r.uv[0], r.uv[1], r.uv[2], r.uv[3]);
    this.#params.setXYZW(
      index,
      init.width ?? r.w / PPM,
      init.height ?? r.h / PPM,
      init.emissive ?? 0,
      0,
    );
    this.#offset.setXYZ(index, init.x, init.y, init.z);
    const t = init.tint ?? [1, 1, 1];
    this.#tint.setXYZW(index, t[0], t[1], t[2], init.alpha ?? 1);
    this.#markAll();
  }

  move(h: SpriteHandle, x: number, y: number, z: number): void {
    this.#offset.setXYZ(h.index, x, y, z);
    this.#offset.needsUpdate = true;
  }

  /** Swap the atlas cell — this is how sprite animation advances. */
  setRegion(h: SpriteHandle, r: Region): void {
    this.#uvRect.setXYZW(h.index, r.uv[0], r.uv[1], r.uv[2], r.uv[3]);
    this.#uvRect.needsUpdate = true;
  }

  setEmissive(h: SpriteHandle, value: number): void {
    this.#params.setZ(h.index, value);
    this.#params.needsUpdate = true;
  }

  /** Collapse to zero size; the slot is reused by the next add(). */
  remove(h: SpriteHandle): void {
    this.#params.setXYZW(h.index, 0, 0, 0, 0);
    this.#params.needsUpdate = true;
    this.#free.push(h.index);
  }

  clear(): void {
    this.#count = 0;
    this.#free.length = 0;
    this.#geometry.instanceCount = 0;
  }

  dispose(): void {
    this.#geometry.dispose();
  }

  #markAll(): void {
    this.#uvRect.needsUpdate = true;
    this.#params.needsUpdate = true;
    this.#offset.needsUpdate = true;
    this.#tint.needsUpdate = true;
  }
}

function instAttr(capacity: number, itemSize: number): InstancedBufferAttribute {
  return new InstancedBufferAttribute(new Float32Array(capacity * itemSize), itemSize);
}
