/**
 * Every pixel in the game is drawn here at boot. No image files.
 *
 * House rules for anything added to this file:
 *  - colours come from palette.ts ramps, never inline hex
 *  - draw on integer coordinates only; a half-pixel rect is a blurry rect
 *  - the emissive context is a MASK: white = full bloom, black = none. Draw the
 *    glowing shape there in white, not in its colour — the colour comes from
 *    the albedo canvas (see Materials.ts)
 */

import type { Atlas, Region } from '../Atlas';
import { NEON, NEON_NAMES, RAMPS, WINDOW_LIT, type NeonName, type RampName } from './palette';

export type Rng = () => number;

/** mulberry32 — same seed, same district (§7 M2 requires reproducibility). */
export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(rng: Rng, arr: readonly T[]): T => arr[Math.floor(rng() * arr.length) % arr.length]!;
const chance = (rng: Rng, p: number): boolean => rng() < p;
const irange = (rng: Rng, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));

type Ctx = CanvasRenderingContext2D;

function px(c: Ctx, x: number, y: number, w: number, h: number, fill: string): void {
  c.fillStyle = fill;
  c.fillRect(x | 0, y | 0, w | 0, h | 0);
}

/** Vertical dither between two ramp steps — cheap gradient that stays pixel-art. */
function ditherV(c: Ctx, x: number, y: number, w: number, h: number, a: string, b: string): void {
  px(c, x, y, w, h, a);
  c.fillStyle = b;
  for (let j = 0; j < h; j++) {
    const t = j / Math.max(1, h - 1);
    for (let i = 0; i < w; i++) {
      // 4×4 ordered bayer, good enough and deterministic
      const th = BAYER[(j & 3) * 4 + (i & 3)]! / 16;
      if (t > th) c.fillRect(x + i, y + j, 1, 1);
    }
  }
}

// prettier-ignore
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

// ─────────────────────────────────────────────────────────────── facades ────

export const FACADE_TILE = 48;

export interface FacadeOptions {
  readonly ramp: RampName;
  /** 0..1 — how many windows are lit. Rises as the cycle gets later. */
  readonly litChance: number;
}

/**
 * One 32×32 tile of building wall. Buildings are grids of these, so the tile
 * has to look right repeated and right adjacent to a different variant.
 */
export function drawFacadeTile(a: Ctx, e: Ctx, rng: Rng, opts: FacadeOptions): void {
  const R = RAMPS[opts.ramp];
  const S = FACADE_TILE;

  ditherV(a, 0, 0, S, S, R[1], R[2]);

  // Vertical pilasters break up the flatness at almost no cost.
  for (let x = 0; x < S; x += irange(rng, 10, 16)) {
    px(a, x, 0, 1, S, R[0]);
    px(a, x + 1, 0, 1, S, R[3]);
  }
  // One floor slab per tile, with a lip that catches the key light.
  px(a, 0, 0, S, 2, R[0]);
  px(a, 0, 2, S, 1, R[3]);
  px(a, 0, S - 3, S, 3, R[0]);

  // Two windows per storey, inset, some lit.
  const winW = 13;
  const winH = 19;
  const y = 9;
  for (let w = 0; w < 2; w++) {
    const x = 7 + w * 22;
    px(a, x - 2, y - 2, winW + 4, winH + 4, R[0]);
    px(a, x - 1, y - 1, winW + 2, winH + 2, R[3]);

    if (chance(rng, opts.litChance)) {
      const lit = pick(rng, WINDOW_LIT);
      px(a, x, y, winW, winH, lit);
      // Interior silhouette: a blind, a figure, a shelf. Sells occupancy, and
      // it is punched out of the emissive mask too so the bloom is not a
      // featureless rectangle.
      const kind = irange(rng, 0, 3);
      const shade = (c: Ctx, dark: string) => {
        if (kind === 0) {
          for (let i = 0; i < winH; i += 3) px(c, x, y + i, winW, 1, dark);
        } else if (kind === 1) {
          const fx = x + irange(rng, 2, 7);
          px(c, fx, y + 6, 4, winH - 6, dark);
          px(c, fx + 1, y + 3, 2, 3, dark);
        } else if (kind === 2) {
          px(c, x, y + winH - 6, winW, 6, dark);
          px(c, x, y, winW, 3, dark);
        } else {
          px(c, x + (winW >> 1), y, 1, winH, dark);
          px(c, x, y + (winH >> 1), winW, 1, dark);
        }
      };
      shade(a, R[0]);
      px(e, x, y, winW, winH, '#ffffff');
      shade(e, '#000000');
    } else {
      ditherV(a, x, y, winW, winH, R[0], R[1]);
      // A dead window still catches a sliver of skylight off the glass.
      px(a, x, y, winW, 2, R[2]);
      px(a, x, y, 2, winH, R[2]);
    }
  }

  // Grime streaks under the slab.
  for (let i = 0, n = irange(rng, 3, 7); i < n; i++) {
    const gx = irange(rng, 0, S - 1);
    const gy = irange(rng, 0, S - 10);
    const h = irange(rng, 4, 14);
    a.globalAlpha = 0.22;
    px(a, gx, gy, 1, h, R[0]);
    a.globalAlpha = 1;
  }
}

