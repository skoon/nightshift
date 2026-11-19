/**
 * The district's 16-colour palette: violet concrete against cyan and amber.
 *
 * Every sprite indexes this table by character, so the art is constrained to a
 * single cohesive ramp. Indices 0-6 are the dark ramp; its blue-grey was shifted
 * to plum and navy so the facades, the streets and the character share the
 * reference's violet city rather than a neutral one. Indices 7-c are the *neon
 * set*: the atlas baker derives the bloom mask from exactly those pixels, which
 * is why a character's visor and a takeaway sign glow while their jacket does
 * not.
 */

export const PALETTE: readonly string[] = [
  '#05040c', // 0 void
  '#120e1e', // 1 ink
  '#201834', // 2 shadow
  '#33264a', // 3 concrete
  '#4a3a63', // 4 concrete lit
  '#655278', // 5 edge
  '#101a33', // 6 deep navy
  '#2ee6d6', // 7 cyan
  '#8df9ff', // 8 pale cyan
  '#b85e12', // 9 amber deep
  '#ffb347', // a amber
  '#ffe3a3', // b pale amber
  '#c14b7a', // c magenta
  '#c9976a', // d skin
  '#e8f1f5', // e bone
  '#8a1f2f', // f rust
]

export const TRANSPARENT = '.'

/** Palette indices that write into the emissive (bloom) mask. */
export const NEON_INDICES: ReadonlySet<string> = new Set(['7', '8', '9', 'a', 'b', 'c'])

export const AMBER = '#ffb347'
export const CYAN = '#2ee6d6'
export const MAGENTA = '#c14b7a'
export const BONE = '#e8f1f5'
