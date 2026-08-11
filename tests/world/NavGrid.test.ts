import { describe, expect, it } from 'vitest';
import type { BuildingBox } from '../../src/render/BuildingMesh';
import { NavGrid } from '../../src/world/NavGrid';

const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

describe('NavGrid', () => {
  it('marks a building footprint as blocked and the open ground as walkable', () => {
    const buildings: BuildingBox[] = [{ x: 0, z: 0, width: 4, depth: 4, height: 3 }];
    const nav = new NavGrid(buildings, bounds);
    expect(nav.isWalkable(0, 0)).toBe(false);
    expect(nav.isWalkable(8, 8)).toBe(true);
  });

  it('resolveMove blocks straight into a wall but slides along it', () => {
    const buildings: BuildingBox[] = [{ x: 2, z: 0, width: 4, depth: 4, height: 3 }];
    const nav = new NavGrid(buildings, bounds);
    // Approaching the building's west face head-on: x movement should be
    // rejected, z movement (sliding along the face) should still work.
    const [x, z] = nav.resolveMove(-1, 0, 5, 1);
    expect(x).toBeCloseTo(-1); // blocked in x
    expect(z).toBeCloseTo(1); // slides in z
  });

  it('treats cells outside the grid bounds as blocked', () => {
    const nav = new NavGrid([], bounds);
    expect(nav.isWalkable(1000, 1000)).toBe(false);
  });

  it('floodFillFrom reaches every open cell in an obstacle-free grid', () => {
    const nav = new NavGrid([], bounds);
    const { reached, totalWalkable } = nav.floodFillFrom(0, 0);
    expect(totalWalkable).toBeGreaterThan(0);
    expect(reached).toBe(totalWalkable);
  });

  it('floodFillFrom detects a sealed-off, unreachable pocket', () => {
    // A ring of buildings around (5,5) with no gap seals off the centre cell.
    const buildings: BuildingBox[] = [
      { x: 5, z: 4, width: 3, depth: 1, height: 3 }, // north
      { x: 5, z: 6, width: 3, depth: 1, height: 3 }, // south
      { x: 4, z: 5, width: 1, depth: 3, height: 3 }, // west
      { x: 6, z: 5, width: 1, depth: 3, height: 3 }, // east
    ];
    const nav = new NavGrid(buildings, bounds, 0.1);
    const { reached, totalWalkable } = nav.floodFillFrom(-9, -9);
    // The sealed pocket in the middle of the ring is walkable but unreachable
    // from spawn. Conservative cell rasterization narrows the true opening to
    // roughly the [5.0, 5.5) cell, so probe its centre rather than (5, 5).
    expect(nav.isWalkable(5.25, 5.25)).toBe(true);
    expect(reached).toBeLessThan(totalWalkable);
  });
});