/** Roof / underside tile so box tops are not flat colour. */
export function drawRoofTile(a: Ctx, _e: Ctx, rng: Rng, ramp: RampName): void {
  const R = RAMPS[ramp];
  const S = FACADE_TILE;
  ditherV(a, 0, 0, S, S, R[0], R[1]);
  for (let i = 0, n = irange(rng, 2, 4); i < n; i++) {
    const w = irange(rng, 4, 9);
    const h = irange(rng, 4, 9);
    const x = irange(rng, 1, S - w - 1);
    const y = irange(rng, 1, S - h - 1);
    px(a, x, y, w, h, R[2]);
    px(a, x, y, w, 1, R[3]);
  }
}

// ──────────────────────────────────────────────────────────────── ground ────

export function drawGroundTile(a: Ctx, _e: Ctx, rng: Rng, wet: number): void {
  const R = RAMPS.asphalt;
  const S = FACADE_TILE * 2;

  // FLAT base, not a dithered gradient. This texture tiles 32× across the
  // street; any vertical ramp inside the cell makes the seams line up into an
  // unmistakable checkerboard the moment it repeats.
  px(a, 0, 0, S, S, R[1]);

  // Value break-up has to be noise, not structure, for the same reason.
  for (let i = 0, n = S * S * 0.09; i < n; i++) {
    const x = irange(rng, 0, S - 1);
    const y = irange(rng, 0, S - 1);
    const t = rng();
    px(a, x, y, 1, 1, t < 0.45 ? R[0] : t < 0.85 ? R[2] : R[3]);
  }
  // Coarse aggregate.
  for (let i = 0, n = 26; i < n; i++) {
    px(a, irange(rng, 0, S - 2), irange(rng, 0, S - 2), 2, 2, rng() < 0.5 ? R[0] : R[2]);
  }

  // Cracks. Wrapped with modulo so a crack that leaves one edge re-enters the
  // opposite one and the tile stays seamless.
  for (let i = 0, n = irange(rng, 3, 5); i < n; i++) {
    let x = irange(rng, 0, S - 1);
    let y = irange(rng, 0, S - 1);
    for (let step = 0, len = irange(rng, 14, 40); step < len; step++) {
      px(a, x, y, 1, 1, R[0]);
      if (rng() < 0.3) px(a, (x + 1) % S, y, 1, 1, R[2]);
      x = (x + irange(rng, -1, 1) + S) % S;
      y = (y + (chance(rng, 0.75) ? 1 : 0)) % S;
    }
  }

  // Puddles go in ALPHA: the ground shader reads alpha as a wetness mask and
  // smears the bloom buffer into it. This is the whole rain-slick look.
  // Centres are wrapped too, so a puddle straddling an edge completes itself
  // on the far side instead of being cut in half at every tile boundary.
  const img = a.getImageData(0, 0, S, S);
  for (let i = 0, n = irange(rng, 4, 7); i < n; i++) {
    const cx = irange(rng, 0, S - 1);
    const cy = irange(rng, 0, S - 1);
    const rx = irange(rng, 7, 20);
    const ry = irange(rng, 5, 13);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = Math.min(Math.abs(x - cx), S - Math.abs(x - cx)) / rx;
        const dy = Math.min(Math.abs(y - cy), S - Math.abs(y - cy)) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        const v = Math.round(255 * wet * (1 - d) ** 0.6);
        const o = (y * S + x) * 4 + 3;
        if (v > img.data[o]!) img.data[o] = v;
      }
    }
  }
  a.putImageData(img, 0, 0);
}

