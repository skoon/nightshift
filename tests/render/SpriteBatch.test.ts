import { describe, expect, it } from 'vitest';
import { packInstance, SpriteBatch, type SpriteInstance } from '../../src/render/SpriteBatch';
import type { AtlasFrame } from '../../src/render/Atlas';

const frame: AtlasFrame = { u0: 0.25, v0: 0.5, u1: 0.375, v1: 0.75, w: 16, h: 32, x: 0, y: 0 };
const s = (x: number): SpriteInstance => ({
  x,
  y: 0,
  z: 2,
  frame,
  widthM: 1,
  heightM: 2,
  mode: 'billboard',
  emissive: 0,
  flipX: false,
  lit: 1,
});

describe('packInstance', () => {
  it('writes translation and scale into the matrix and uv/params into attributes', () => {
    const m = new Float32Array(16);
    const uv = new Float32Array(4);
    const params = new Float32Array(4);
    packInstance({ ...s(3), flipX: true, emissive: 0.5 }, m, uv, params, 0);
    expect(Array.from(m)).toEqual([1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 3, 0, 2, 1]);
    expect(Array.from(uv)).toEqual([0.25, 0.5, 0.375, 0.75]);
    expect(params[0]).toBe(-10); // camera-facing sentinel
    expect(params[1]).toBe(0.5);
    expect(params[2]).toBe(1);
    expect(params[3]).toBe(1);
  });
  it('packs the sign state next to the flip bit (flip + 2 × state)', () => {
    const m = new Float32Array(16);
    const uv = new Float32Array(4);
    const p = new Float32Array(4);
    packInstance({ ...s(0), flipX: false }, m, uv, p, 0);
    expect(p[2]).toBe(0);
    packInstance({ ...s(0), flipX: true, sign: 'flicker' }, m, uv, p, 0);
    expect(p[2]).toBe(3);
    packInstance({ ...s(0), flipX: false, sign: 'broken' }, m, uv, p, 0);
    expect(p[2]).toBe(4);
    packInstance({ ...s(0), flipX: true, sign: 'steady' }, m, uv, p, 0);
    expect(p[2]).toBe(1);
  });
  it('encodes fixed yaw and ground decals', () => {
    const m = new Float32Array(16);
    const uv = new Float32Array(4);
    const p = new Float32Array(4);
    packInstance({ ...s(0), mode: { yaw: Math.PI / 2 } }, m, uv, p, 0);
    expect(p[0]).toBeCloseTo(Math.PI / 2, 6);
    packInstance({ ...s(0), mode: 'ground' }, m, uv, p, 0);
    expect(p[0]).toBe(-20);
  });
});

describe('SpriteBatch', () => {
  it('counts adds and removes', () => {
    const b = new SpriteBatch('t', null, 8, false);
    const a = b.add(s(0));
    b.add(s(1));
    b.add(s(2));
    expect(b.count).toBe(3);
    b.remove(a);
    expect(b.count).toBe(2);
  });
  it('reuses removed handles', () => {
    const b = new SpriteBatch('t', null, 8, false);
    const a = b.add(s(0));
    b.remove(a);
    expect(b.add(s(1))).toBe(a);
  });
  it('keeps other sprites addressable after a swap-remove', () => {
    const b = new SpriteBatch('t', null, 8, false);
    const a = b.add(s(0));
    const c = b.add(s(5));
    b.remove(a);
    b.set(c, s(7));
    expect(b.get(c).x).toBe(7);
  });
  it('throws past capacity and on unknown handles', () => {
    const b = new SpriteBatch('t', null, 1, false);
    b.add(s(0));
    expect(() => b.add(s(1))).toThrow(/capacity/);
    expect(() => b.remove(99)).toThrow(/unknown/);
  });
});
