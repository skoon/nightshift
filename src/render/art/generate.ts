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

function hexToRgb(hex: string): readonly [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * createBuildingMaterial (Materials.ts) has no separate emissive texture the
 * way sprites do — it reads its bloom mask straight out of the ALBEDO
 * texture's alpha channel (`float emissive = texel.a`). Canvas fillRect
 * always paints fully opaque, so every facade/roof pixel drawn the normal
 * way ends up alpha=1 — every wall would read as 100% emissive, which both
 * bypasses ns_light() shading entirely (mix(lit, albedo, 1.0) = albedo) and
 * floods the bloom pass with the whole building instead of just its windows.
 * This bakes the already-authored emissive canvas (white=bloom, per the
 * house rules) into the albedo canvas's alpha channel so that contract is
 * actually satisfied, without changing createBuildingMaterial's signature —
 * main.ts's single-texture call site keeps working untouched.
 */
function bakeEmissiveAlpha(a: Ctx, e: Ctx, w: number, h: number): void {
  // getImageData/putImageData read and write in absolute canvas pixels and
  // ignore the current transform, but Atlas.add() translates each context to
  // its shelf-packed cell before calling the draw function — (0,0) here is
  // that cell's origin on screen, not the atlas's. Read the translation back
  // out so this works both for packed atlas cells and untranslated standalone
  // tiles (e.g. if ever reused outside Atlas.add).
  const t = a.getTransform();
  const ox = Math.round(t.e);
  const oy = Math.round(t.f);
  const albedo = a.getImageData(ox, oy, w, h);
  const emissive = e.getImageData(ox, oy, w, h);
  for (let i = 0; i < albedo.data.length; i += 4) {
    albedo.data[i + 3] = emissive.data[i]!;
  }
  a.putImageData(albedo, ox, oy);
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

  // R[3]/R[4], not R[1]/R[2]: walls now actually receive ns_light() shading
  // (see bakeEmissiveAlpha) instead of bypassing straight to raw albedo, and
  // the darkest ramp steps read as a black silhouette under night ambient —
  // same failure mode the ground and roof tiles hit before their base tone
  // moved up. Windows and pilasters still use the full ramp for contrast.
  ditherV(a, 0, 0, S, S, R[3], R[4]);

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

  bakeEmissiveAlpha(a, e, S, S);
}

/**
 * Roof tile. Under the 35° camera, low buildings show their roof as a large
 * fraction of screen area — this is a full rooftop scene, not a repeating
 * texture (the geometry stretches one tile across the whole footprint), so it
 * has to carry its own detail rather than tiling. Mid-to-bright ramp steps
 * only: the darkest two steps of a ramp multiply down to near-zero under
 * night ambient and that is exactly the "black diamond" problem being fixed.
 */
export function drawRoofTile(a: Ctx, e: Ctx, rng: Rng, ramp: RampName): void {
  const R = RAMPS[ramp];
  const S = FACADE_TILE;

  ditherV(a, 0, 0, S, S, R[2], R[3]);
  for (let i = 0, n = S * S * 0.1; i < n; i++) {
    const x = irange(rng, 0, S - 1);
    const y = irange(rng, 0, S - 1);
    px(a, x, y, 1, 1, rng() < 0.5 ? R[1] : R[4]);
  }

  // Parapet: dark on the far edges, catching light on the near ones.
  px(a, 0, 0, S, 2, R[1]);
  px(a, 0, 0, 2, S, R[1]);
  px(a, 0, S - 2, S, 2, R[4]);
  px(a, S - 2, 0, 2, S, R[4]);

  const spot = (): readonly [number, number] => [irange(rng, 4, S - 18), irange(rng, 4, S - 18)];

  // Roof kit (AC unit, vent, tank) is always drawn from the steel/rust ramps,
  // but the roof BASE cycles concrete/brick/steel (see the `ramp` param) —
  // on the steel-based third of roof variants, the AC unit's steel[2] fill
  // used to exactly match the tile's own R[2] base fill and vanish into it,
  // which was a real contributor to "roofs are featureless diamonds", not
  // just a lighting problem. A fixed dark outline reads against all three
  // base ramps, so kit silhouettes stay legible no matter which roof they
  // land on.
  const OUTLINE = '#0a0d13';
  const kitOutline = (x: number, y: number, w: number, h: number): void =>
    px(a, x - 1, y - 1, w + 2, h + 2, OUTLINE);

  // AC condenser unit with a grille and a status LED.
  if (chance(rng, 0.8)) {
    const [x, y] = spot();
    const w = irange(rng, 10, 14);
    const h = irange(rng, 8, 11);
    px(a, x + 1, y + h, w, 2, RAMPS.concrete[0]);
    kitOutline(x, y, w, h);
    px(a, x, y, w, h, RAMPS.steel[2]);
    px(a, x, y, w, 2, RAMPS.steel[4]);
    for (let i = 2; i < w - 2; i += 3) px(a, x + i, y + 2, 1, h - 3, RAMPS.steel[0]);
    px(a, x + w - 3, y + h - 3, 2, 2, NEON.blood);
    px(e, x + w - 3, y + h - 3, 2, 2, '#ffffff');
  }

  // Vent stack with a cap.
  if (chance(rng, 0.7)) {
    const [x, y] = spot();
    px(a, x + 1, y + 9, 6, 2, RAMPS.concrete[0]);
    kitOutline(x, y, 5, 9);
    px(a, x, y, 5, 9, RAMPS.steel[3]);
    px(a, x, y, 5, 2, RAMPS.steel[4]);
    px(a, x - 1, y - 2, 7, 3, RAMPS.steel[1]);
  }

  // Squat water tank / bulk tank.
  if (chance(rng, 0.45)) {
    const [x, y] = spot();
    const w = 12;
    const h = 15;
    px(a, x + 1, y + h, w, 2, RAMPS.concrete[0]);
    kitOutline(x, y, w, h);
    ditherV(a, x, y + 2, w, h - 2, RAMPS.rust[2], RAMPS.rust[1]);
    px(a, x, y, w, 3, RAMPS.rust[3]);
    px(a, x, y + 2, w, 1, RAMPS.rust[0]);
  }

  // Skylight — the one bit of roof that is meant to glow, warm light bleeding
  // up through glass with a silhouette punched into the emissive mask. Small
  // and dithered rather than a flat saturated fill: this whole tile gets
  // stretched over the building footprint with no mipmapping, so a bold flat
  // colour block here becomes a solid-colour aliasing artefact the moment the
  // roof is small on screen (i.e. most roofs, most of the time).
  if (chance(rng, 0.5)) {
    const [x, y] = spot();
    const w = 7;
    const h = 5;
    const lit = pick(rng, WINDOW_LIT);
    ditherV(a, x, y, w, h, lit, R[3]);
    px(a, x, y, w, 1, R[0]);
    px(a, x, y + h - 1, w, 1, R[0]);
    px(a, x + (w >> 1), y, 1, h, R[0]);
    px(e, x + 1, y + 1, w - 2, h - 2, '#707070');
  }

  // Puddle sheen — roofs pool water too, and a bright rim reads even without
  // the ground shader's screen-space reflection trick. Dithered for the same
  // anti-aliasing reason as the skylight above.
  if (chance(rng, 0.55)) {
    const [x, y] = spot();
    const w = irange(rng, 6, 10);
    const h = irange(rng, 4, 6);
    ditherV(a, x, y, w, h, R[4], R[3]);
  }

  // Low railing along one edge.
  if (chance(rng, 0.6)) {
    const y = S - 6;
    for (let x = 3; x < S - 3; x += 4) px(a, x, y, 1, 5, RAMPS.steel[1]);
    px(a, 3, y, S - 6, 1, RAMPS.steel[4]);
  }

  // Antenna mast: a tall thin silhouette element with a couple of cross-bars
  // and a red aircraft-warning light at the tip. Roofs are a large fraction of
  // screen area under the 35° camera (this comment block's own opening line),
  // and everything else on one is a squat box — a mast is the one piece of
  // roof kit that breaks the skyline silhouette with a vertical line instead
  // of another rectangle.
  if (chance(rng, 0.65)) {
    const [x, y] = spot();
    const h = irange(rng, 14, 20);
    const my = Math.max(0, y - h + 9);
    px(a, x, my, 1, h, RAMPS.steel[3]);
    px(a, x - 1, my + h - 2, 3, 1, RAMPS.steel[1]);
    for (let cy = my + 4; cy < my + h - 4; cy += 6) {
      px(a, x - 2, cy, 5, 1, RAMPS.steel[2]);
    }
    px(a, x, my, 1, 1, NEON.blood);
    px(e, x, my, 1, 1, '#ffffff');
  }

  bakeEmissiveAlpha(a, e, S, S);
}

// ──────────────────────────────────────────────────────────────── ground ────

export function drawGroundTile(a: Ctx, _e: Ctx, rng: Rng, wet: number): void {
  const R = RAMPS.asphalt;
  const S = FACADE_TILE * 2;

  // FLAT base, not a dithered gradient. This texture tiles 32× across the
  // street; any vertical ramp inside the cell makes the seams line up into an
  // unmistakable checkerboard the moment it repeats.
  //
  // Base is R[2] (mid ramp), not R[1] (near-darkest): the roof tile made the
  // same mistake and read as a black void until its base moved up two steps.
  // Dry asphalt under a lit sky should be a legible mid-grey, not the
  // second-darkest colour in a 5-step ramp.
  px(a, 0, 0, S, S, R[2]);

  // Value break-up has to be noise, not structure, for the same reason.
  for (let i = 0, n = S * S * 0.14; i < n; i++) {
    const x = irange(rng, 0, S - 1);
    const y = irange(rng, 0, S - 1);
    const t = rng();
    px(a, x, y, 1, 1, t < 0.4 ? R[1] : t < 0.75 ? R[3] : R[0]);
  }
  // Coarse aggregate.
  for (let i = 0, n = 40; i < n; i++) {
    px(a, irange(rng, 0, S - 2), irange(rng, 0, S - 2), 2, 2, rng() < 0.5 ? R[1] : R[3]);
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
  //
  // They also get a faint direct albedo sheen so a puddle reads as a shape
  // even in frames with no neon overhead for the reflection to pick up. Kept
  // deliberately subtle and single-toned (no bullseye rim/centre split) —
  // this tile repeats 32× across the street, so any bold, sharply-contoured
  // shape here turns into an obvious stamped-grid pattern at that scale.
  // Smaller, softer, more numerous puddles read as texture instead of tiling.
  const sheen = hexToRgb(R[3]);
  const img = a.getImageData(0, 0, S, S);
  for (let i = 0, n = irange(rng, 3, 5); i < n; i++) {
    const cx = irange(rng, 0, S - 1);
    const cy = irange(rng, 0, S - 1);
    const rx = irange(rng, 3, 8);
    const ry = irange(rng, 2, 5);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = Math.min(Math.abs(x - cx), S - Math.abs(x - cx)) / rx;
        const dy = Math.min(Math.abs(y - cy), S - Math.abs(y - cy)) / ry;
        const d = dx * dx + dy * dy;
        if (d > 1) continue;
        const strength = (1 - d) ** 0.7;
        const v = Math.round(255 * wet * strength);
        const o = (y * S + x) * 4;
        if (v > img.data[o + 3]!) img.data[o + 3] = v;

        const t = wet * strength * 0.18;
        img.data[o] = img.data[o]! + (sheen[0] - img.data[o]!) * t;
        img.data[o + 1] = img.data[o + 1]! + (sheen[1] - img.data[o + 1]!) * t;
        img.data[o + 2] = img.data[o + 2]! + (sheen[2] - img.data[o + 2]!) * t;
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
export const ROOF_VARIANTS = 6;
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
