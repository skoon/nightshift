// All buildings of a scene in one InstancedMesh of a unit box (base at y = 0, no bottom face).
import * as THREE from 'three';
import { worldMaterial } from './shaders/common';
import { buildingFragment, buildingVertex } from './shaders/building';

export interface BuildingInstance {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  y0: number;
  facade: number;
  roof: number;
  seed: number;
  /** Fraction of windows lit, 0..1. */
  lit: number;
  /** Interior rooms draw only their far walls, seen from inside. */
  interior: boolean;
}

export function packBuilding(
  b: BuildingInstance,
  matrix: Float32Array,
  style: Float32Array,
  mode: Float32Array,
  slot: number,
): void {
  const m = slot * 16;
  matrix.fill(0, m, m + 16);
  matrix[m] = b.w;
  matrix[m + 5] = b.h;
  matrix[m + 10] = b.d;
  matrix[m + 12] = b.x;
  matrix[m + 13] = b.y0;
  matrix[m + 14] = b.z;
  matrix[m + 15] = 1;
  const s = slot * 4;
  style[s] = b.facade;
  style[s + 1] = b.roof;
  style[s + 2] = b.seed;
  style[s + 3] = b.lit;
  mode[slot] = b.interior ? 1 : 0;
}

/** Unit box x,z ∈ [-0.5, 0.5], y ∈ [0, 1], five faces with flat normals. */
export function boxGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const face = (corners: number[][], n: number[]): void => {
    const start = pos.length / 3;
    for (const c of corners) {
      pos.push(...c);
      nor.push(...n);
    }
    idx.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  const a = -0.5;
  const b = 0.5;
  face([[b, 0, b], [b, 0, a], [b, 1, a], [b, 1, b]], [1, 0, 0]);
  face([[a, 0, a], [a, 0, b], [a, 1, b], [a, 1, a]], [-1, 0, 0]);
  face([[a, 0, b], [b, 0, b], [b, 1, b], [a, 1, b]], [0, 0, 1]);
  face([[b, 0, a], [a, 0, a], [a, 1, a], [b, 1, a]], [0, 0, -1]);
  face([[a, 1, b], [b, 1, b], [b, 1, a], [a, 1, a]], [0, 1, 0]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

export class BuildingBatch {
  readonly mesh: THREE.InstancedMesh;
  private readonly style: THREE.InstancedBufferAttribute;
  private readonly mode: THREE.InstancedBufferAttribute;

  constructor(
    textures: { color: THREE.Texture; emissive: THREE.Texture } | null,
    readonly capacity: number,
  ) {
    const geo = boxGeometry();
    this.style = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.mode = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
    geo.setAttribute('iStyle', this.style);
    geo.setAttribute('iMode', this.mode);
    const material = worldMaterial({
      name: 'buildings',
      vertex: buildingVertex,
      fragment: buildingFragment,
      uniforms: {
        uFacade: { value: textures?.color ?? null },
        uFacadeEmissive: { value: textures?.emissive ?? null },
      },
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geo, material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'buildings';
  }

  setAll(buildings: readonly BuildingInstance[]): void {
    if (buildings.length > this.capacity) {
      throw new Error(`BuildingBatch: ${buildings.length} buildings exceed capacity ${this.capacity}`);
    }
    const m = this.mesh.instanceMatrix.array as Float32Array;
    const s = this.style.array as Float32Array;
    const md = this.mode.array as Float32Array;
    buildings.forEach((b, i) => packBuilding(b, m, s, md, i));
    this.mesh.count = buildings.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.style.needsUpdate = true;
    this.mode.needsUpdate = true;
  }
}
