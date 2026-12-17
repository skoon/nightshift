import { describe, expect, it } from 'vitest';
import { IsoCamera } from '../../src/render/Camera';
import { NavGrid } from '../../src/world/NavGrid';
import { facingFromInput, PlayerController, RADIUS_M, RUN_SPEED, WALK_SPEED } from '../../src/world/Player';

const open = (): NavGrid => new NavGrid(80, 80, 0.5, 0, 0);
const dt = 1 / 60;

function walk(p: PlayerController, input: { x: number; y: number; run: boolean }, steps: number): void {
  for (let i = 0; i < steps; i++) p.step(input, dt);
}

describe('PlayerController', () => {
  it('moves at 3 m/s walking and 5 m/s running', () => {
    const a = new PlayerController(open(), new IsoCamera(), { x: 20, z: 20 });
    walk(a, { x: 1, y: 0, run: false }, 60);
    expect(Math.hypot(a.pos.x - 20, a.pos.z - 20)).toBeCloseTo(WALK_SPEED, 5);
    const b = new PlayerController(open(), new IsoCamera(), { x: 20, z: 20 });
    walk(b, { x: 0, y: 1, run: true }, 60);
    expect(Math.hypot(b.pos.x - 20, b.pos.z - 20)).toBeCloseTo(RUN_SPEED, 5);
  });

  it('normalizes diagonal input so it is no faster than straight input', () => {
    const p = new PlayerController(open(), new IsoCamera(), { x: 20, z: 20 });
    walk(p, { x: 1, y: 1, run: false }, 60);
    expect(Math.hypot(p.pos.x - 20, p.pos.z - 20)).toBeCloseTo(WALK_SPEED, 5);
  });

  it('keeps prev as the position before the last step', () => {
    const p = new PlayerController(open(), new IsoCamera(), { x: 20, z: 20 });
    p.step({ x: 1, y: 0, run: false }, dt);
    const before = { ...p.pos };
    p.step({ x: 1, y: 0, run: false }, dt);
    expect(p.prev).toEqual(before);
  });

  it('stops at a wall', () => {
    const nav = open();
    nav.blockRect(25, 0, 40, 40);
    const cam = new IsoCamera();
    const p = new PlayerController(nav, cam, { x: 20, z: 20 });
    // find the screen input that walks along +X in the world
    const right = cam.groundDirFromInput(1, 0);
    const up = cam.groundDirFromInput(0, 1);
    // solve a*right + b*up = (1, 0)
    const det = right.x * up.z - up.x * right.z;
    const a = up.z / det;
    const b = -right.z / det;
    walk(p, { x: a, y: b, run: false }, 240);
    expect(p.pos.x).toBeCloseTo(25 - RADIUS_M, 3);
    expect(nav.circleClear(p.pos, RADIUS_M)).toBe(true);
  });

  it('faces the input direction and keeps facing when input stops', () => {
    const p = new PlayerController(open(), new IsoCamera(), { x: 20, z: 20 });
    p.step({ x: -1, y: 0, run: false }, dt);
    expect(p.facing).toBe(2);
    p.step({ x: 0, y: 0, run: false }, dt);
    expect(p.facing).toBe(2);
  });

  it('animates walk at 8 fps over 4 frames and idle at 2 fps over 2 frames', () => {
    const p = new PlayerController(open(), new IsoCamera(), { x: 20, z: 20 });
    expect(p.anim).toEqual({ state: 'idle', frame: 0 });
    walk(p, { x: 1, y: 0, run: false }, 8); // 0.133 s
    expect(p.anim).toEqual({ state: 'walk', frame: 1 });
    walk(p, { x: 1, y: 0, run: false }, 22); // 0.5 s total
    expect(p.anim).toEqual({ state: 'walk', frame: 0 });
    walk(p, { x: 0, y: 0, run: false }, 31); // idle restarts its own clock
    expect(p.anim).toEqual({ state: 'idle', frame: 1 });
  });

  it('is deterministic for identical inputs', () => {
    const nav = open();
    nav.blockRect(10, 10, 14, 30);
    const run = (): { x: number; z: number } => {
      const p = new PlayerController(nav, new IsoCamera(), { x: 5, z: 5 });
      for (let i = 0; i < 600; i++) p.step({ x: Math.sin(i * 0.05), y: Math.cos(i * 0.031), run: i % 90 > 45 }, dt);
      return p.pos;
    };
    expect(run()).toEqual(run());
  });
});

describe('facingFromInput', () => {
  it('maps the 8 screen directions to facings 0 = S, clockwise', () => {
    const cases: [number, number, number][] = [
      [0, -1, 0],
      [-1, -1, 1],
      [-1, 0, 2],
      [-1, 1, 3],
      [0, 1, 4],
      [1, 1, 5],
      [1, 0, 6],
      [1, -1, 7],
    ];
    for (const [x, y, f] of cases) expect(facingFromInput(x, y)).toBe(f);
  });
});