// ────────────────────────────────────────────────────────────── character ────

export const CHAR_W = 18;
export const CHAR_H = 29;
export const DIRECTIONS = 8;
export const WALK_FRAMES = 4;

export interface CharacterLook {
  readonly cloth: RampName;
  readonly accent: NeonName;
  readonly hasCoat: boolean;
}

/**
 * dir 0..7 = S, SE, E, NE, N, NW, W, SW as seen under the fixed 45° camera.
 * frame 0..3 = walk cycle; frame 0 doubles as idle.
 *
 * 29 px tall at 16 px/m is a 1.8 m person. Detail below this reads as mud, so
 * the silhouette and the rig light do all the work.
 */
export function drawCharacter(
  a: Ctx,
  e: Ctx,
  look: CharacterLook,
  dir: number,
  frame: number,
): void {
  const C = RAMPS[look.cloth];
  const K = RAMPS.skin;
  const accent = NEON[look.accent];
  const cx = CHAR_W >> 1;

  const back = dir >= 3 && dir <= 5;
  const side = dir === 2 || dir === 6;
  const faceLeft = dir >= 5;

  const swing = [0, 1, 0, -1][frame]!;
  const bob = frame === 1 || frame === 3 ? 1 : 0;
  const top = 1 + bob;

  a.save();
  e.save();
  if (faceLeft) {
    a.translate(CHAR_W, 0);
    a.scale(-1, 1);
    e.translate(CHAR_W, 0);
    e.scale(-1, 1);
  }

  // Legs first, behind the torso.
  const legTop = 20;
  px(a, cx - 4, legTop, 3, 9 - bob, C[0]);
  px(a, cx + 1, legTop, 3, 9 - bob, C[1]);
  if (swing !== 0) {
    px(a, cx - 4 - swing, legTop + 5, 3, 4, C[0]);
    px(a, cx + 1 + swing, legTop + 5, 3, 4, C[1]);
  }
  px(a, cx - 5, CHAR_H - 2, 4, 2, RAMPS.rust[1]);
  px(a, cx + 1, CHAR_H - 2, 4, 2, RAMPS.rust[1]);

  // Torso.
  const tw = side ? 6 : 9;
  const tx = cx - (tw >> 1);
  ditherV(a, tx, top + 7, tw, 13, C[1], C[2]);
  px(a, tx, top + 7, tw, 1, C[3]);

  if (look.hasCoat) {
    px(a, tx - 1, top + 9, 1, 12, C[0]);
    px(a, tx + tw, top + 9, 1, 12, C[0]);
    px(a, tx, top + 18, tw, 3, C[0]);
  }

  // Arms.
  px(a, tx - 2, top + 9, 2, 9, C[0]);
  px(a, tx + tw, top + 9, 2, 9, C[0]);

  // Head.
  const hw = side ? 5 : 7;
  const hx = cx - (hw >> 1);
  px(a, hx, top, hw, 7, K[2]);
  px(a, hx, top, hw, 2, K[1]);
  if (!back) {
    // Eyes are two pixels of the rig's own light, not sclera. It is the one
    // detail that makes a 29 px figure read as synthetic rather than as a blob.
    px(a, hx + (side ? 3 : 1), top + 4, side ? 1 : 2, 1, accent);
    px(e, hx + (side ? 3 : 1), top + 4, side ? 1 : 2, 1, '#ffffff');
    if (!side) {
      px(a, hx + 4, top + 4, 2, 1, accent);
      px(e, hx + 4, top + 4, 2, 1, '#ffffff');
    }
  }
  // Hair / hood.
  px(a, hx - 1, top - 1, hw + 2, 3, C[0]);

  // The rig: a spine strip of accent light. Visible front or back.
  const rigX = back ? cx - 1 : tx + (side ? 4 : 6);
  px(a, rigX, top + 9, 1, 8, accent);
  px(e, rigX, top + 9, 1, 8, '#ffffff');
  px(a, rigX - 1, top + 11, 3, 1, accent);
  px(e, rigX - 1, top + 11, 3, 1, '#ffffff');

  a.restore();
  e.restore();
}

