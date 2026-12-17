// Aspect-preserving letterbox for the 480×270 upscale. Nearest filtering keeps pixels square;
// fractional scales are allowed so the image always fills the window's limiting axis.

export const INTERNAL_W = 480;
export const INTERNAL_H = 270;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  scale: number;
}

export function fitRect(cw: number, ch: number, sw = INTERNAL_W, sh = INTERNAL_H): Rect {
  const scale = Math.min(cw / sw, ch / sh);
  const w = Math.round(sw * scale);
  const h = Math.round(sh * scale);
  return { x: Math.floor((cw - w) / 2), y: Math.floor((ch - h) / 2), w, h, scale };
}
