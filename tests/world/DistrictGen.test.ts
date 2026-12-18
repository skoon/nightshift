import { afterAll, describe, expect, it } from 'vitest';
import params from '../../src/content/district-01/district.json';
import { districtById, DISTRICTS } from '../../src/content';
import { generateDistrict, type DistrictParams, type PlotRequest } from '../../src/world/DistrictGen';

const PLOT_REQUESTS = districtById('district-01').plotRequests;

const P = params as DistrictParams;
const plots: PlotRequest[] = [
  { id: 'a-door', kind: 'door' },
  { id: 'b-door', kind: 'door' },
  { id: 'c-door', kind: 'door' },
  { id: 'd-door', kind: 'door' },
  { id: 'e-stall', kind: 'stall' },
  { id: 'f-stall', kind: 'stall' },
  { id: 'g-kiosk', kind: 'kiosk' },
  { id: 'h-kiosk', kind: 'kiosk' },
  { id: 'i-door', kind: 'door' },
  { id: 'j-door', kind: 'door' },
  { id: 'k-door', kind: 'door' },
  { id: 'l-kiosk', kind: 'kiosk' },
];
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const genTimes: string[] = [];

describe('generateDistrict', () => {
  afterAll(() => console.info(`district generation times\n${genTimes.join('\n')}`));

  it('produces an identical district for the same seed', () => {
    const a = generateDistrict(5, P, plots);
    const b = generateDistrict(5, P, plots);
    expect(a.buildings).toEqual(b.buildings);
    expect(a.props).toEqual(b.props);
    expect(a.plots).toEqual(b.plots);
    expect(Array.from(a.tiles)).toEqual(Array.from(b.tiles));
    expect(Array.from(a.nav.blocked)).toEqual(Array.from(b.nav.blocked));
  });

  it('places all twelve authored locations in the shipped district and spawns at the Vent', () => {
    const d = generateDistrict(P.seed, P, PLOT_REQUESTS);
    expect(d.plots).toHaveLength(12);
    const vent = d.plots.find((p) => p.id === P.spawnPlot);
    expect(d.spawn).toEqual(vent?.doorCell);
  });

  it('takes every prop glow strength from district.json props.emissive', () => {
    const emissive = { wallSign: 3.25, bladeSign: 2.75, vending: 2.5, lamp: 1.25, barrier: 0.375 };
    const d = generateDistrict(5, { ...P, props: { ...P.props, emissive } }, plots);
    const glowOf = (match: (kind: string) => boolean): number[] => [...new Set(d.props.filter((p) => match(p.kind)).map((p) => p.emissive))];
    expect(glowOf((k) => k.startsWith('wallsign:'))).toEqual([3.25]);
    expect(glowOf((k) => k.startsWith('blade:'))).toEqual([2.75]);
    expect(glowOf((k) => k === 'vending')).toEqual([2.5]);
    expect(glowOf((k) => k === 'lamp')).toEqual([1.25]);
    expect(glowOf((k) => k === 'barrier')).toEqual([0.375]);
  });

  it('every district generates every plot it requests, with the arrival plot reachable', () => {
    expect(DISTRICTS.length).toBeGreaterThanOrEqual(2);
    for (const c of DISTRICTS) {
      const d = generateDistrict(c.params.seed, c.params, c.plotRequests);
      const ids = new Set(d.plots.map((p) => p.id));
      for (const r of c.plotRequests) expect(ids.has(r.id), `${c.meta.id}: ${r.id}`).toBe(true);
      expect(d.plots.some((p) => p.id === c.params.spawnPlot), `${c.meta.id} arrival plot`).toBe(true);
      expect(d.nav.isWalkable(d.spawn.x, d.spawn.z), `${c.meta.id} arrival walkable`).toBe(true);
    }
  });

  it('generates each district in under 400 ms', () => {
    for (const c of DISTRICTS) {
      const times = [0, 1, 2].map(() => {
        const t0 = performance.now();
        generateDistrict(c.params.seed, c.params, c.plotRequests);
        return performance.now() - t0;
      });
      const median = [...times].sort((a, b) => a - b)[1] as number;
      genTimes.push(`  ${c.meta.id}: median ${median.toFixed(1)} ms`);
      expect(median, c.meta.id).toBeLessThan(400);
    }
  });

  it('produces ten distinct districts for ten seeds', () => {
    const sigs = new Set(SEEDS.map((s) => JSON.stringify(generateDistrict(s, P, plots).buildings.slice(0, 20))));
    expect(sigs.size).toBe(10);
  });

  // One untimed run first, so the 400 ms budget measures generation and not JIT warm-up (which,
  // with the whole suite running in parallel, pushed the first seeds over the line).
  generateDistrict(0, P, plots);

  for (const seed of SEEDS) {
    describe(`seed ${seed}`, () => {
      const t0 = performance.now();
      const d = generateDistrict(seed, P, plots);
      const ms = performance.now() - t0;
      genTimes.push(`seed ${seed}: ${ms.toFixed(1)} ms, ${d.buildings.length} buildings, ${d.props.length} props`);

      it('generates in under 400 ms', () => {
        expect(ms).toBeLessThan(400);
      });

      it('has no overlapping building volumes', () => {
        const bs = d.buildings;
        for (let i = 0; i < bs.length; i++) {
          for (let j = i + 1; j < bs.length; j++) {
            const a = bs[i]!;
            const b = bs[j]!;
            const ox = Math.min(a.x + a.w / 2, b.x + b.w / 2) - Math.max(a.x - a.w / 2, b.x - b.w / 2);
            const oz = Math.min(a.z + a.d / 2, b.z + b.d / 2) - Math.max(a.z - a.d / 2, b.z - b.d / 2);
            const oy = Math.min(a.y0 + a.h, b.y0 + b.h) - Math.max(a.y0, b.y0);
            const overlaps = ox > 1e-6 && oz > 1e-6 && oy > 1e-6;
            if (overlaps) throw new Error(`buildings ${i} and ${j} overlap`);
          }
        }
      });

      it('makes every walkable cell reachable from spawn', () => {
        const reach = d.nav.floodFill(d.spawn.x, d.spawn.z);
        let walkable = 0;
        let reached = 0;
        for (let i = 0; i < d.nav.blocked.length; i++) {
          if (d.nav.blocked[i] === 0) {
            walkable++;
            if (reach[i]) reached++;
          }
        }
        expect(walkable).toBeGreaterThan(1000);
        expect(reached).toBe(walkable);
      });

      it('places every requested plot with a reachable door cell', () => {
        expect(d.plots.map((p) => p.id).sort()).toEqual(plots.map((p) => p.id).sort());
        for (const p of d.plots) {
          expect(d.nav.circleClear(p.doorCell, 0.3)).toBe(true);
          expect(d.nav.findPath(d.spawn, p.doorCell)).not.toBeNull();
        }
      });

      it('keeps every prop outside building footprints', () => {
        for (const pr of d.props) {
          for (const b of d.buildings) {
            const inside =
              pr.x > b.x - b.w / 2 + 1e-3 &&
              pr.x < b.x + b.w / 2 - 1e-3 &&
              pr.z > b.z - b.d / 2 + 1e-3 &&
              pr.z < b.z + b.d / 2 - 1e-3 &&
              pr.y < b.y0 + b.h;
            if (inside) throw new Error(`prop ${pr.kind} at ${pr.x},${pr.z} is inside a building`);
          }
        }
      });

      it('puts doors and wall signs only on camera-facing faces', () => {
        for (const p of d.plots) expect(['+x', '+z']).toContain(p.face);
        for (const pr of d.props) {
          if (typeof pr.mode === 'object') {
            const yaw = pr.mode.yaw;
            const nx = Math.sin(yaw);
            const nz = Math.cos(yaw);
            if (pr.kind.startsWith('wallsign')) expect(nx + nz).toBeGreaterThan(0.5);
          }
        }
      });
    });
  }
});
