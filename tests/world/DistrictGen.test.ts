import { describe, expect, it } from 'vitest';
import { makeRng } from '../../src/render/art/generate';
import locationsData from '../../src/content/district-01/locations.json';
import { generateDistrict, type LocationSeed } from '../../src/world/DistrictGen';
import { NavGrid } from '../../src/world/NavGrid';

const locations = locationsData as LocationSeed[];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function boxesOverlap(
  a: { x: number; z: number; width: number; depth: number },
  b: { x: number; z: number; width: number; depth: number },
): boolean {
  const EPS = 1e-6;
  return (
    Math.abs(a.x - b.x) < (a.width + b.width) / 2 - EPS &&
    Math.abs(a.z - b.z) < (a.depth + b.depth) / 2 - EPS
  );
}

describe('DistrictGen', () => {
  it('is deterministic: same seed produces an identical district', () => {
    const a = generateDistrict(makeRng(42), locations);
    const b = generateDistrict(makeRng(42), locations);
    expect(a.buildings).toEqual(b.buildings);
    expect(a.plots).toEqual(b.plots);
    expect(a.bounds).toEqual(b.bounds);
  });

  it('ten seeds produce ten distinct districts', () => {
    const signatures = SEEDS.map((seed) => JSON.stringify(generateDistrict(makeRng(seed), locations).buildings));
    expect(new Set(signatures).size).toBe(SEEDS.length);
  });

  it('ten seeds: no overlapping building footprints', () => {
    for (const seed of SEEDS) {
      const { buildings } = generateDistrict(makeRng(seed), locations);
      for (let i = 0; i < buildings.length; i++) {
        for (let j = i + 1; j < buildings.length; j++) {
          expect(boxesOverlap(buildings[i]!, buildings[j]!)).toBe(false);
        }
      }
    }
  });

  it('ten seeds: fully walkable from spawn, no unreachable regions, plots clear', () => {
    const report: Array<{ seed: number; buildings: number; totalWalkable: number; reached: number }> = [];
    for (const seed of SEEDS) {
      const district = generateDistrict(makeRng(seed), locations);
      const nav = new NavGrid(district.buildings, district.bounds);
      const { reached, totalWalkable } = nav.floodFillFrom(district.spawn.x, district.spawn.z);
      report.push({ seed, buildings: district.buildings.length, totalWalkable, reached });
      expect(reached).toBe(totalWalkable);
      expect(totalWalkable).toBeGreaterThan(0);
      for (const plot of district.plots) {
        expect(nav.isWalkable(plot.x, plot.z)).toBe(true);
      }
    }
    // eslint-disable-next-line no-console
    console.log('[DistrictGen] walkability report:', JSON.stringify(report));
  });

  it('generates in under 400ms', () => {
    const start = performance.now();
    const district = generateDistrict(makeRng(9999), locations);
    new NavGrid(district.buildings, district.bounds);
    const elapsed = performance.now() - start;
    // eslint-disable-next-line no-console
    console.log(`[DistrictGen] generation + NavGrid build: ${elapsed.toFixed(2)}ms`);
    expect(elapsed).toBeLessThan(400);
  });
});
