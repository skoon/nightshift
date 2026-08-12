/**
 * Seeded street-grid + building generator (§7 M2).
 *
 * Same seed -> identical district: every random decision goes through the
 * `Rng` passed in by the caller (mulberry32 from render/art/generate.ts).
 * Never calls Math.random().
 *
 * Scale constraints carried over from the M1 placeholder in main.ts (learned
 * the hard way — see its comments): the orthographic camera only ever sees
 * ~30m x 17m of world, so the street grid pitch must stay tight (13m block +
 * 10m street) and building heights must stay mostly low (1-3 storeys, whole
 * multiples of the 3m facade tile) or the street is permanently occluded.
 */

import type { BuildingBox } from '../render/BuildingMesh';
import type { Rng } from '../render/art/generate';
import type { Bounds } from './NavGrid';

/** One authored location from content/district-01/locations.json. */
export interface LocationSeed {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly z: number;
}

/** A patch of ground guaranteed clear of building geometry so an authored
 *  interior's door can attach here. */
export interface ReservedPlot {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly z: number;
}

export interface District {
  readonly buildings: readonly BuildingBox[];
  readonly plots: readonly ReservedPlot[];
  readonly spawn: { readonly x: number; readonly z: number };
  readonly bounds: Bounds;
}

/** World metres. Kept identical to the M1 placeholder's tight pitch. */
export const BLOCK = 13;
export const STREET = 10;
export const PITCH = BLOCK + STREET;

/** Buildings never reach a block's outer edge — this guarantees a walkable
 *  "moat" ring around every block that always connects to the street grid,
 *  which is what makes the district flood-fill-reachable by construction. */
const EDGE_MARGIN = 1.5;
/** Minimum clearance kept between any two building footprints. */
const BUILD_GAP = 0.8;
/** Buildings never encroach within this distance of a reserved plot or the
 *  player spawn point. */
const PLOT_CLEARANCE = 2.2;

/** Half-count of blocks generated per axis, clamped so a district built
 *  around a widely-scattered location list doesn't balloon past what the
 *  tight-pitch camera constraint can afford. */
function gridHalf(locations: readonly LocationSeed[]): number {
  let maxAbs = PITCH;
  for (const l of locations) maxAbs = Math.max(maxAbs, Math.abs(l.x), Math.abs(l.z));
  return Math.min(6, Math.max(3, Math.ceil(maxAbs / PITCH) + 1));
}

function boxesClear(a: BuildingBox, bx: number, bz: number, bw: number, bd: number, gap: number): boolean {
  return Math.abs(a.x - bx) >= (a.width + bw) / 2 + gap || Math.abs(a.z - bz) >= (a.depth + bd) / 2 + gap;
}

