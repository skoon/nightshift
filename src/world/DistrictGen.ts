// Seeded procedural district (brief §7 M2): street grid → blocks (+ alleys) → lots → stacked boxes,
// reserved plots for authored locations, prop scatter, cables, a ground tile map and the nav grid.
// Same seed + params + plot requests ⇒ identical output.
import { Rng } from '../core/Rng';
import type { BuildingInstance } from '../render/BuildingBatch';
import type { Vec2 } from '../sim/types';
import { cutAlley, intervals, layStrips, splitLots, snap, type Alley, type Lot, type Strip } from './Block';
import { NavGrid } from './NavGrid';
import {
  assignSignStates,
  scatterFaceProps,
  scatterStreetProps,
  visibleFaces,
  type Cable,
  type Face,
  type PropParams,
  type PropPlacement,
} from './Props';

export const FACADES = 8;
export const ROOFS = 4;

export const TILE = {
  building: 0,
  road: 1,
  sidewalk: 2,
  curb: 3,
  marking: 4,
  alley: 5,
  plaza: 6,
  grate: 7,
  crosswalk: 8,
} as const;
export const PUDDLE_BIT = 0x10;

export interface DistrictParams {
  seed: number;
  sizeM: number;
  cell: number;
  avenueWidth: number;
  streetWidth: number;
  alleyWidth: number;
  sidewalk: number;
  blockMin: number;
  blockMax: number;
  alleyChance: number;
  lotMin: number;
  lotMax: number;
  plazaChance: number;
  frontHeight: [number, number];
  occluderHeight: [number, number];
  setbackChance: number;
  rooftopChance: number;
  litRange: [number, number];
  spawnPlot: string;
  props: PropParams;
}

export type PlotKind = 'door' | 'stall' | 'kiosk';

export interface PlotRequest {
  id: string;
  kind: PlotKind;
}

export interface Plot {
  id: string;
  kind: PlotKind;
  /** Anchor on the face at ground level. */
  x: number;
  z: number;
  face: '+x' | '+z';
  yaw: number;
  /** Where the player stands to interact / enter; walkable. */
  doorCell: Vec2;
  lot: number;
}

export interface District {
  seed: number;
  sizeM: number;
  strips: Strip[];
  alleys: Alley[];
  lots: Lot[];
  buildings: BuildingInstance[];
  plots: Plot[];
  props: PropPlacement[];
  cables: Cable[];
  tiles: Uint8Array;
  tilesW: number;
  nav: NavGrid;
  spawn: Vec2;
}

const PLOT_OUT: Record<PlotKind, number> = { door: 1.0, kiosk: 1.25, stall: 2.4 };

