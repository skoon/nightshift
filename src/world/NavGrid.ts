/**
 * Coarse 2D collision grid (§4.4: 1 cell ≈ 0.5 m), rasterized from building
 * footprints only — no per-prop collision (§4.4 explicit).
 *
 * Headless: no three.js, no DOM. Testable with plain building boxes.
 */

import type { BuildingBox } from '../render/BuildingMesh';

/** §4.4: "1 cell ≈ 0.5m". */
export const CELL_SIZE = 0.5;

/** Half-width of the player's collision footprint, in metres. Keeps the
 *  character from clipping a corner even though the grid itself is coarse. */
export const PLAYER_RADIUS = 0.35;

export interface Bounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** Anything the player controller can collide against implements this. */
export interface MoveResolver {
  resolveMove(x: number, z: number, dx: number, dz: number): readonly [number, number];
}

export class NavGrid implements MoveResolver {
  readonly cols: number;
  readonly rows: number;
  readonly minX: number;
  readonly minZ: number;
  readonly #blocked: Uint8Array;

  constructor(
    buildings: readonly BuildingBox[],
    bounds: Bounds,
    private readonly radius = PLAYER_RADIUS,
  ) {
    this.minX = bounds.minX;
    this.minZ = bounds.minZ;
    this.cols = Math.max(1, Math.ceil((bounds.maxX - bounds.minX) / CELL_SIZE));
    this.rows = Math.max(1, Math.ceil((bounds.maxZ - bounds.minZ) / CELL_SIZE));
    this.#blocked = new Uint8Array(this.cols * this.rows);
    for (const b of buildings) this.#rasterize(b);
  }

  #colOf(x: number): number {
    return Math.floor((x - this.minX) / CELL_SIZE);
  }

  #rowOf(z: number): number {
    return Math.floor((z - this.minZ) / CELL_SIZE);
  }

  #rasterize(b: BuildingBox): void {
    const c0 = this.#colOf(b.x - b.width / 2);
    const c1 = this.#colOf(b.x + b.width / 2);
    const r0 = this.#rowOf(b.z - b.depth / 2);
    const r1 = this.#rowOf(b.z + b.depth / 2);
    const cLo = Math.max(0, c0);
    const cHi = Math.min(this.cols - 1, c1);
    const rLo = Math.max(0, r0);
    const rHi = Math.min(this.rows - 1, r1);
    for (let r = rLo; r <= rHi; r++) {
      for (let c = cLo; c <= cHi; c++) {
        this.#blocked[r * this.cols + c] = 1;
      }
    }
  }

  /** Cells outside the grid count as blocked — this is what keeps the player
   *  from wandering off the edge of the generated district. */
  isBlockedCell(c: number, r: number): boolean {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return true;
    return this.#blocked[r * this.cols + c] === 1;
  }

  /** The player is a small square, not a point, so corners of a footprint
   *  can't be clipped through. */
  isWalkable(x: number, z: number): boolean {
    const rad = this.radius;
    for (const [px, pz] of [
      [x - rad, z - rad],
      [x + rad, z - rad],
      [x - rad, z + rad],
      [x + rad, z + rad],
    ] as const) {
      if (this.isBlockedCell(this.#colOf(px), this.#rowOf(pz))) return false;
    }
    return true;
  }

  /** Axis-separated sliding collision: try the full move, then each axis
   *  alone, so walking into a wall at an angle slides along it instead of
   *  stopping dead. */
  resolveMove(x: number, z: number, dx: number, dz: number): readonly [number, number] {
    if (this.isWalkable(x + dx, z + dz)) return [x + dx, z + dz];
    if (this.isWalkable(x + dx, z)) return [x + dx, z];
    if (this.isWalkable(x, z + dz)) return [x, z + dz];
    return [x, z];
  }

  /** Flood fill from a world position. Used by the M2 acceptance test to
   *  prove every walkable cell is reachable from spawn, and available for
   *  future NPC reachability queries. */
  floodFillFrom(x: number, z: number): { reached: number; totalWalkable: number } {
    let totalWalkable = 0;
    for (let i = 0; i < this.#blocked.length; i++) if (this.#blocked[i] === 0) totalWalkable++;

    const startC = this.#colOf(x);
    const startR = this.#rowOf(z);
    if (this.isBlockedCell(startC, startR)) return { reached: 0, totalWalkable };

    const visited = new Uint8Array(this.#blocked.length);
    const stack = [startR * this.cols + startC];
    visited[stack[0]!] = 1;
    let reached = 0;
    while (stack.length > 0) {
      const idx = stack.pop()!;
      reached++;
      const c = idx % this.cols;
      const r = (idx / this.cols) | 0;
      for (const [nc, nr] of [
        [c + 1, r],
        [c - 1, r],
        [c, r + 1],
        [c, r - 1],
      ] as const) {
        if (nc < 0 || nr < 0 || nc >= this.cols || nr >= this.rows) continue;
        const nidx = nr * this.cols + nc;
        if (visited[nidx] === 1 || this.#blocked[nidx] === 1) continue;
        visited[nidx] = 1;
        stack.push(nidx);
      }
    }
    return { reached, totalWalkable };
  }
}
