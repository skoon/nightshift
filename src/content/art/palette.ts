/**
 * The district's 16-colour palette: sodium amber against wet cyan.
 *
 * Every sprite indexes this table by character, so the art is constrained to a
 * single cohesive ramp. Indices 7-c are the *neon set*: the atlas baker derives
 * the bloom mask from exactly those pixels, which is why a character's visor and
 * a takeaway sign glow while their jacket does not.
 */

export const PALETTE: readonly string[] = [
  '#05080c', // 0 void
  '#0f1620', // 1 ink
  '#1b2430', // 2 shadow
  '#2a3746', // 3 concrete
  '#3d4f63', // 4 concrete lit
  '#5a6f85', // 5 edge
  '#0f2f3a', // 6 deep teal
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