export function generateDistrict(seed: number, p: DistrictParams, requests: readonly PlotRequest[]): District {
  const rng = Rng.fromSeed(`district:${seed}`);
  const size = p.sizeM;
  const cell = p.cell;
  const zStrips = layStrips(rng, 'z', size, cell, p);
  const xStrips = layStrips(rng, 'x', size, cell, p);

  // Blocks, optional alleys, lots.
  const lots: Lot[] = [];
  const alleys: Alley[] = [];
  const xi = intervals(zStrips, size);
  const zi = intervals(xStrips, size);
  for (const [x0, x1] of xi) {
    for (const [z0, z1] of zi) {
      const sides = { px: x1 < size, nx: x0 > 0, pz: z1 < size, nz: z0 > 0 };
      const { parts, alley } = cutAlley(rng, { x0, z0, x1, z1 }, sides, cell, p);
      if (alley) alleys.push(alley);
      for (const part of parts) lots.push(...splitLots(rng, part.rect, part.sides, cell, p.lotMin, p.lotMax));
    }
  }
  for (const l of lots) {
    const fronts = l.sides.px || l.sides.pz || l.sides.nx || l.sides.nz;
    if (fronts && rng.chance(p.plazaChance)) l.plaza = true;
  }

  // Heights: lots whose street is on their -X/-Z side stand between camera and street, so they stay low.
  const heights = lots.map((l) => {
    if (l.plaza) return 0;
    const occluder = l.sides.nx || l.sides.nz;
    const [lo, hi] = occluder ? p.occluderHeight : p.frontHeight;
    return snap(lo + (hi - lo) * Math.pow(rng.next(), occluder ? 1 : 1.6), 0.5);
  });

  const buildings: BuildingInstance[] = [];
  lots.forEach((l, i) => {
    if (l.plaza) return;
    const h = heights[i] ?? 0;
    const facade = rng.int(0, FACADES - 1);
    const roof = rng.int(0, ROOFS - 1);
    const lit = rng.range(p.litRange[0], p.litRange[1]);
    const w = l.x1 - l.x0;
    const d = l.z1 - l.z0;
    const base = (x0: number, z0: number, x1: number, z1: number, y0: number, hh: number, f: number): void => {
      buildings.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h: hh, y0, facade: f, roof, seed: rng.int(0, 99999), lit, interior: false });
    };
    if (h > 12 && rng.chance(p.setbackChance) && w > 7 && d > 7) {
      const hb = snap(h * rng.range(0.35, 0.6), 0.5);
      base(l.x0, l.z0, l.x1, l.z1, 0, hb, facade);
      const inset = (): number => snap(rng.range(1, 2.5), 0.5);
      const ux0 = l.x0 + (rng.chance(0.5) ? inset() : 0);
      const uz0 = l.z0 + (rng.chance(0.5) ? inset() : 0);
      const ux1 = l.x1 - inset();
      const uz1 = l.z1 - inset();
      base(ux0, uz0, ux1, uz1, hb, h - hb, rng.chance(0.6) ? facade : rng.int(0, FACADES - 1));
      if (rng.chance(p.rooftopChance)) rooftop(rng, ux0, uz0, ux1, uz1, h, roof, buildings);
    } else {
      base(l.x0, l.z0, l.x1, l.z1, 0, h, facade);
      if (h > 5 && rng.chance(p.rooftopChance)) rooftop(rng, l.x0, l.z0, l.x1, l.z1, h, roof, buildings);
    }
  });

  perimeter(rng, size, buildings);

  // Plots on street-fronting visible faces, spread out greedily.
  const faces = visibleFaces(lots, heights).filter((f) => f.length >= 5);
  const plots = placePlots(rng, faces, requests);
  const plotAlongByFace = new Map<string, number[]>();
  for (const pl of plots) {
    const f = faces.find((ff) => ff.lot === pl.lot && ff.face === pl.face);
    if (!f) continue;
    const key = `${f.lot}${f.face}`;
    const along = (pl.x - f.x0) * f.dx + (pl.z - f.z0) * f.dz;
    plotAlongByFace.set(key, [...(plotAlongByFace.get(key) ?? []), along]);
  }
  const keepClear = (f: Face, along: number): boolean =>
    !(plotAlongByFace.get(`${f.lot}${f.face}`) ?? []).some((a) => Math.abs(a - along) < 2.2);

  // Ground tiles and nav grid.
  const n = Math.round(size / cell);
  const nav = new NavGrid(n, n, cell, 0, 0);
  const tiles = new Uint8Array(n * n);
  paintTiles(rng, tiles, n, cell, zStrips, xStrips, alleys, lots, p);
  lots.forEach((l) => {
    if (!l.plaza) nav.blockRect(l.x0, l.z0, l.x1, l.z1);
  });

  const spawnPlot = plots.find((pl) => pl.id === p.spawnPlot);
  const firstZ = zStrips[0];
  const firstX = xStrips[0];
  const spawn: Vec2 = spawnPlot
    ? { ...spawnPlot.doorCell }
    : { x: firstZ ? (firstZ.start + firstZ.end) / 2 : size / 2, z: firstX ? (firstX.start + firstX.end) / 2 : size / 2 };

  // Anything not reachable from spawn becomes blocked, so every walkable cell is connected.
  const reach = nav.floodFill(spawn.x, spawn.z);
  for (let i = 0; i < nav.blocked.length; i++) if (nav.blocked[i] === 0 && !reach[i]) nav.blocked[i] = 1;

  const props = [
    ...scatterFaceProps(rng, faces, p.props, keepClear),
    ...scatterStreetProps(rng, zStrips, xStrips, size, p.sidewalk, p.props),
    ...scatterStreetProps(rng, xStrips, zStrips, size, p.sidewalk, p.props),
    ...groundProps(rng, tiles, n, cell, p.props),
  ];
  const cables = stringCables(rng, zStrips, lots, heights, p.props.cableChance, 'z').concat(
    stringCables(rng, xStrips, lots, heights, p.props.cableChance, 'x'),
  );

  const signed = assignSignStates(props, rng, spawn, p.props.signFlickerChance, p.props.brokenSigns);

  return { seed, sizeM: size, strips: [...zStrips, ...xStrips], alleys, lots, buildings, plots, props: signed, cables, tiles, tilesW: n, nav, spawn };
}

/**
 * A ring of filler buildings outside the playable square so streets end in walls, not void.
 * The +X / +Z sides sit between the camera and the district, so they stay low.
 */