// ────────────────────────────────────────────────────────────────── props ────

export type PropKind = 'crate' | 'vent' | 'barrel' | 'bollard' | 'cable' | 'ac' | 'trash' | 'pipe';

export const PROP_SIZE: Record<PropKind, readonly [number, number]> = {
  crate: [22, 20],
  vent: [26, 16],
  barrel: [14, 22],
  bollard: [8, 20],
  cable: [40, 12],
  ac: [20, 18],
  trash: [18, 22],
  pipe: [10, 44],
};

export function drawProp(a: Ctx, e: Ctx, rng: Rng, kind: PropKind): void {
  const [w, h] = PROP_SIZE[kind];
  switch (kind) {
    case 'crate': {
      const R = RAMPS.rust;
      ditherV(a, 0, 2, w, h - 2, R[2], R[1]);
      px(a, 0, 2, w, 1, R[3]);
      px(a, 0, h - 1, w, 1, R[0]);
      px(a, 0, 2, 1, h - 2, R[0]);
      px(a, w - 1, 2, 1, h - 2, R[0]);
      px(a, 2, h >> 1, w - 4, 1, R[0]);
      // Stencilled ident. Lit, because everything here is rented.
      const n = pick(rng, NEON_NAMES);
      px(a, 3, 4, 5, 3, NEON[n]);
      px(e, 3, 4, 5, 3, '#ffffff');
      break;
    }
    case 'vent': {
      const R = RAMPS.steel;
      ditherV(a, 0, 0, w, h, R[1], R[2]);
      px(a, 0, 0, w, 1, R[3]);
      for (let x = 2; x < w - 2; x += 3) px(a, x, 3, 1, h - 6, R[0]);
      px(a, 0, h - 2, w, 2, R[0]);
      break;
    }
    case 'barrel': {
      const R = RAMPS.rust;
      ditherV(a, 1, 0, w - 2, h, R[1], R[2]);
      px(a, 0, 2, 1, h - 4, R[0]);
      px(a, w - 1, 2, 1, h - 4, R[0]);
      px(a, 1, 0, w - 2, 2, R[3]);
      px(a, 1, 5, w - 2, 1, R[0]);
      px(a, 1, h - 6, w - 2, 1, R[0]);
      break;
    }
    case 'bollard': {
      const R = RAMPS.steel;
      px(a, 2, 0, w - 4, h, R[2]);
      px(a, 2, 0, w - 4, 2, R[3]);
      px(a, 0, h - 3, w, 3, R[1]);
      px(a, 2, 3, w - 4, 2, NEON.amber);
      px(e, 2, 3, w - 4, 2, '#ffffff');
      break;
    }
    case 'cable': {
      const R = RAMPS.steel;
      for (let x = 0; x < w; x++) {
        const y = Math.round(2 + Math.sin((x / w) * Math.PI) * (h - 6));
        px(a, x, y, 1, 2, R[1]);
        px(a, x, y + 2, 1, 1, R[0]);
      }
      // Tap boxes hanging off it.
      for (let i = 0, n = irange(rng, 1, 3); i < n; i++) {
        const x = irange(rng, 4, w - 8);
        const y = Math.round(2 + Math.sin((x / w) * Math.PI) * (h - 6));
        px(a, x, y + 2, 4, 4, R[2]);
        px(a, x + 1, y + 3, 2, 1, NEON.lime);
        px(e, x + 1, y + 3, 2, 1, '#ffffff');
      }
      break;
    }
    case 'ac': {
      const R = RAMPS.steel;
      ditherV(a, 0, 0, w, h, R[2], R[1]);
      px(a, 0, 0, w, 1, R[3]);
      px(a, 2, 2, w - 4, h - 5, R[0]);
      for (let i = 3; i < h - 4; i += 2) px(a, 3, i, w - 6, 1, R[1]);
      break;
    }
    case 'trash': {
      const R = RAMPS.concrete;
      ditherV(a, 1, 4, w - 2, h - 4, R[1], R[2]);
      px(a, 0, 2, w, 3, R[3]);
      px(a, 0, h - 1, w, 1, R[0]);
      for (let i = 0, n = irange(rng, 2, 5); i < n; i++) {
        px(a, irange(rng, 2, w - 4), irange(rng, 0, 3), 3, 2, pick(rng, [RAMPS.rust[3], R[3]]));
      }
      break;
    }
    case 'pipe': {
      const R = RAMPS.steel;
      px(a, 2, 0, 5, h, R[2]);
      px(a, 2, 0, 1, h, R[3]);
      px(a, 6, 0, 1, h, R[0]);
      for (let y = 6; y < h; y += 12) px(a, 1, y, 7, 2, R[1]);
      break;
    }
  }
}

