// Street strips, blocks and lots. All coordinates snap to the 0.5 m nav cell so footprints and
// the walk grid agree exactly. The district spans x, z ∈ [0, size].
import type { Rng } from '../core/Rng';

export interface Strip {
  /** 'z' runs along Z and occupies x ∈ [start, end); 'x' runs along X and occupies z ∈ [start, end). */
  axis: 'x' | 'z';
  start: number;
  end: number;
  kind: 'avenue' | 'street';
}

export interface Sides {
  px: boolean;
  nx: boolean;
  pz: boolean;
  nz: boolean;
}

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Alley extends Rect {
  axis: 'x' | 'z';
}

export interface Lot extends Rect {
  /** Which sides touch a street or alley (walkable frontage). */
  sides: Sides;
  plaza: boolean;
}

export const snap = (v: number, cell: number): number => Math.round(v / cell) * cell;

export function layStrips(
  rng: Rng,
  axis: 'x' | 'z',
  size: number,
  cell: number,
  p: { blockMin: number; blockMax: number; avenueWidth: number; streetWidth: number },
): Strip[] {
  const strips: Strip[] = [];
  let cursor = snap(rng.range(p.blockMin, p.blockMax), cell);
  const avenueAt = Math.floor(size / 2);
  let avenueDone = false;
  while (cursor < size - p.blockMin) {
    const isAvenue = !avenueDone && cursor + p.blockMax > avenueAt;
    const width = isAvenue ? p.avenueWidth : p.streetWidth;
    if (cursor + width > size - p.blockMin) break;
    strips.push({ axis, start: cursor, end: cursor + width, kind: isAvenue ? 'avenue' : 'street' });
    if (isAvenue) avenueDone = true;
    cursor = snap(cursor + width + rng.range(p.blockMin, p.blockMax), cell);
  }
  return strips;
}

/** Intervals between strips (and the district edges). */
export function intervals(strips: readonly Strip[], size: number): [number, number][] {
  const out: [number, number][] = [];
  let at = 0;
  for (const s of strips) {
    out.push([at, s.start]);
    at = s.end;
  }
  out.push([at, size]);
  return out;
}

/** Recursively splits a rect into lots no larger than lotMax on either side (and no smaller than lotMin). */
export function splitLots(rng: Rng, r: Rect, sides: Sides, cell: number, lotMin: number, lotMax: number): Lot[] {
  const w = r.x1 - r.x0;
  const d = r.z1 - r.z0;
  if (w <= lotMax && d <= lotMax) return [{ ...r, sides, plaza: false }];
  const alongX = w >= d;
  const len = alongX ? w : d;
  if (len < lotMin * 2) return [{ ...r, sides, plaza: false }];
  const cut = snap(rng.range(lotMin, len - lotMin), cell);
  if (alongX) {
    const x = r.x0 + cut;
    return [
      ...splitLots(rng, { ...r, x1: x }, { ...sides, px: false }, cell, lotMin, lotMax),
      ...splitLots(rng, { ...r, x0: x }, { ...sides, nx: false }, cell, lotMin, lotMax),
    ];
  }
  const z = r.z0 + cut;
  return [
    ...splitLots(rng, { ...r, z1: z }, { ...sides, pz: false }, cell, lotMin, lotMax),
    ...splitLots(rng, { ...r, z0: z }, { ...sides, nz: false }, cell, lotMin, lotMax),
  ];
}

/** Optionally cuts an alley through a block along its long axis; returns sub-blocks with sides. */
export function cutAlley(
  rng: Rng,
  r: Rect,
  sides: Sides,
  cell: number,
  p: { alleyChance: number; alleyWidth: number; lotMin: number },
): { parts: { rect: Rect; sides: Sides }[]; alley: Alley | null } {
  const w = r.x1 - r.x0;
  const d = r.z1 - r.z0;
  const long = Math.max(w, d);
  if (!rng.chance(p.alleyChance) || long < p.lotMin * 2 + p.alleyWidth) {
    return { parts: [{ rect: r, sides }], alley: null };
  }
  const at = snap(rng.range(p.lotMin, long - p.lotMin - p.alleyWidth), cell);
  if (w >= d) {
    // alley runs along Z, splitting x
    const a0 = r.x0 + at;
    const a1 = a0 + p.alleyWidth;
    return {
      parts: [
        { rect: { ...r, x1: a0 }, sides: { ...sides, px: true } },
        { rect: { ...r, x0: a1 }, sides: { ...sides, nx: true } },
      ],
      alley: { x0: a0, x1: a1, z0: r.z0, z1: r.z1, axis: 'z' },
    };
  }
  const a0 = r.z0 + at;
  const a1 = a0 + p.alleyWidth;
  return {
    parts: [
      { rect: { ...r, z1: a0 }, sides: { ...sides, pz: true } },
      { rect: { ...r, z0: a1 }, sides: { ...sides, nz: true } },
    ],
    alley: { z0: a0, z1: a1, x0: r.x0, x1: r.x1, axis: 'x' },
  };
}
