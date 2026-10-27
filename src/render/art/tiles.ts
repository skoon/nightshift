/**
 * Optional tileset art path (?art=tiles).
 *
 * The procedural atlas in generate.ts stays the default and stays the fallback.
 * This module lets a hand-drawn PNG *overlay* whichever categories it actually
 * provides, leaving the rest procedural — so a sheet with nothing but facades
 * and ground is immediately useful, and nobody has to draw 6 looks × 8
 * directions × 4 frames of walk cycle before seeing a single tile on screen.
 *
 * Nothing here touches Atlas: `Atlas.add(name, w, h, draw)` hands the callback
 * contexts already clipped and translated to the cell, so a callback that calls
 * drawImage from a loaded sheet is an ordinary DrawFn. Everything downstream
 * (SpriteBatch, BuildingMesh, all three materials) consumes Region records and
 * two Textures and cannot tell which drew them.
 */

import type { Atlas, DrawFn, Region } from '../Atlas';
import type { AtlasIndex, PropKind } from './generate';

/** One run of equally-sized cells in the source sheet, in source pixels. */
export interface CategorySpec {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly count: number;
  /** Cells per row before wrapping down by `h`. Defaults to one long row. */
  readonly perRow?: number;
}

/**
 * A category can name several runs. Real sheets do not lay a category out as
 * one tidy block — the neon signs in the pack this was written against sit in
 * four separate clumps — and a run of `count: 1` covers a lone cell, so this
 * one type handles both without a second addressing mode.
 */
export type CategorySource = CategorySpec | readonly CategorySpec[];

function runs(source: CategorySource): readonly CategorySpec[] {
  return Array.isArray(source) ? source : [source as CategorySpec];
}

export interface SheetLayout {
  /**
   * URL(s) of the albedo sheet, served from public/ (not bundled — the §2
   * bundle budget is "≤3 MB gzipped excluding textures").
   *
   * Several sheets are stacked vertically into one virtual sheet, in order, so
   * every coordinate below is in that combined space — sheet 2's rows start at
   * sheet 1's height. That keeps multi-sheet support entirely inside the
   * loader: slicing, grading and mask derivation never learn about it.
   * tools/grid-overlay.mjs stacks the same way, so cell coordinates can still
   * be read straight off one labelled image.
   */
  readonly image: string | readonly string[];
  /** Optional hand-authored bloom mask. When absent the mask is derived; see
   *  deriveEmissive for why that is a heuristic and not a solution. */
  readonly emissiveImage?: string;
  /** Tuning knobs, applied once at load. See gradeSheet. */
  readonly exposure?: number;
  readonly tint?: readonly [number, number, number];
  readonly emissiveGain?: number;

  /**
   * This art's own pixel density, in pixels per world metre. Defaults to the
   * game's 16.
   *
   * Every scale problem a downloaded pack causes is this one number. RPG Maker
   * art is authored at one 48 px cell per map tile, which is roughly 1.5 m of
   * world — drop it in at the game's 16 px/m and that cell becomes 3 m, so you
   * get 3 m trash cans and 6 m shop signs. Setting the sheet's real density
   * fixes ground tiling, sign size and prop size together, because all three
   * derive world size from pixels.
   */
  readonly pixelsPerMetre?: number;

  readonly facades?: CategorySource;
  readonly roofs?: CategorySource;
  /** Only the first cell is used — the ground is one repeating texture, not an
   *  atlas region (see createTileTexture). */
  readonly ground?: CategorySpec;
  readonly signs?: CategorySource;
  readonly props?: Partial<Record<PropKind, CategorySource>>;
  /**
   * Named signs, addressed by name rather than picked at random: a location's
   * `sign` field in locations.json names one of these and main.ts hangs it over
   * that location. This is the game's wayfinding — there is no map, so RAMEN
   * over the noodle stand is how you find the noodle stand.
   */
  readonly locationSigns?: Readonly<Record<string, CategorySpec>>;
}

export interface Sheet {
  readonly albedo: HTMLCanvasElement;
  readonly emissive: HTMLCanvasElement;
  readonly layout: SheetLayout;
}

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('tiles: 2D canvas context unavailable');
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

