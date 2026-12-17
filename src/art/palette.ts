// The district palette. Wet concrete and sodium-starved blues, with neon reserved for emissive.

export const P = {
  ink: '#07080d',
  night0: '#0c0e18',
  night1: '#141827',
  night2: '#1d2236',
  night3: '#2a3049',
  steel0: '#323a4f',
  steel1: '#46506a',
  steel2: '#5f6b86',
  steel3: '#8592ad',
  fog: '#a9b4cc',
  concrete0: '#2b2a30',
  concrete1: '#3c3a41',
  concrete2: '#55525a',
  concrete3: '#77737b',
  rust0: '#3a2121',
  rust1: '#5c2f27',
  rust2: '#8a4a33',
  rust3: '#b8714a',
  moss0: '#1e2a26',
  moss1: '#2f4039',
  moss2: '#4b6355',
  tile0: '#233038',
  tile1: '#30434d',
  tile2: '#4a6470',
  skin0: '#6b4635',
  skin1: '#a26f55',
  skin2: '#d39f80',
  skin3: '#f0c7a6',
  cloth0: '#1c1a26',
  cloth1: '#2e2b3e',
  cloth2: '#47425e',
  bone: '#d9d2c5',
  paper: '#e9e2cf',
  warm: '#ffcf7a',
  amber: '#ff9f3a',
  pink: '#ff3d8b',
  magenta: '#e83cff',
  violet: '#8b5cff',
  cyan: '#38e7ff',
  teal: '#2fffc0',
  red: '#ff3a3a',
  lime: '#b6ff4a',
  white: '#ffffff',
} as const;

export const NEON = [P.pink, P.cyan, P.magenta, P.amber, P.teal, P.violet, P.red, P.lime, P.warm] as const;

/** Mix two #rrggbb colors; t in [0,1]. */
export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number): number => {
    const x = (pa >> shift) & 255;
    const y = (pb >> shift) & 255;
    return Math.round(x + (y - x) * t);
  };
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

export function dim(c: string, t: number): string {
  return mix(c, '#000000', t);
}
