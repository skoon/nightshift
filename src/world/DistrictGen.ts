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
      if (gx === 0 && gz === 0) continue; // spawn block stays open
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

  const extent = half * PITCH + PITCH / 2;
  const bounds: Bounds = { minX: -extent, maxX: extent, minZ: -extent, maxZ: extent };

  return { buildings, plots, spawn, bounds };
}