function perimeter(rng: Rng, size: number, out: BuildingInstance[]): void {
  const depth = 16;
  const run = (fixed0: number, fixed1: number, from: number, to: number, alongX: boolean, low: boolean): void => {
    let at = from;
    while (at < to - 0.01) {
      const len = Math.min(snap(rng.range(8, 14), 0.5), to - at);
      const h = low ? snap(rng.range(3, 5), 0.5) : snap(rng.range(10, 30), 0.5);
      const [x0, x1, z0, z1] = alongX ? [at, at + len, fixed0, fixed1] : [fixed0, fixed1, at, at + len];
      out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0, h, y0: 0, facade: rng.int(0, FACADES - 1), roof: rng.int(0, ROOFS - 1), seed: rng.int(0, 99999), lit: low ? 0.1 : rng.range(0.1, 0.4), interior: false });
      at += len;
    }
  };
  run(-depth, 0, -depth, size + depth, false, false);
  run(size, size + depth, -depth, size + depth, false, true);
  run(-depth, 0, 0, size, true, false);
  run(size, size + depth, 0, size, true, true);
}

function rooftop(rng: Rng, x0: number, z0: number, x1: number, z1: number, h: number, roof: number, out: BuildingInstance[]): void {
  const w = Math.min(snap(rng.range(2, 3.5), 0.5), x1 - x0 - 1);
  const d = Math.min(snap(rng.range(2, 3.5), 0.5), z1 - z0 - 1);
  if (w < 1.5 || d < 1.5) return;
  const cx = snap(rng.range(x0 + w / 2 + 0.5, x1 - w / 2 - 0.5), 0.5);
  const cz = snap(rng.range(z0 + d / 2 + 0.5, z1 - d / 2 - 0.5), 0.5);
  out.push({ x: cx, z: cz, w, d, h: snap(rng.range(2, 3.5), 0.5), y0: h, facade: rng.pick([0, 2, 5]), roof, seed: rng.int(0, 99999), lit: 0.15, interior: false });
}

function placePlots(rng: Rng, faces: readonly Face[], requests: readonly PlotRequest[]): Plot[] {
  const pool = rng.shuffle([...faces]);
  const used = new Set<string>();
  const out: Plot[] = [];
  for (const req of requests) {
    let best: Face | null = null;
    let bestScore = -Infinity;
    for (const f of pool) {
      const key = `${f.lot}${f.face}`;
      if (used.has(key)) continue;
      const cx = f.x0 + f.dx * (f.length / 2);
      const cz = f.z0 + f.dz * (f.length / 2);
      const minD = out.length === 0 ? 50 : Math.min(...out.map((o) => Math.hypot(o.x - cx, o.z - cz)));
      const score = Math.min(minD, 40) + rng.range(0, 8);
      if (score > bestScore) {
        bestScore = score;
        best = f;
      }
    }
    if (!best) throw new Error(`DistrictGen: no free face for plot "${req.id}"`);
    used.add(`${best.lot}${best.face}`);
    const along = snap(best.length / 2, 0.5);
    const x = best.x0 + best.dx * along;
    const z = best.z0 + best.dz * along;
    const outM = PLOT_OUT[req.kind];
    out.push({
      id: req.id,
      kind: req.kind,
      x,
      z,
      face: best.face,
      yaw: best.yaw,
      doorCell: { x: x + best.nx * outM, z: z + best.nz * outM },
      lot: best.lot,
    });
  }
  return out;
}

