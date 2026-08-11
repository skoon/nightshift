/**
 * One palette for the whole district. HD-2D reads as pixel art largely because
 * the colour count is small and deliberate; letting each generator invent its
 * own greys is the fastest way to make a procedural scene look like noise.
 *
 * Ramps are dark→light, 5 steps. Draw code picks a ramp and an index, never a
 * raw hex value.
 */

export type Ramp = readonly [string, string, string, string, string];

export const RAMPS = {
  concrete: ['#1a1f2b', '#272e3f', '#39435b', '#4d5a76', '#657394'],
  brick: ['#1f171b', '#312026', '#472c34', '#5d3a43', '#764c55'],
  steel: ['#151b25', '#212a38', '#31404f', '#4a5d76', '#6f88a4'],
  // Brighter than the original ramp: at the sRGB->linear decode the old steps
  // (peak #44506a) rendered as near-zero linear light even under full
  // ambient, which is why the street used to read as a flat navy void.
  asphalt: ['#161b26', '#212838', '#2e3850', '#3d4a68', '#5a6c8c'],
  skin: ['#2a1a1e', '#4a2f31', '#6d4a46', '#8f6a5e', '#b08b78'],
  cloth: ['#101724', '#1a2436', '#28354c', '#3a4a66', '#4f6383'],
  rust: ['#241811', '#3a2718', '#553520', '#6e4527', '#8a5a33'],
} as const satisfies Record<string, Ramp>;

export type RampName = keyof typeof RAMPS;

/** Neon. These are the only saturated colours in the game — spend them. */
export const NEON = {
  magenta: '#ff3d9a',
  cyan: '#39f2f2',
  amber: '#ffb03a',
  lime: '#8dff5a',
  violet: '#a86bff',
  blood: '#ff4d4d',
  ice: '#bfe8ff',
} as const;

export type NeonName = keyof typeof NEON;
export const NEON_NAMES = Object.keys(NEON) as NeonName[];

/** Windows that are lit, at night, in a district nobody can afford to leave. */
export const WINDOW_LIT = ['#ffd9a0', '#ffb86b', '#9fdcff', '#ffe9c7', '#7fd4c8'] as const;
