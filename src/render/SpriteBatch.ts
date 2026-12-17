// Every character, prop and sign is one instance in an InstancedMesh (brief §5) — never THREE.Sprite.
// Removal swaps the last instance into the hole so the draw covers exactly `count` instances.
import * as THREE from 'three';
import type { AtlasFrame } from './Atlas';
import { worldMaterial } from './shaders/common';
import { spriteFragment, spriteVertex } from './shaders/sprite';

export type SpriteMode = 'billboard' | 'ground' | { yaw: number };
/** Neon signs only: steady, flickering on a per-sign hash, or broken (mostly dark, sputtering). */
export type SignState = 'steady' | 'flicker' | 'broken';
const SIGN_CODE: Record<SignState, number> = { steady: 0, flicker: 1, broken: 2 };

export interface SpriteInstance {
  x: number;
  y: number;
  z: number;
  frame: AtlasFrame;
  widthM: number;
  heightM: number;
  mode: SpriteMode;
  /** Multiplier on the emissive sheet (0 = no glow). */
  emissive: number;
  flipX: boolean;
  sign?: SignState;
  /** 1 = lit by ambient and point lights, 0 = fullbright (signs). */
  lit: number;
}

const MODE_BILLBOARD = -10;
const MODE_GROUND = -20;

export function packInstance(
  s: SpriteInstance,
  matrix: Float32Array,
  uv: Float32Array,
  params: Float32Array,
  slot: number,
): void {
  const m = slot * 16;
  matrix.fill(0, m, m + 16);
  matrix[m] = s.widthM;
  matrix[m + 5] = s.heightM;
  matrix[m + 10] = 1;
  matrix[m + 12] = s.x;
  matrix[m + 13] = s.y;
  matrix[m + 14] = s.z;
  matrix[m + 15] = 1;
  const u = slot * 4;
  uv[u] = s.frame.u0;
  uv[u + 1] = s.frame.v0;
  uv[u + 2] = s.frame.u1;
  uv[u + 3] = s.frame.v1;
  params[u] = s.mode === 'billboard' ? MODE_BILLBOARD : s.mode === 'ground' ? MODE_GROUND : s.mode.yaw;
  params[u + 1] = s.emissive;
  params[u + 2] = (s.flipX ? 1 : 0) + 2 * SIGN_CODE[s.sign ?? 'steady'];
  params[u + 3] = s.lit;
}

function quadGeometry(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

export class SpriteBatch {
  readonly mesh: THREE.InstancedMesh;
  private readonly uv: THREE.InstancedBufferAttribute;
  private readonly params: THREE.InstancedBufferAttribute;
  private readonly sprites: SpriteInstance[] = [];
  private readonly slotOf = new Map<number, number>();
  private readonly handleAt: number[] = [];
  private readonly freeHandles: number[] = [];
  private nextHandle = 0;
  private dirty = false;

  constructor(
    readonly name: string,
    textures: { color: THREE.Texture; emissive: THREE.Texture } | null,
    readonly capacity: number,
    dynamic: boolean,
  ) {
    const geo = quadGeometry();
    this.uv = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.params = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    geo.setAttribute('iUV', this.uv);
    geo.setAttribute('iParams', this.params);
    const material = worldMaterial({
      name: `sprites:${name}`,
      vertex: spriteVertex,
      fragment: spriteFragment,
      uniforms: {
        uAtlas: { value: textures?.color ?? null },
        uAtlasEmissive: { value: textures?.emissive ?? null },
      },
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geo, material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.name = `sprites:${name}`;
    const usage = dynamic ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage;
    this.mesh.instanceMatrix.setUsage(usage);
    this.uv.setUsage(usage);
    this.params.setUsage(usage);
  }

  get count(): number {
    return this.sprites.length;
  }

  add(s: SpriteInstance): number {
    if (this.sprites.length >= this.capacity) {
      throw new Error(`SpriteBatch ${this.name}: capacity ${this.capacity} exceeded`);
    }
    const handle = this.freeHandles.pop() ?? this.nextHandle++;
    const slot = this.sprites.length;
    this.sprites.push(s);
    this.slotOf.set(handle, slot);
    this.handleAt[slot] = handle;
    this.write(slot);
    return handle;
  }

  get(handle: number): SpriteInstance {
    return this.sprites[this.slot(handle)] as SpriteInstance;
  }

  set(handle: number, s: SpriteInstance): void {
    const slot = this.slot(handle);
    this.sprites[slot] = s;
    this.write(slot);
  }

  remove(handle: number): void {
    const slot = this.slot(handle);
    const last = this.sprites.length - 1;
    if (slot !== last) {
      const moved = this.handleAt[last] as number;
      this.sprites[slot] = this.sprites[last] as SpriteInstance;
      this.handleAt[slot] = moved;
      this.slotOf.set(moved, slot);
      this.write(slot);
    }
    this.sprites.pop();
    this.handleAt.pop();
    this.slotOf.delete(handle);
    this.freeHandles.push(handle);
    this.dirty = true;
  }

  clear(): void {
    for (const h of [...this.slotOf.keys()]) this.remove(h);
  }

  /** Uploads changed instance data; call once per frame after edits. */
  flush(): void {
    this.mesh.count = this.sprites.length;
    if (!this.dirty) return;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.uv.needsUpdate = true;
    this.params.needsUpdate = true;
    this.dirty = false;
  }

  private slot(handle: number): number {
    const slot = this.slotOf.get(handle);
    if (slot === undefined) throw new Error(`SpriteBatch ${this.name}: unknown handle ${handle}`);
    return slot;
  }

  private write(slot: number): void {
    packInstance(
      this.sprites[slot] as SpriteInstance,
      this.mesh.instanceMatrix.array as Float32Array,
      this.uv.array as Float32Array,
      this.params.array as Float32Array,
      slot,
    );
    this.dirty = true;
  }
}