function paintTiles(
  rng: Rng,
  tiles: Uint8Array,
  n: number,
  cell: number,
  zStrips: readonly Strip[],
  xStrips: readonly Strip[],
  alleys: readonly Alley[],
  lots: readonly Lot[],
  p: DistrictParams,
): void {
  const stripAt = (v: number, strips: readonly Strip[]): Strip | undefined => strips.find((s) => v >= s.start && v < s.end);
  for (let cz = 0; cz < n; cz++) {
    for (let cx = 0; cx < n; cx++) {
      const x = (cx + 0.5) * cell;
      const z = (cz + 0.5) * cell;
      const sz = stripAt(x, zStrips);
      const sx = stripAt(z, xStrips);
      let t: number = TILE.building;
      if (sz || sx) {
        const dz = sz ? Math.min(x - sz.start, sz.end - x) : Infinity;
        const dx = sx ? Math.min(z - sx.start, sx.end - z) : Infinity;
        const walkEdge = (dist: number): number =>
          dist < p.sidewalk - cell ? TILE.sidewalk : dist < p.sidewalk ? TILE.curb : TILE.road;
        if (sz && sx) {
          t = dz < p.sidewalk && dx < p.sidewalk ? TILE.sidewalk : TILE.road;
        } else {
          t = walkEdge(sz ? dz : dx);
          const s = (sz ?? sx) as Strip;
          const mid = (s.start + s.end) / 2;
          const across = sz ? x : z;
          const along = sz ? z : x;
          const crossing = sz ? xStrips : zStrips;
          const nearCross = crossing.some((c) => (along >= c.start - 2.5 && along < c.start - 0.5) || (along >= c.end + 0.5 && along < c.end + 2.5));
          if (t === TILE.road && nearCross && Math.floor(across / cell) % 2 === 0) t = TILE.crosswalk;
          else if (t === TILE.road && s.kind === 'avenue' && Math.abs(across - mid) < cell && Math.floor(along / 2) % 2 === 0) t = TILE.marking;
          else if (t === TILE.road && rng.chance(0.004)) t = TILE.grate;
        }
      }
      tiles[cz * n + cx] = t;
    }
  }
  for (const a of alleys) fillRect(tiles, n, cell, a, TILE.alley);
  for (const l of lots) if (l.plaza) fillRect(tiles, n, cell, l, TILE.plaza);
  // variant bits and clustered puddles on walkable ground
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i] as number;
    if (t === TILE.building) continue;
    let v = t | (rng.int(0, 7) << 5);
    if (t !== TILE.curb && rng.chance(p.props.puddleChance)) v |= PUDDLE_BIT;
    tiles[i] = v;
  }
  // grow puddles into small clusters
  const copy = tiles.slice();
  for (let cz = 1; cz < n - 1; cz++) {
    for (let cx = 1; cx < n - 1; cx++) {
      const i = cz * n + cx;
      if (((copy[i] as number) & 0x0f) === TILE.building) continue;
      const nb = [i - 1, i + 1, i - n, i + n].filter((j) => ((copy[j] as number) & PUDDLE_BIT) !== 0).length;
      if (nb >= 1 && rng.chance(0.35)) tiles[i] = (tiles[i] as number) | PUDDLE_BIT;
    }
  }
}

function fillRect(tiles: Uint8Array, n: number, cell: number, r: { x0: number; z0: number; x1: number; z1: number }, t: number): void {
  for (let cz = Math.round(r.z0 / cell); cz < Math.round(r.z1 / cell); cz++) {
    for (let cx = Math.round(r.x0 / cell); cx < Math.round(r.x1 / cell); cx++) tiles[cz * n + cx] = t;
  }
}

function groundProps(rng: Rng, tiles: Uint8Array, n: number, cell: number, p: PropParams): PropPlacement[] {
  const out: PropPlacement[] = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = (tiles[i] as number) & 0x0f;
    const cx = i % n;
    const cz = (i - cx) / n;
    if (t === TILE.grate && rng.chance(p.steamChance * 40)) {
      out.push({ kind: 'steam', x: (cx + 0.5) * cell, y: 0, z: (cz + 0.5) * cell, mode: 'billboard', emissive: 0 });
    }
  }
  return out;
}

function stringCables(
  rng: Rng,
  strips: readonly Strip[],
  lots: readonly Lot[],
  heights: readonly number[],
  chance: number,
  axis: 'x' | 'z',
): Cable[] {
  const out: Cable[] = [];
  const heightAt = (x: number, z: number): number => {
    const i = lots.findIndex((l) => !l.plaza && x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1);
    return i >= 0 ? (heights[i] ?? 0) : 0;
  };
  for (const s of strips) {
    for (let v = rng.range(3, 9); v < 125; v += rng.range(5, 11)) {
      if (!rng.chance(chance)) continue;
      const a = axis === 'z' ? { x: s.start - 0.05, z: v } : { x: v, z: s.start - 0.05 };
      const b = axis === 'z' ? { x: s.end + 0.05, z: v + rng.range(-2, 2) } : { x: v + rng.range(-2, 2), z: s.end + 0.05 };
      const ha = heightAt(a.x - (axis === 'z' ? 0.2 : 0), a.z - (axis === 'x' ? 0.2 : 0));
      const hb = heightAt(b.x + (axis === 'z' ? 0.2 : 0), b.z + (axis === 'x' ? 0.2 : 0));
      const top = Math.min(ha, hb) - 0.5;
      if (top < 4.5) continue;
      out.push({ ax: a.x, ay: rng.range(4.2, Math.min(top, 9)), az: a.z, bx: b.x, by: rng.range(4.2, Math.min(top, 9)), bz: b.z, sag: rng.range(0.4, 1.4) });
    }
  }
  return out;
}