// ────────────────────────────────────────────────────────────────── signs ────

export const SIGN_SIZE: readonly (readonly [number, number])[] = [
  [40, 16],
  [24, 40],
  [56, 20],
  [18, 18],
];

/**
 * Neon signage. The district has hundreds of these and almost none are lights
 * (§5) — they are pure emissive that feeds the bloom pass.
 */
export function drawSign(a: Ctx, e: Ctx, rng: Rng, w: number, h: number): void {
  const color = NEON[pick(rng, NEON_NAMES)];
  const R = RAMPS.steel;

  // Housing.
  px(a, 0, 0, w, h, R[0]);
  px(a, 1, 1, w - 2, h - 2, R[1]);

  const style = irange(rng, 0, 2);
  const inset = 3;
  if (style === 0) {
    // Outline box.
    strokeRect(a, e, inset, inset, w - inset * 2, h - inset * 2, color);
  } else if (style === 1) {
    // Stacked bars — reads as glyphs at this size.
    let y = inset;
    while (y < h - inset - 1) {
      const bw = irange(rng, 4, Math.max(5, w - inset * 2));
      const bx = inset + irange(rng, 0, Math.max(0, w - inset * 2 - bw));
      px(a, bx, y, bw, 2, color);
      px(e, bx, y, bw, 2, '#ffffff');
      y += 4;
    }
  } else {
    // Vertical tube with cross ticks.
    const x = w >> 1;
    px(a, x, inset, 2, h - inset * 2, color);
    px(e, x, inset, 2, h - inset * 2, '#ffffff');
    for (let y = inset + 2; y < h - inset; y += 5) {
      const tw = irange(rng, 3, 7);
      px(a, x - tw, y, tw + 2, 2, color);
      px(e, x - tw, y, tw + 2, 2, '#ffffff');
    }
  }

  // A dead segment. Every sign in a district like this has one.
  if (chance(rng, 0.35)) {
    const dx = irange(rng, 0, w - 4);
    const dy = irange(rng, 0, h - 4);
    px(a, dx, dy, 4, 4, R[1]);
    px(e, dx, dy, 4, 4, '#000000');
  }
}

