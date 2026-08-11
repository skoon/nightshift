/**
 * Prop / sign scatter placement (§7 M2). Positions only — turning a spot into
 * a sprite means picking an atlas region, which is render-layer work owned by
 * main.ts. Keeping this headless makes it independently testable and keeps
 * world/ free of any three.js dependency.
 *
 * Deterministic: every random decision goes through the `Rng` passed in.
 */

import type { BuildingBox } from '../render/BuildingMesh';
import { PROP_SIZE, type PropKind, type Rng } from '../render/art/generate';
import type { Bounds } from './NavGrid';

export interface SignSpot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface PropSpot {
  readonly kind: PropKind;
  readonly x: number;
  readonly z: number;
}

export interface Scatter {
  readonly signs: readonly SignSpot[];
  readonly props: readonly PropSpot[];
}

const PROP_KINDS = Object.keys(PROP_SIZE) as PropKind[];

export interface ScatterOptions {
  /** [min, max] signs hung per building. */
  readonly signsPerBuilding?: readonly [number, number];
  /** Total loose street props (crates, vents, cables, ...) across the district. */
  readonly streetPropCount?: number;
}

/** §4.4: no per-prop collision — these are purely visual, so a prop landing
 *  close to a building is a cosmetic nit-pick, not a functional problem. A
 *  few placement retries keep the worst clipping out without needing a real
 *  collision pass. */
export function scatterProps(
  rng: Rng,
  buildings: readonly BuildingBox[],
  bounds: Bounds,
  opts: ScatterOptions = {},
): Scatter {
  const [signLo, signHi] = opts.signsPerBuilding ?? [1, 3];
  const streetPropCount = opts.streetPropCount ?? 140;

  const signs: SignSpot[] = [];
  for (const b of buildings) {
    const n = signLo + Math.floor(rng() * (signHi - signLo + 1));
    for (let i = 0; i < n; i++) {
      const onZ = rng() < 0.5;
      const y = 2 + rng() * Math.max(1, b.height - 4);
      signs.push({
        x: onZ ? b.x + (rng() - 0.5) * b.width * 0.7 : b.x + b.width / 2 + 0.35,
        y,
        z: onZ ? b.z + b.depth / 2 + 0.35 : b.z + (rng() - 0.5) * b.depth * 0.7,
      });
    }
  }

  const props: PropSpot[] = [];
  for (let i = 0; i < streetPropCount; i++) {
    const kind = PROP_KINDS[Math.floor(rng() * PROP_KINDS.length) % PROP_KINDS.length]!;
    let x = bounds.minX;
    let z = bounds.minZ;
    for (let attempt = 0; attempt < 4; attempt++) {
      x = bounds.minX + rng() * (bounds.maxX - bounds.minX);
      z = bounds.minZ + rng() * (bounds.maxZ - bounds.minZ);
      const inBuilding = buildings.some(
        (b) => Math.abs(b.x - x) < b.width / 2 + 0.4 && Math.abs(b.z - z) < b.depth / 2 + 0.4,
      );
      if (!inBuilding) break;
    }
    props.push({ kind, x, z });
  }

  return { signs, props };
}
