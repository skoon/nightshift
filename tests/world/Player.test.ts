import { describe, expect, it } from 'vitest';
import type { MoveResolver } from '../../src/world/NavGrid';
import { facingFromVector, Player } from '../../src/world/Player';

const openBounds: MoveResolver = {
  resolveMove: (x, z, dx, dz) => [x + dx, z + dz],
};

const wallAtX2: MoveResolver = {
  // Nothing may cross x=2.
  resolveMove: (x, z, dx, dz) => (x + dx >= 2 ? [x, z + dz] : [x + dx, z + dz]),
};

describe('facingFromVector', () => {
  it('maps the 8 authored directions correctly (S,SE,E,NE,N,NW,W,SW)', () => {
    expect(facingFromVector(0, 1)).toBe(0); // S
    expect(facingFromVector(1, 1)).toBe(1); // SE
    expect(facingFromVector(1, 0)).toBe(2); // E
    expect(facingFromVector(1, -1)).toBe(3); // NE
    expect(facingFromVector(0, -1)).toBe(4); // N
    expect(facingFromVector(-1, -1)).toBe(5); // NW
    expect(facingFromVector(-1, 0)).toBe(6); // W
    expect(facingFromVector(-1, 1)).toBe(7); // SW
  });
});

describe('Player', () => {
  it('idles at frame 0 with no input', () => {
    const p = new Player(0, 0, openBounds);
    p.update(0.5, 0, 0);
    expect(p.moving).toBe(false);
    expect(p.frame).toBe(0);
  });

  it('moves and updates facing when given input', () => {
    const p = new Player(0, 0, openBounds);
    p.update(1 / 60, 1, 0);
    expect(p.moving).toBe(true);
    expect(p.dir).toBe(2); // E
    expect(p.x).toBeCloseTo(1); // resolveMove applies dx directly (already speed*dt scaled by the caller)
  });

  it('cycles through walk frames over time while moving', () => {
    const p = new Player(0, 0, openBounds);
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      p.update(1 / 30, 1, 0);
      seen.add(p.frame);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('cannot clip through a wall reported by its MoveResolver', () => {
    const p = new Player(0, 0, wallAtX2);
    for (let i = 0; i < 200; i++) p.update(1 / 60, 1, 0);
    expect(p.x).toBeLessThan(2);
  });

  it('swaps collision surfaces via setBounds', () => {
    const p = new Player(0, 0, wallAtX2);
    p.update(1 / 60, 5, 0);
    expect(p.x).toBeLessThan(2);
    p.setBounds(openBounds);
    p.update(1 / 60, 5, 0);
    expect(p.x).toBeGreaterThan(2);
  });
});