export function generateDistrict(rng: Rng, locations: readonly LocationSeed[]): District {
  const spawn = { x: 0, z: 0 };
  const plots: ReservedPlot[] = locations.map((l) => ({ id: l.id, name: l.name, x: l.x, z: l.z }));
  const clearPoints: ReadonlyArray<{ x: number; z: number }> = [spawn, ...plots];

  const half = gridHalf(locations);
  const buildings: BuildingBox[] = [];

  const canPlace = (cand: BuildingBox): boolean => {
    for (const b of buildings) {
      if (!boxesClear(b, cand.x, cand.z, cand.width, cand.depth, BUILD_GAP)) return false;
    }
    for (const p of clearPoints) {
      const halfW = cand.width / 2 + PLOT_CLEARANCE;
      const halfD = cand.depth / 2 + PLOT_CLEARANCE;
      if (Math.abs(p.x - cand.x) < halfW && Math.abs(p.z - cand.z) < halfD) return false;
    }
    return true;
  };

  for (let gz = -half; gz <= half; gz++) {
    for (let gx = -half; gx <= half; gx++) {
      // The spawn block used to be skipped outright, which put the player in
      // an empty plaza with the nearest building a full PITCH (23 m) away —
      // buildings only ever showed up at the screen edges, no framing at all.
      // `canPlace` already keeps a PLOT_CLEARANCE ring open around `spawn`
      // (it's the first entry in `clearPoints`), same as it does for every
      // authored location plot, so this block can generate candidates like
      // any other and still guarantee the player doesn't spawn inside a wall.
      const bx = gx * PITCH;
      const bz = gz * PITCH;
      const innerHalf = BLOCK / 2 - EDGE_MARGIN;

      // Four candidate buildings per block, one per quadrant, jittered.
      for (let i = 0; i < 4; i++) {
        const qx = (i % 2) * innerHalf - innerHalf / 2;
        const qz = ((i / 2) | 0) * innerHalf - innerHalf / 2;
        const w = 3 + rng() * 2.2;
        const d = 3 + rng() * 2.2;
        const jx = (rng() - 0.5) * 1.0;
        const jz = (rng() - 0.5) * 1.0;
        const storeys = 1 + Math.floor(rng() * 3);
        const tower = rng() < 0.12 ? 2 + Math.floor(rng() * 4) : 0;

        // Clamp fully inside the block's inner square regardless of jitter —
        // this is what makes EDGE_MARGIN an actual guarantee rather than a
        // probabilistic one.
        const xLo = bx - innerHalf + w / 2;
        const xHi = bx + innerHalf - w / 2;
        const zLo = bz - innerHalf + d / 2;
        const zHi = bz + innerHalf - d / 2;
        const x = Math.min(Math.max(bx + qx + jx, xLo), xHi);
        const z = Math.min(Math.max(bz + qz + jz, zLo), zHi);

        const cand: BuildingBox = { x, z, width: w, depth: d, height: 3 * (storeys + tower) };
        if (canPlace(cand)) buildings.push(cand);
      }
    }
  }

  // Infill ring around the spawn block. PLOT_CLEARANCE is a per-axis box, not
  // a point, so `spawn`'s own clearance box (candidate half-size + 2.2 m, up
  // to ~3.65 m on each axis) already spans the full width of a centred
  // quadrant grid — that's why the 4-quadrant pass above still lands nothing
  // in the spawn block even now that it's allowed to run there, and it's the
  // real cause of "empty plaza, buildings only at the screen edges" (the
  // nearest building was a full PITCH away). Small buildings hugging the
  // block's own edge margin, just outside every clearance box, put a wall on
  // both sides of the player without needing to touch the authored plot
  // layout at all.
  {
    const innerHalf = BLOCK / 2 - EDGE_MARGIN;
    const ring: ReadonlyArray<readonly [number, number]> = [
      [-1, -1], [0, -1], [1, -1],
      [-1, 0], [1, 0],
      [-1, 1], [0, 1], [1, 1],
    ];
    for (const [sx, sz] of ring) {
      // Kiosk-scale, not full building-scale: PLOT_CLEARANCE (2.2 m) is a
      // per-axis box around spawn, so anything with a half-size over ~1.4 m
      // can't clear it and still fit inside the block's own edge margin —
      // there just isn't enough room. Small stalls/booths hugging the block
      // edge fit the gap and read fine at street scale anyway.
      const w = 1.6 + rng() * 0.8;
      const d = 1.6 + rng() * 0.8;
      const storeys = 1 + Math.floor(rng() * 2);
      const r = innerHalf - Math.max(w, d) / 2;
      const jx = (rng() - 0.5) * 0.4;
      const jz = (rng() - 0.5) * 0.4;
      const cand: BuildingBox = { x: sx * r + jx, z: sz * r + jz, width: w, depth: d, height: 3 * storeys };
      if (canPlace(cand)) buildings.push(cand);
    }
  }

  const extent = half * PITCH + PITCH / 2;
  const bounds: Bounds = { minX: -extent, maxX: extent, minZ: -extent, maxZ: extent };

  return { buildings, plots, spawn, bounds };
}
