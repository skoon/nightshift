// Small pixel-art drawing helpers over a 2D context (integer coordinates only).
import type { Ctx2D } from '../render/Atlas';

export function px(c: Ctx2D, x: number, y: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(x, y, 1, 1);
}

export function rect(c: Ctx2D, x: number, y: number, w: number, h: number, color: string): void {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

export function hline(c: Ctx2D, x: number, y: number, w: number, color: string): void {
  rect(c, x, y, w, 1, color);
}

export function vline(c: Ctx2D, x: number, y: number, h: number, color: string): void {
  rect(c, x, y, 1, h, color);
}

export function frame(c: Ctx2D, x: number, y: number, w: number, h: number, color: string): void {
  hline(c, x, y, w, color);
  hline(c, x, y + h - 1, w, color);
  vline(c, x, y, h, color);
  vline(c, x + w - 1, y, h, color);
}

/** Checkerboard dither of `color` over a rect; `phase` 0/1 picks the parity. */
export function dither(c: Ctx2D, x: number, y: number, w: number, h: number, color: string, phase = 0): void {
  c.fillStyle = color;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if ((i + j + phase) % 2 === 0) c.fillRect(x + i, y + j, 1, 1);
}

/** Sparse noise speckle with deterministic hash, density in [0,1]. */
export function speckle(c: Ctx2D, x: number, y: number, w: number, h: number, color: string, density: number, seed: number): void {
  c.fillStyle = color;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      if (hash2(i + x * 7, j + y * 13, seed) < density) c.fillRect(x + i, y + j, 1, 1);
    }
  }
}

/** Filled ellipse, pixel-exact. */
export function ellipse(c: Ctx2D, cx: number, cy: number, rx: number, ry: number, color: string): void {
  c.fillStyle = color;
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      if ((x * x) / (rx * rx + 0.25) + (y * y) / (ry * ry + 0.25) <= 1) c.fillRect(cx + x, cy + y, 1, 1);
    }
  }
}

export function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
