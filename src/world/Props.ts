// Prop scatter: signs, vents, lamps, crates, cables. Collision ignores props (brief §4.4); the only
// rule is that nothing sits inside a building. Wall props go on camera-facing (+X / +Z) faces only.
import type { Rng } from '../core/Rng';
import type { SignState } from '../render/SpriteBatch';
import type { Lot, Strip } from './Block';

export const WALL_SIGN_VARIANTS = 16;
export const BLADE_SIGN_VARIANTS = 12;
export const PROP_KINDS = ['lamp', 'vent', 'ac', 'crate', 'trash', 'vending', 'steam', 'barrier', 'bike', 'pipe', 'dumpster', 'plant', 'newsbox', 'hydrant', 'cone'] as const;

export type PropMode = 'billboard' | 'ground' | { yaw: number };

export interface PropPlacement {
  kind: string;
  x: number;
  y: number;
  z: number;
  mode: PropMode;
  /** Glow multiplier on the emissive sheet. */
  emissive: number;
  /** Optional real light (only a few become active, see LightPool). */
  light?: { color: number; radius: number; y: number; intensity: number };
  /** Signs only, set by assignSignStates. */
  sign?: SignState;
}

export const isSign = (kind: string): boolean => kind.startsWith('wallsign:') || kind.startsWith('blade:');

/**
 * Gives every sign a state: the `broken` signs nearest the spawn are dead on purpose (the player
 * walks past them every night), and each other sign flickers with `flickerChance`.
 */
export function assignSignStates(
  props: readonly PropPlacement[],
  rng: Rng,
  spawn: { x: number; z: number },
  flickerChance: number,
  broken: number,
): PropPlacement[] {
  const dist = (p: PropPlacement): number => (p.x - spawn.x) ** 2 + (p.z - spawn.z) ** 2;
  const nearest = props
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => isSign(p.kind))
    .sort((a, b) => dist(a.p) - dist(b.p) || a.i - b.i)
    .slice(0, broken)
    .map(({ i }) => i);
  const dead = new Set(nearest);
  return props.map((p, i) => {
    if (!isSign(p.kind)) return p;
    const sign: SignState = dead.has(i) ? 'broken' : rng.chance(flickerChance) ? 'flicker' : 'steady';
    return { ...p, sign };
  });
}

export interface Cable {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  sag: number;
}

export interface Face {
  lot: number;
  face: '+x' | '+z';
  /** Point on the face at ground level, where the face starts (left end as seen by the camera). */
  x0: number;
  z0: number;
  /** Unit vector along the face, left to right on screen. */
  dx: number;
  dz: number;
  length: number;
  height: number;
  yaw: number;
  nx: number;
  nz: number;
}

/** Glow multipliers on the emissive sheet, per glowing prop kind (district.json props.emissive). */
export interface PropGlow {
  wallSign: number;
  bladeSign: number;
  vending: number;
  lamp: number;
  barrier: number;
}

export interface PropParams {
  emissive: PropGlow;
  lampSpacing: number;
  wallSignChance: number;
  bladeSignChance: number;
  ventChance: number;
  acChance: number;
  crateChance: number;
  trashChance: number;
  vendingChance: number;
  cableChance: number;
  puddleChance: number;
  steamChance: number;
  pipeChance: number;
  bikeChance: number;
  dumpsterChance: number;
  plantChance: number;
  newsboxChance: number;
  hydrantChance: number;
  /** Share of signs that flicker. */
  signFlickerChance: number;
  /** Signs nearest the spawn that are dead on purpose. */
  brokenSigns: number;
}

const LAMP_COLORS = [0xffb86b, 0xffb86b, 0xffd08a, 0x7fe9ff, 0xff7bc0];

/** Visible faces of street-fronting lots. Faces are +X (yaw π/2) or +Z (yaw 0). */
export function visibleFaces(lots: readonly Lot[], heights: readonly number[]): Face[] {
  const out: Face[] = [];
  lots.forEach((l, i) => {
    if (l.plaza) return;
    const h = heights[i] ?? 0;
    if (l.sides.px) {
      out.push({ lot: i, face: '+x', x0: l.x1, z0: l.z1, dx: 0, dz: -1, length: l.z1 - l.z0, height: h, yaw: Math.PI / 2, nx: 1, nz: 0 });
    }
    if (l.sides.pz) {
      out.push({ lot: i, face: '+z', x0: l.x0, z0: l.z1, dx: 1, dz: 0, length: l.x1 - l.x0, height: h, yaw: 0, nx: 0, nz: 1 });
    }
  });
  return out;
}

