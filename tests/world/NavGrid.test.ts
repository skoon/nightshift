import { describe, expect, it } from 'vitest';
import { NavGrid } from '../../src/world/NavGrid';
import { Rng } from '../../src/core/Rng';

// 20 m × 20 m grid at 0.5 m cells, origin at (0, 0).
function grid(): NavGrid {
  return new NavGrid(40, 40, 0.5, 0, 0);
}

describe('NavGrid', () => {
  it('reports blocked cells after blockRect', () => {
    const g = grid();
    g.blockRect(5, 5, 7, 7);
    expect(g.isWalkable(6, 6)).toBe(false);
    expect(g.isWalkable(4.9, 6)).toBe(true);
    expect(g.isWalkable(-1, 6)).toBe(false);
  });

  it('routes A* around a wall', () => {
    const g = grid();
    g.blockRect(9, 0, 10, 15);
    const path = g.findPath({ x: 5, z: 5 }, { x: 15, z: 5 });
    expect(path).not.toBeNull();
    for (const p of path ?? []) expect(g.isWalkable(p.x, p.z)).toBe(true);
    expect(path?.some((p) => p.z > 15)).toBe(true);
  });

  it('never cuts a blocked corner diagonally', () => {
    const g = grid();
    g.blockRect(5, 5, 5.5, 5.5);
    const path = g.findPath({ x: 4.75, z: 4.75 }, { x: 5.75, z: 5.75 }) ?? [];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!;
      const b = path[i]!;
      if (a.x !== b.x && a.z !== b.z) {
        expect(g.isWalkable(a.x, b.z)).toBe(true);
        expect(g.isWalkable(b.x, a.z)).toBe(true);
      }
    }
  });

  it('returns null for an unreachable target', () => {
    const g = grid();
    g.blockRect(9, 0, 10, 20);
    expect(g.findPath({ x: 5, z: 5 }, { x: 15, z: 5 })).toBeNull();
  });

  it('slides along a wall when moving into it at 45°', () => {
    const g = grid();
    g.blockRect(10, 0, 12, 20);
    const end = g.moveCircle({ x: 9, z: 5 }, { x: 1, z: 1 }, 0.3);
    expect(end.x).toBeLessThanOrEqual(10 - 0.3 + 1e-9);
    expect(end.z).toBeCloseTo(6, 5);
  });

  it('never ends inside a blocked cell over a 10k-step random walk', () => {
    const g = grid();
    const r = Rng.fromSeed(11);
    for (let i = 0; i < 30; i++) {
      const x = r.int(1, 17);
      const z = r.int(1, 17);
      g.blockRect(x, z, x + r.int(1, 2), z + r.int(1, 2));
    }
    let p = { x: 0.6, z: 0.6 };
    g.unblockRect(0, 0, 1.5, 1.5);
    for (let i = 0; i < 10000; i++) {
      p = g.moveCircle(p, { x: r.range(-0.2, 0.2), z: r.range(-0.2, 0.2) }, 0.3);
      expect(g.circleClear(p, 0.3)).toBe(true);
    }
  });

  it('flood fills only the connected region', () => {
    const g = grid();
    g.blockRect(9, 0, 10, 20);
    const reach = g.floodFill(5, 5);
    expect(reach[g.index(g.cellX(5), g.cellZ(5))]).toBe(1);
    expect(reach[g.index(g.cellX(15), g.cellZ(5))]).toBe(0);
  });
});
