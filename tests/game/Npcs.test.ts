import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/Rng';
import { Crowd, WALKER_ARCHETYPE, sidewalkWaypoints, walkerFor } from '../../src/game/Npcs';
import { ARCHETYPES } from '../../src/narrative/barks';
import { PEDESTRIANS } from '../../src/art/characters';
import { TILE } from '../../src/world/DistrictGen';
import { NavGrid } from '../../src/world/NavGrid';

// 30 m × 30 m open square (0.5 m cells) with a wall down the middle, open at the top.
function arena(): NavGrid {
  const nav = new NavGrid(60, 60, 0.5, 0, 0);
  nav.blockRect(14.5, 5, 15.5, 30);
  return nav;
}
const WAYPOINTS = [
  { x: 3, z: 3 }, { x: 12, z: 25 }, { x: 27, z: 3 }, { x: 20, z: 27 }, { x: 5, z: 15 }, { x: 25, z: 15 }, { x: 15, z: 2 },
];
const walkers = (n: number) => Array.from({ length: n }, (_, i) => walkerFor(i));
const STEP = 1 / 60;

describe('walkers', () => {
  it('maps every pedestrian look to a bark archetype, and together they cover all 8', () => {
    for (const look of PEDESTRIANS) expect(ARCHETYPES).toContain(WALKER_ARCHETYPE[look.id.split('.')[0] as string]);
    expect(new Set(PEDESTRIANS.map((l) => WALKER_ARCHETYPE[l.id.split('.')[0] as string])).size).toBe(8);
  });

  it('cycles through the pedestrian looks', () => {
    expect(walkerFor(0).look).toBe(PEDESTRIANS[0]?.id);
    expect(walkerFor(PEDESTRIANS.length).look).toBe(PEDESTRIANS[0]?.id);
  });
});

describe('Crowd', () => {
  it('spawns one pedestrian per walker on a waypoint', () => {
    const crowd = new Crowd(arena(), WAYPOINTS, Rng.fromSeed(1), walkers(20));
    expect(crowd.pedestrians).toHaveLength(20);
    for (const p of crowd.pedestrians) expect(WAYPOINTS).toContainEqual(p.pos);
  });

  it('throws with fewer than two waypoints (nowhere to walk)', () => {
    expect(() => new Crowd(arena(), [{ x: 3, z: 3 }], Rng.fromSeed(1), walkers(3))).toThrow(/waypoints/);
  });

  it('plans every first path up front, then computes at most one path per step', () => {
    const crowd = new Crowd(arena(), WAYPOINTS, Rng.fromSeed(2), walkers(20));
    expect(crowd.pathsComputed).toBe(20);
    let last = crowd.pathsComputed;
    for (let i = 0; i < 3600; i++) {
      crowd.step(STEP);
      expect(crowd.pathsComputed - last).toBeLessThanOrEqual(1);
      last = crowd.pathsComputed;
    }
    expect(crowd.pathsComputed).toBeGreaterThan(40);
  });

  it('keeps everyone on walkable ground for a minute of walking', () => {
    const nav = arena();
    const crowd = new Crowd(nav, WAYPOINTS, Rng.fromSeed(3), walkers(20));
    for (let i = 0; i < 3600; i++) {
      crowd.step(STEP);
      for (const p of crowd.pedestrians) expect(nav.isWalkable(p.pos.x, p.pos.z), `${p.id} at ${p.pos.x},${p.pos.z}`).toBe(true);
    }
  });

  it('gets everyone walking: each pedestrian covers ground within a minute, around the wall', () => {
    const crowd = new Crowd(arena(), WAYPOINTS, Rng.fromSeed(4), walkers(20));
    const start = crowd.pedestrians.map((p) => ({ ...p.pos }));
    const travelled = new Array<number>(20).fill(0);
    for (let i = 0; i < 3600; i++) {
      crowd.step(STEP);
      crowd.pedestrians.forEach((p, k) => (travelled[k] = (travelled[k] as number) + Math.hypot(p.pos.x - p.prev.x, p.pos.z - p.prev.z)));
    }
    for (const t of travelled) expect(t).toBeGreaterThan(10);
    expect(crowd.pedestrians.some((p, k) => Math.sign(p.pos.x - 15) !== Math.sign((start[k] as { x: number }).x - 15))).toBe(true);
  });

  it('reports a moving direction while walking and stands still while waiting', () => {
    const crowd = new Crowd(arena(), WAYPOINTS, Rng.fromSeed(5), walkers(5));
    let sawWalk = false;
    for (let i = 0; i < 1200; i++) {
      crowd.step(STEP);
      for (const p of crowd.pedestrians) {
        const moved = Math.hypot(p.pos.x - p.prev.x, p.pos.z - p.prev.z) > 0;
        expect(p.walking).toBe(moved);
        if (moved) {
          sawWalk = true;
          expect(Math.hypot(p.dir.x, p.dir.z)).toBeCloseTo(1, 5);
        }
      }
    }
    expect(sawWalk).toBe(true);
  });

  it('is deterministic for a seed', () => {
    const run = () => {
      const c = new Crowd(arena(), WAYPOINTS, Rng.fromSeed(6), walkers(8));
      for (let i = 0; i < 900; i++) c.step(STEP);
      return c.pedestrians.map((p) => p.pos);
    };
    expect(run()).toEqual(run());
  });

  it('finds the nearest pedestrian within a radius', () => {
    const crowd = new Crowd(arena(), WAYPOINTS, Rng.fromSeed(7), walkers(10));
    const p = crowd.pedestrians[0]!;
    expect(crowd.nearest(p.pos, 0.5)?.id).toBeDefined();
    expect(crowd.nearest({ x: -100, z: -100 }, 5)).toBeNull();
  });
});

describe('sidewalkWaypoints', () => {
  it('returns walkable sidewalk cell centers, spaced apart, up to the cap', () => {
    const nav = new NavGrid(40, 40, 0.5, 0, 0);
    const tiles = new Uint8Array(40 * 40).fill(TILE.road);
    for (let cz = 0; cz < 40; cz++) for (const cx of [2, 3, 36, 37]) tiles[cz * 40 + cx] = TILE.sidewalk;
    nav.blockRect(1, 0, 2, 5); // a blocked stretch of the left sidewalk
    const pts = sidewalkWaypoints(tiles, 40, nav, Rng.fromSeed(1), 12, 3);
    expect(pts.length).toBeGreaterThan(4);
    expect(pts.length).toBeLessThanOrEqual(12);
    for (const p of pts) {
      expect(nav.isWalkable(p.x, p.z)).toBe(true);
      expect(tiles[nav.cellZ(p.z) * 40 + nav.cellX(p.x)]).toBe(TILE.sidewalk);
    }
    for (const a of pts) for (const b of pts) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(3);
  });
});