export function scatterFaceProps(
  rng: Rng,
  faces: readonly Face[],
  p: PropParams,
  keepClear: (f: Face, along: number) => boolean,
): PropPlacement[] {
  const out: PropPlacement[] = [];
  const at = (f: Face, along: number, out_: number): { x: number; z: number } => ({
    x: f.x0 + f.dx * along + f.nx * out_,
    z: f.z0 + f.dz * along + f.nz * out_,
  });
  for (const f of faces) {
    const signs = Math.floor(f.length / 6) + 1;
    for (let i = 0; i < signs; i++) {
      const along = rng.range(1, Math.max(1.1, f.length - 1));
      if (!keepClear(f, along)) continue;
      const maxY = Math.min(f.height - 1.2, 11);
      if (maxY > 3.4 && rng.chance(p.wallSignChance)) {
        const y = rng.range(3.2, maxY);
        out.push({ kind: `wallsign:${rng.int(0, WALL_SIGN_VARIANTS - 1)}`, ...at(f, along, 0.04), y, mode: { yaw: f.yaw }, emissive: p.emissive.wallSign });
      }
      if (maxY > 4.5 && rng.chance(p.bladeSignChance)) {
        const along2 = rng.range(0.6, Math.max(0.7, f.length - 0.6));
        const y = rng.range(3.4, maxY - 1);
        const pos = at(f, along2, 0.55);
        out.push({ kind: `blade:${rng.int(0, BLADE_SIGN_VARIANTS - 1)}`, ...pos, y, mode: { yaw: f.face === '+x' ? 0 : Math.PI / 2 }, emissive: p.emissive.bladeSign });
      }
    }
    if (f.height > 5 && rng.chance(p.acChance)) {
      const n = rng.int(1, 3);
      for (let i = 0; i < n; i++) {
        const along = rng.range(0.6, f.length - 0.6);
        out.push({ kind: 'ac', ...at(f, along, 0.05), y: rng.range(4, Math.min(f.height - 1, 14)), mode: { yaw: f.yaw }, emissive: 0 });
      }
    }
    if (rng.chance(p.ventChance)) {
      const along = rng.range(0.6, f.length - 0.6);
      if (keepClear(f, along)) out.push({ kind: 'vent', ...at(f, along, 0.04), y: rng.range(0.4, 1.4), mode: { yaw: f.yaw }, emissive: 0 });
    }
    if (rng.chance(p.pipeChance) && f.height > 8.5) {
      out.push({ kind: 'pipe', ...at(f, rng.range(0.4, f.length - 0.4), 0.06), y: 0, mode: { yaw: f.yaw }, emissive: 0 });
    }
    // Ground clutter against the wall, on the sidewalk.
    for (const [kind, chance] of [
      ['crate', p.crateChance],
      ['trash', p.trashChance],
      ['vending', p.vendingChance],
      ['bike', p.bikeChance],
      ['dumpster', p.dumpsterChance],
      ['plant', p.plantChance],
      ['newsbox', p.newsboxChance],
    ] as const) {
      if (!rng.chance(chance)) continue;
      const along = rng.range(0.8, f.length - 0.8);
      if (!keepClear(f, along)) continue;
      const pos = at(f, along, 0.45);
      const light = kind === 'vending' ? { color: rng.pick([0x7fe9ff, 0xff7bc0, 0xb6ff4a]), radius: 3.5, y: 1.2, intensity: 0.9 } : undefined;
      out.push({ kind, ...pos, y: 0, mode: 'billboard', emissive: kind === 'vending' ? p.emissive.vending : 0, ...(light ? { light } : {}) });
    }
  }
  return out;
}

/** Lamps along both curbs of every strip, skipping intersections; a barrier where a strip meets the edge. */
export function scatterStreetProps(
  rng: Rng,
  strips: readonly Strip[],
  crossings: readonly Strip[],
  size: number,
  sidewalk: number,
  p: PropParams,
): PropPlacement[] {
  const out: PropPlacement[] = [];
  const inCrossing = (v: number): boolean => crossings.some((c) => v > c.start - 1 && v < c.end + 1);
  for (const s of strips) {
    const curbOffsets = [s.start + sidewalk - 0.3, s.end - sidewalk + 0.3];
    for (const curb of curbOffsets) {
      for (let v = rng.range(2, p.lampSpacing); v < size - 1; v += p.lampSpacing) {
        if (inCrossing(v)) continue;
        const x = s.axis === 'z' ? curb : v;
        const z = s.axis === 'z' ? v : curb;
        out.push({
          kind: 'lamp',
          x,
          y: 0,
          z,
          mode: 'billboard',
          emissive: p.emissive.lamp,
          light: { color: rng.pick(LAMP_COLORS), radius: 9.5, y: 5.4, intensity: 1.3 },
        });
        const hv = v + 2.5;
        if (hv < size - 1 && !inCrossing(hv) && rng.chance(p.hydrantChance)) {
          out.push({ kind: 'hydrant', x: s.axis === 'z' ? curb : hv, y: 0, z: s.axis === 'z' ? hv : curb, mode: 'billboard', emissive: 0 });
        }
      }
    }
    // barriers where the street meets the district edge
    for (const v of [0.6, size - 0.6]) {
      const mid = (s.start + s.end) / 2;
      for (const off of [-1.5, 0, 1.5]) {
        out.push({
          kind: 'barrier',
          x: s.axis === 'z' ? mid + off : v,
          y: 0,
          z: s.axis === 'z' ? v : mid + off,
          mode: 'billboard',
          emissive: p.emissive.barrier,
        });
      }
      out.push({ kind: 'cone', x: s.axis === 'z' ? mid + 2.6 : v + (v < 1 ? 1.2 : -1.2), y: 0, z: s.axis === 'z' ? v + (v < 1 ? 1.2 : -1.2) : mid + 2.6, mode: 'billboard', emissive: 0 });
    }
  }
  return out;
}
