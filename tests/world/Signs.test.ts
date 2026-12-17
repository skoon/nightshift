import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/Rng';
import { assignSignStates, isSign, type PropPlacement } from '../../src/world/Props';

const sign = (x: number, z: number, kind = 'wallsign:0'): PropPlacement => ({ kind, x, y: 4, z, mode: { yaw: 0 }, emissive: 1.6 });
const crate = (x: number): PropPlacement => ({ kind: 'crate', x, y: 0, z: 0, mode: 'billboard', emissive: 0 });

describe('isSign', () => {
  it('matches wall and blade signs only', () => {
    expect(['wallsign:3', 'blade:0', 'lamp', 'vending'].map(isSign)).toEqual([true, true, false, false]);
  });
});

describe('assignSignStates', () => {
  const field = (): PropPlacement[] => [
    ...Array.from({ length: 200 }, (_, i) => sign((i % 20) * 5 + 10, Math.floor(i / 20) * 5 + 10, i % 3 ? 'wallsign:1' : 'blade:2')),
    crate(1),
    crate(2),
  ];

  it('breaks exactly the requested number of signs, the ones nearest the spawn', () => {
    const props = field();
    props.push(sign(0.5, 0.5), sign(1, 0.2));
    const out = assignSignStates(props, Rng.fromSeed(1), { x: 0, z: 0 }, 0.1, 2);
    const broken = out.filter((p) => p.sign === 'broken');
    expect(broken.map((p) => [p.x, p.z])).toEqual([[0.5, 0.5], [1, 0.2]]);
  });

  it('flickers roughly the requested share of the remaining signs and leaves other props alone', () => {
    const out = assignSignStates(field(), Rng.fromSeed(2), { x: 0, z: 0 }, 0.1, 2);
    const flicker = out.filter((p) => p.sign === 'flicker').length;
    expect(flicker).toBeGreaterThan(8);
    expect(flicker).toBeLessThan(35);
    for (const p of out.filter((q) => !isSign(q.kind))) expect(p.sign).toBeUndefined();
    for (const p of out.filter((q) => isSign(q.kind))) expect(p.sign).toBeDefined();
  });

  it('is deterministic and does not mutate its input', () => {
    const props = field();
    const a = assignSignStates(props, Rng.fromSeed(3), { x: 0, z: 0 }, 0.1, 2);
    const b = assignSignStates(field(), Rng.fromSeed(3), { x: 0, z: 0 }, 0.1, 2);
    expect(a).toEqual(b);
    expect(props.every((p) => p.sign === undefined)).toBe(true);
  });

  it('copes with fewer signs than requested breaks', () => {
    const out = assignSignStates([sign(1, 1), crate(0)], Rng.fromSeed(4), { x: 0, z: 0 }, 0.5, 2);
    expect(out.filter((p) => p.sign === 'broken')).toHaveLength(1);
  });
});
