/**
 * All buildings in a district merge into ONE geometry, therefore one draw call
 * (§2: ≤150 total). Facade variety comes from per-quad atlas UVs, not from
 * per-building materials.
 *
 * Each wall is subdivided into ~2 m tiles and every tile picks its own facade
 * cell, so a 40 m block never shows a visibly repeating texture even though it
 * is drawn from eight 32×32 tiles.
 */

import { BufferAttribute, BufferGeometry, Mesh, type Material } from 'three';
import type { Region } from './Atlas';

export interface BuildingBox {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

/** World metres per facade tile. A 48 px cell at 16 px/m is exactly 3 m, which
 *  is also one storey — so one tile is one floor of a building. */
export const TILE_M = 3;

export function buildBuildingGeometry(
  boxes: readonly BuildingBox[],
  facades: readonly Region[],
  roofs: readonly Region[],
  rand: () => number,
): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const quad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    r: Region,
  ): void => {
    const base = positions.length / 3;
    positions.push(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    for (let i = 0; i < 4; i++) normals.push(nx, ny, nz);
    const [u0, v0, du, dv] = r.uv;
    // v is flipped because the atlas texture is created with flipY = false.
    uvs.push(u0, v0 + dv, u0 + du, v0 + dv, u0 + du, v0, u0, v0);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const pickFacade = (): Region => facades[Math.floor(rand() * facades.length) % facades.length]!;

  for (const b of boxes) {
    const x0 = b.x - b.width / 2;
    const x1 = b.x + b.width / 2;
    const z0 = b.z - b.depth / 2;
    const z1 = b.z + b.depth / 2;
    const rows = Math.max(1, Math.round(b.height / TILE_M));
    const rowH = b.height / rows;

    // Only the two faces the fixed 45° camera can ever see are emitted for the
    // far sides — halves the triangle count for free (§5: the camera never
    // rotates, so the north and east walls are permanently hidden).
    const walls: Array<{ sx: number; sz: number; ex: number; ez: number; nx: number; nz: number }> = [
      { sx: x0, sz: z1, ex: x1, ez: z1, nx: 0, nz: 1 }, // +Z (front-left)
      { sx: x1, sz: z1, ex: x1, ez: z0, nx: 1, nz: 0 }, // +X (front-right)
    ];

    for (const w of walls) {
      const len = Math.hypot(w.ex - w.sx, w.ez - w.sz);
      const cols = Math.max(1, Math.round(len / TILE_M));
      for (let c = 0; c < cols; c++) {
        const t0 = c / cols;
        const t1 = (c + 1) / cols;
        const ax = w.sx + (w.ex - w.sx) * t0;
        const az = w.sz + (w.ez - w.sz) * t0;
        const bx = w.sx + (w.ex - w.sx) * t1;
        const bz = w.sz + (w.ez - w.sz) * t1;
        for (let r = 0; r < rows; r++) {
          const y0 = r * rowH;
          const y1 = y0 + rowH;
          quad(
            ax, y0, az,
            bx, y0, bz,
            bx, y1, bz,
            ax, y1, az,
            w.nx, 0, w.nz,
            pickFacade(),
          );
        }
      }
    }

    const roof = roofs[Math.floor(rand() * roofs.length) % roofs.length]!;
    // Wound z1 -> z0, NOT z0 -> z1. The z0-first order gives (B-A)×(C-A) =
    // (0,-1,0): a geometric normal pointing at the floor, so every roof in the
    // district was back-face culled and never drawn at all. The camera looks
    // down from 35°, so what showed through the hole was the background — the
    // "black diamond on top of every building" that survived three passes of
    // trying to fix it in the roof TEXTURE.
    quad(
      x0, b.height, z1,
      x1, b.height, z1,
      x1, b.height, z0,
      x0, b.height, z0,
      0, 1, 0,
      roof,
    );
  }

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setIndex(indices);
  g.computeBoundingSphere();
  return g;
}

export function buildBuildings(
  boxes: readonly BuildingBox[],
  facades: readonly Region[],
  roofs: readonly Region[],
  material: Material,
  rand: () => number,
): Mesh {
  const mesh = new Mesh(buildBuildingGeometry(boxes, facades, roofs, rand), material);
  mesh.matrixAutoUpdate = false;
  return mesh;
}