function strokeRect(a: Ctx, e: Ctx, x: number, y: number, w: number, h: number, c: string): void {
  for (const ctx of [a, e]) {
    const col = ctx === a ? c : '#ffffff';
    px(ctx, x, y, w, 2, col);
    px(ctx, x, y + h - 2, w, 2, col);
    px(ctx, x, y, 2, h, col);
    px(ctx, x + w - 2, y, 2, h, col);
  }
}

// ───────────────────────────────────────────────────────── atlas assembly ────

export interface AtlasIndex {
  readonly facades: readonly Region[];
  readonly roofs: readonly Region[];
  readonly ground: Region;
  readonly props: Readonly<Record<PropKind, readonly Region[]>>;
  readonly signs: readonly Region[];
  /** [look][dir][frame] */
  readonly characters: readonly (readonly (readonly Region[])[])[];
}

export const FACADE_VARIANTS = 8;
export const ROOF_VARIANTS = 3;
export const SIGN_VARIANTS = 24;
export const PROP_VARIANTS = 3;
export const CHARACTER_LOOKS = 6;

export function buildAtlas(atlas: Atlas, seed = 1337, litChance = 0.42): AtlasIndex {
  const rng = makeRng(seed);
  const ramps: RampName[] = ['concrete', 'brick', 'steel'];

  const facades: Region[] = [];
  for (let i = 0; i < FACADE_VARIANTS; i++) {
    facades.push(
      atlas.add(`facade-${i}`, FACADE_TILE, FACADE_TILE, (a, e) =>
        drawFacadeTile(a, e, rng, { ramp: ramps[i % ramps.length]!, litChance }),
      ),
    );
  }

  const roofs: Region[] = [];
  for (let i = 0; i < ROOF_VARIANTS; i++) {
    roofs.push(
      atlas.add(`roof-${i}`, FACADE_TILE, FACADE_TILE, (a, e) =>
        drawRoofTile(a, e, rng, ramps[i % ramps.length]!),
      ),
    );
  }

  const ground = atlas.add('ground', FACADE_TILE * 2, FACADE_TILE * 2, (a, e) =>
    drawGroundTile(a, e, rng, 0.85),
  );

  const props = {} as Record<PropKind, Region[]>;
  for (const kind of Object.keys(PROP_SIZE) as PropKind[]) {
    const [w, h] = PROP_SIZE[kind];
    props[kind] = [];
    for (let v = 0; v < PROP_VARIANTS; v++) {
      props[kind].push(atlas.add(`prop-${kind}-${v}`, w, h, (a, e) => drawProp(a, e, rng, kind)));
    }
  }

  const signs: Region[] = [];
  for (let i = 0; i < SIGN_VARIANTS; i++) {
    const [w, h] = SIGN_SIZE[i % SIGN_SIZE.length]!;
    signs.push(atlas.add(`sign-${i}`, w, h, (a, e) => drawSign(a, e, rng, w, h)));
  }

  const characters: Region[][][] = [];
  const cloths: RampName[] = ['cloth', 'concrete', 'brick', 'steel', 'rust', 'cloth'];
  for (let look = 0; look < CHARACTER_LOOKS; look++) {
    const l: CharacterLook = {
      cloth: cloths[look % cloths.length]!,
      accent: NEON_NAMES[look % NEON_NAMES.length]!,
      hasCoat: look % 2 === 0,
    };
    const byDir: Region[][] = [];
    for (let dir = 0; dir < DIRECTIONS; dir++) {
      const byFrame: Region[] = [];
      for (let f = 0; f < WALK_FRAMES; f++) {
        byFrame.push(
          atlas.add(`char-${look}-${dir}-${f}`, CHAR_W, CHAR_H, (a, e) =>
            drawCharacter(a, e, l, dir, f),
          ),
        );
      }
      byDir.push(byFrame);
    }
    characters.push(byDir);
  }

  return { facades, roofs, ground, props, signs, characters };
}
