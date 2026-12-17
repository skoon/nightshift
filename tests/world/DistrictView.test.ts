import { describe, expect, it } from 'vitest';
import type { AtlasFrame } from '../../src/render/Atlas';
import { cablePoints } from '../../src/render/Cables';
import { frameForProp, plotFixtures, propLight, spriteForProp } from '../../src/world/DistrictView';
import type { Plot } from '../../src/world/DistrictGen';
import type { PropPlacement } from '../../src/world/Props';

const frames: Record<string, AtlasFrame> = {};
const frame = (name: string): AtlasFrame => {
  const sizes: Record<string, [number, number]> = { lamp: [14, 76], 'wallsign:3': [28, 15], 'door:0': [20, 40], 'door:1': [20, 40], stall: [44, 42], kiosk: [26, 38], 'steam:0': [12, 28] };
  const s = sizes[name];
  if (!s) throw new Error(`unknown frame ${name}`);
  frames[name] ??= { u0: 0, v0: 0, u1: 1, v1: 1, w: s[0], h: s[1], x: 0, y: 0 };
  return frames[name] as AtlasFrame;
};

const OUT: Record<Plot['kind'], number> = { door: 1, kiosk: 1.25, stall: 2.4 };
const plot = (kind: Plot['kind'], face: Plot['face']): Plot => ({
  id: 'p',
  kind,
  x: 10,
  z: 20,
  face,
  yaw: face === '+x' ? Math.PI / 2 : 0,
  doorCell: face === '+x' ? { x: 10 + OUT[kind], z: 20 } : { x: 10, z: 20 + OUT[kind] },
  lot: 3,
});

describe('frameForProp', () => {
  it('maps steam to its first animation frame and other kinds to themselves', () => {
    expect(frameForProp('steam')).toBe('steam:0');
    expect(frameForProp('lamp')).toBe('lamp');
    expect(frameForProp('wallsign:3')).toBe('wallsign:3');
  });
});

describe('spriteForProp', () => {
  it('sizes a sprite at 16 texels per metre and keeps the placement', () => {
    const p: PropPlacement = { kind: 'lamp', x: 1, y: 0, z: 2, mode: 'billboard', emissive: 1.6 };
    const s = spriteForProp(p, frame);
    expect(s.widthM).toBeCloseTo(14 / 16);
    expect(s.heightM).toBeCloseTo(76 / 16);
    expect([s.x, s.y, s.z]).toEqual([1, 0, 2]);
    expect(s.lit).toBe(1);
    expect(s.emissive).toBe(1.6);
  });

  it('renders signs fullbright (unlit)', () => {
    const p: PropPlacement = { kind: 'wallsign:3', x: 0, y: 4, z: 0, mode: { yaw: 0 }, emissive: 1.6 };
    expect(spriteForProp(p, frame).lit).toBe(0);
  });
});

describe('propLight', () => {
  it('returns null for props without a light', () => {
    expect(propLight({ kind: 'crate', x: 0, y: 0, z: 0, mode: 'billboard', emissive: 0 })).toBeNull();
  });

  it('lifts the light to its mount height and keeps colour and radius', () => {
    const l = propLight({ kind: 'lamp', x: 3, y: 0, z: 4, mode: 'billboard', emissive: 1, light: { color: 0xff0000, radius: 9, y: 5.4, intensity: 1.3 } });
    expect(l).toEqual({ x: 3, y: 5.4, z: 4, color: 0xff0000, radius: 9, intensity: 1.3, priority: 1 });
  });
});

describe('plotFixtures', () => {
  it('mounts a door flat on the wall it faces', () => {
    const [door] = plotFixtures(plot('door', '+x'), 1, frame).sprites;
    expect(door?.mode).toEqual({ yaw: Math.PI / 2 });
    expect(door?.x).toBeCloseTo(10.03);
    expect(door?.z).toBe(20);
  });

  it('stands a stall out from the wall, between the wall and the door cell', () => {
    const p = plot('stall', '+z');
    const [stall] = plotFixtures(p, 0, frame).sprites;
    expect(stall?.mode).toBe('billboard');
    expect(stall?.z).toBeGreaterThan(p.z);
    expect(stall?.z).toBeLessThan(p.doorCell.z);
  });

  it('gives every plot a light in front of its face', () => {
    for (const kind of ['door', 'stall', 'kiosk'] as const) {
      const { light } = plotFixtures(plot(kind, '+x'), 0, frame);
      expect(light.x).toBeGreaterThan(10);
      expect(light.priority).toBeGreaterThan(1);
    }
  });
});

describe('cablePoints', () => {
  it('starts and ends at the anchors and dips by the sag at the middle', () => {
    const pts = cablePoints({ ax: 0, ay: 6, az: 0, bx: 10, by: 6, bz: 0, sag: 1 }, 10);
    expect(pts).toHaveLength(11);
    expect(pts[0]?.toArray()).toEqual([0, 6, 0]);
    expect(pts[10]?.toArray()).toEqual([10, 6, 0]);
    expect(pts[5]?.y).toBeCloseTo(5);
  });
});