export async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  // decode() rejects with a useful message on 404/corrupt, where waiting on
  // onload would just hang forever.
  await img.decode();
  return img;
}

/**
 * Exposure and tint, baked into the sheet once at load.
 *
 * This knob exists because the failure it guards against has already happened
 * three times in this project: ns_posterize quantises every surface and the
 * night ambient is deliberately low, so art drawn at normal daylight values
 * lands under the quantisation floor and crushes to black (see the comments in
 * art/palette.ts and Materials.ts, both written after exactly that). A
 * downloaded tileset is drawn for daylight by default. When it comes out too
 * dark or too flat, the fix needs to be a number you tune against a screenshot,
 * not another shader session.
 */
function gradeSheet(imgs: readonly HTMLImageElement[], layout: SheetLayout): HTMLCanvasElement {
  const canvas = makeCanvas(
    Math.max(...imgs.map((i) => i.width)),
    imgs.reduce((sum, i) => sum + i.height, 0),
  );
  const ctx = ctx2d(canvas);
  let y = 0;
  for (const img of imgs) {
    ctx.drawImage(img, 0, y);
    y += img.height;
  }

  const exposure = layout.exposure ?? 1;
  const tint = layout.tint;
  if (exposure === 1 && !tint) return canvas;

  const [tr, tg, tb] = tint ?? [1, 1, 1];
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const p = data.data;
  for (let i = 0; i < p.length; i += 4) {
    p[i] = Math.min(255, p[i]! * exposure * tr);
    p[i + 1] = Math.min(255, p[i + 1]! * exposure * tg);
    p[i + 2] = Math.min(255, p[i + 2]! * exposure * tb);
  }
  ctx.putImageData(data, 0, 0);
  return canvas;
}

/**
 * A bloom mask, guessed from the albedo.
 *
 * The mask is not decoration: shaders/common.glsl.ts writes it to the scene
 * target's alpha, PostFX blooms it, and the ground shader samples that same
 * bloom buffer back as its wet-street reflection. So a wrong mask costs the
 * neon AND the puddles, in two files that look unrelated.
 *
 * Two populations are worth lighting: saturated bright pixels (neon tubing,
 * signage) and near-white ones (lit windows). Everything else stays matte.
 *
 * ponytail: a heuristic. It cannot know that a bright yellow wall is paint and
 * not a light. Upgrade path is already wired — author a mask beside the sheet
 * and set `emissiveImage` in the layout, and this function is skipped entirely.
 */
