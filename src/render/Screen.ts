/**
 * Fixed internal render resolution and the world scale everything else assumes.
 *
 * The entire game is authored, shaded and post-processed at 480x270 and then
 * nearest-neighbour upscaled to the canvas. This is both the art style and the
 * reason the frame budget holds.
 */

export const RENDER_WIDTH = 480
export const RENDER_HEIGHT = 270

/** Art pixels per world metre. One authored pixel lands on ~one screen pixel. */
export const PIXELS_PER_METER = 12
export const VIEW_HEIGHT_METERS = RENDER_HEIGHT / PIXELS_PER_METER

/** Lit geometry: renders with lighting into the scene target. */
export const LAYER_LIT = 0
/** Emissive-only duplicates: render into the bloom source target. */
export const LAYER_EMISSIVE = 1
