import { describe, expect, it } from 'vitest';
import { BuildingBatch, boxGeometry, packBuilding, type BuildingInstance } from '../../src/render/BuildingBatch';

const b: BuildingInstance = { x: 4, z: -2, w: 6, d: 8, h: 12, y0: 0, facade: 3, roof: 1, seed: 77, lit: 0.4, interior: false };

describe('packBuilding', () => {
  it('writes base-centered translation, size as scale, and style', () => {
    const m = new Float32Array(16);
    const style = new Float32Array(4);
    const mode = new Float32Array(1);
    packBuilding(b, m, style, mode, 0);
    expect(Array.from(m)).toEqual([6, 0, 0, 0, 0, 12, 0, 0, 0, 0, 8, 0, 4, 0, -2, 1]);
    expect(Array.from(style)).toEqual([3, 1, 77, Math.fround(0.4)]);
    expect(mode[0]).toBe(0);
    packBuilding({ ...b, interior: true }, m, style, mode, 0);
    expect(mode[0]).toBe(1);
  });
});

describe('boxGeometry', () => {
  it('has five faces (no bottom) as 10 triangles', () => {
    const g = boxGeometry();
    expect((g.index?.count ?? 0) / 3).toBe(10);
  });
  it('uses flat per-face normals', () => {
    const g = boxGeometry();
    const n = g.getAttribute('normal');
    const idx = g.index;
    if (!idx) throw new Error('no index');
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t);
      for (let k = 1; k < 3; k++) {
        const v = idx.getX(t + k);
        expect([n.getX(v), n.getY(v), n.getZ(v)]).toEqual([n.getX(a), n.getY(a), n.getZ(a)]);
      }
    }
  });
});

describe('BuildingBatch', () => {
  it('draws every building as one instanced mesh', () => {
    const batch = new BuildingBatch(null, 300);
    batch.setAll(Array.from({ length: 300 }, (_, i) => ({ ...b, x: i })));
    expect(batch.mesh.count).toBe(300);
  });
  it('throws when given more buildings than capacity', () => {
    const batch = new BuildingBatch(null, 2);
    expect(() => batch.setAll([b, b, b])).toThrow(/capacity/);
  });
});
