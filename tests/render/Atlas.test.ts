import { describe, expect, it } from 'vitest';
import { ShelfPacker } from '../../src/render/ShelfPacker';
import { Rng } from '../../src/core/Rng';

describe('ShelfPacker', () => {
  it('packs 200 random rects into 1024² without overlap and in bounds', () => {
    const p = new ShelfPacker(1024, 1024, 1);
    const rng = Rng.fromSeed(7);
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < 200; i++) {
      const w = rng.int(4, 48);
      const h = rng.int(4, 48);
      const at = p.place(w, h);
      placed.push({ ...at, w, h });
    }
    for (const a of placed) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(1024);
      expect(a.y + a.h).toBeLessThanOrEqual(1024);
    }
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a = placed[i]!;
        const b = placed[j]!;
        const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
        expect(overlap).toBe(false);
      }
    }
  });

  it('throws a descriptive error when full', () => {
    const p = new ShelfPacker(64, 64, 0);
    p.place(64, 60);
    expect(() => p.place(10, 10)).toThrow(/full.*10×10/);
  });

  it('rejects a rect larger than the sheet', () => {
    expect(() => new ShelfPacker(64, 64, 0).place(65, 4)).toThrow(/full/);
  });
});