function deriveEmissive(albedo: HTMLCanvasElement, gain: number): HTMLCanvasElement {
  const out = makeCanvas(albedo.width, albedo.height);
  const octx = ctx2d(out);
  const src = ctx2d(albedo).getImageData(0, 0, albedo.width, albedo.height);
  const dst = octx.createImageData(albedo.width, albedo.height);
  const s = src.data;
  const d = dst.data;

  for (let i = 0; i < s.length; i += 4) {
    const r = s[i]!;
    const g = s[i + 1]!;
    const b = s[i + 2]!;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const max = Math.max(r, g, b);
    const sat = max === 0 ? 0 : (max - Math.min(r, g, b)) / max;

    const neon = sat > 0.45 ? clamp01((lum - 110) / 100) : 0;
    const window = clamp01((lum - 190) / 65);
    // Transparent pixels never bloom, whatever colour the file left under them.
    const mask = clamp01(Math.max(neon, window) * gain) * (s[i + 3]! / 255);

    const v = Math.round(mask * 255);
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255; // opaque, so drawing a cell fully replaces the black default
  }
  octx.putImageData(dst, 0, 0);
  return out;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Source rect of cell `i`, wrapping every `perRow` cells. */
function cellRect(spec: CategorySpec, i: number): [number, number, number, number] {
  const perRow = spec.perRow ?? spec.count;
  const col = i % perRow;
  const row = Math.floor(i / perRow);
  return [spec.x + col * spec.w, spec.y + row * spec.h, spec.w, spec.h];
}

/** One atlas cell per source cell, albedo and mask sampled through the same rect. */
function sliceCategory(atlas: Atlas, sheet: Sheet, name: string, source: CategorySource): Region[] {
  const out: Region[] = [];
  let n = 0;
  for (const spec of runs(source)) {
    for (let i = 0; i < spec.count; i++) {
      const [sx, sy, sw, sh] = cellRect(spec, i);
      out.push(
        atlas.add(`tile-${name}-${n++}`, sw, sh, (a, e) => {
          a.drawImage(sheet.albedo, sx, sy, sw, sh, 0, 0, sw, sh);
          e.drawImage(sheet.emissive, sx, sy, sw, sh, 0, 0, sw, sh);
        }),
      );
    }
  }
  if (out.length === 0) throw new Error(`tiles: category "${name}" declared but empty`);
  return out;
}

const urls = (v: string | readonly string[]): readonly string[] =>
  typeof v === 'string' ? [v] : v;

export async function loadSheet(layout: SheetLayout): Promise<Sheet> {
  const load = (v: string | readonly string[]) => Promise.all(urls(v).map(loadImage));
  const albedo = gradeSheet(await load(layout.image), layout);
  const emissive = layout.emissiveImage
    ? gradeSheet(await load(layout.emissiveImage), {} as SheetLayout)
    : deriveEmissive(albedo, layout.emissiveGain ?? 1);
  return { albedo, emissive, layout };
}

/**
 * Merge whatever the sheet provides over the procedural index.
 *
 * ponytail: the procedural cells for overridden categories are still drawn and
 * still packed, just never referenced — ~14 cells of a 2048² atlas. Cleaning
 * that up means splitting buildAtlas into per-category functions, which is a
 * bigger diff than the space is worth. Revisit if the packer ever runs out.
 */
export function overlayTileSheet(atlas: Atlas, base: AtlasIndex, sheet: Sheet): AtlasIndex {
  const l = sheet.layout;
  const props = l.props
    ? { ...base.props, ...sliceProps(atlas, sheet, l.props) }
    : base.props;

  return {
    ...base,
    facades: l.facades ? sliceCategory(atlas, sheet, 'facade', l.facades) : base.facades,
    roofs: l.roofs ? sliceCategory(atlas, sheet, 'roof', l.roofs) : base.roofs,
    signs: l.signs ? sliceCategory(atlas, sheet, 'sign', l.signs) : base.signs,
    props,
  };
}

function sliceProps(
  atlas: Atlas,
  sheet: Sheet,
  specs: Partial<Record<PropKind, CategorySource>>,
): Partial<Record<PropKind, readonly Region[]>> {
  const out: Partial<Record<PropKind, readonly Region[]>> = {};
  for (const [kind, spec] of Object.entries(specs) as [PropKind, CategorySource][]) {
    out[kind] = sliceCategory(atlas, sheet, `prop-${kind}`, spec);
  }
  return out;
}

/** Named landmark signs, keyed as locations.json refers to them. */
export function sliceLocationSigns(atlas: Atlas, sheet: Sheet): Record<string, Region> {
  const out: Record<string, Region> = {};
  for (const [name, spec] of Object.entries(sheet.layout.locationSigns ?? {})) {
    out[name] = sliceCategory(atlas, sheet, `locsign-${name}`, spec)[0]!;
  }
  return out;
}

/**
 * The ground is not an atlas region — it needs RepeatWrapping, which an atlas
 * cell cannot give it, so it has its own texture via createTileTexture. Returns
 * the size and DrawFn to hand that, or null to leave the ground procedural.
 */
export function groundTile(sheet: Sheet): { size: number; draw: DrawFn } | null {
  const spec = sheet.layout.ground;
  if (!spec) return null;
  const [sx, sy, sw, sh] = cellRect(spec, 0);
  if (sw !== sh) throw new Error(`tiles: ground cell must be square, got ${sw}×${sh}`);
  // createTileTexture passes the same context as both albedo and emissive, so
  // the ground has no bloom mask either way — matching the procedural path.
  return {
    size: sw,
    draw: (a) => a.drawImage(sheet.albedo, sx, sy, sw, sh, 0, 0, sw, sh),
  };
}
