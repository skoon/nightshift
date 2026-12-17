import { describe, expect, it } from 'vitest';
import { LightPool, type PointLight } from '../../src/render/Lighting';

const L = (x: number, priority = 1): PointLight => ({ x, y: 2, z: 0, color: 0xffffff, radius: 6, intensity: 1, priority });
const focus = { x: 0, y: 0, z: 0 };

describe('LightPool', () => {
  it('keeps at most 8 of 12 requested lights, nearest first', () => {
    const pool = new LightPool(8);
    for (let i = 0; i < 12; i++) pool.request(`l${i}`, L(i));
    const active = pool.commit(focus, 1);
    expect(active).toHaveLength(8);
    expect(active).not.toContain('l11');
    expect(active).toContain('l0');
  });

  it('prefers higher priority over nearer distance', () => {
    const pool = new LightPool(2);
    pool.request('near1', L(1));
    pool.request('near2', L(2));
    pool.request('far-important', L(50, 5));
    expect(pool.commit(focus, 1)).toContain('far-important');
  });

  it('keeps slot assignments stable across identical frames', () => {
    const pool = new LightPool(4);
    const req = (): void => ['a', 'b', 'c', 'd'].forEach((k, i) => pool.request(k, L(i)));
    req();
    pool.commit(focus, 1);
    const first = pool.slotsSnapshot();
    req();
    pool.commit(focus, 2);
    expect(pool.slotsSnapshot()).toEqual(first);
  });

  it('frees the slot of a light not requested this frame', () => {
    const pool = new LightPool(2);
    pool.request('a', L(1));
    pool.request('b', L(2));
    pool.commit(focus, 1);
    pool.request('a', L(1));
    pool.request('c', L(3));
    const active = pool.commit(focus, 2);
    expect(active.sort()).toEqual(['a', 'c']);
  });

  it('keeps already-active lights over tied newcomers (no flicker)', () => {
    const pool = new LightPool(2);
    pool.request('old', L(5));
    pool.commit(focus, 1);
    pool.request('newer', L(5));
    pool.request('old', L(5));
    pool.commit(focus, 2);
    pool.request('old', L(5));
    pool.request('newer', L(5));
    pool.request('newest', L(5));
    const active = pool.commit(focus, 3);
    expect(active.sort()).toEqual(['newer', 'old'].sort());
    expect(active).toHaveLength(2);
  });

  it('writes active count and packed colors to the uniforms', () => {
    const pool = new LightPool(8);
    pool.request('a', { ...L(1), color: 0xff0000, intensity: 2, radius: 5 });
    pool.commit(focus, 1);
    expect(pool.uniforms.uLightCount.value).toBe(1);
    const c = pool.uniforms.uLightColor.value[0];
    expect([c?.x, c?.y, c?.z, c?.w]).toEqual([2, 0, 0, 5]);
  });
});
