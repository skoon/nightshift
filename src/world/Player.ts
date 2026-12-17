// Player movement on the nav grid. Input is screen-space (x right, y up the screen), mapped to the
// ground through the camera so "up" always walks away from the viewer. Stepped at the fixed 60 Hz.
import type { IsoCamera } from '../render/Camera';
import type { Vec2 } from '../sim/types';
import type { NavGrid } from './NavGrid';

export const WALK_SPEED = 3;
export const RUN_SPEED = 5;
export const RADIUS_M = 0.3;
const WALK_FPS = 8;
const WALK_FRAMES = 4;
const IDLE_FPS = 2;
const IDLE_FRAMES = 2;

/** 0 = S (towards the viewer), then clockwise on screen: SW, W, NW, N, NE, E, SE. */
export type Facing = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface MoveInput {
  x: number;
  y: number;
  run: boolean;
}

export function facingFromInput(x: number, y: number): Facing {
  const a = Math.atan2(-x, -y);
  return (((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8) as Facing;
}

export class PlayerController {
  pos: Vec2;
  prev: Vec2;
  facing: Facing = 0;
  anim: { state: 'idle' | 'walk'; frame: number } = { state: 'idle', frame: 0 };
  private animT = 0;

  constructor(
    private nav: NavGrid,
    private readonly cam: IsoCamera,
    start: Vec2,
  ) {
    this.pos = { ...start };
    this.prev = { ...start };
  }

  /** Switches the walk grid (street ↔ interior). */
  setNav(nav: NavGrid): void {
    this.nav = nav;
  }

  /** Places the player without interpolation (scene changes, doors). */
  teleport(p: Vec2, facing?: Facing): void {
    this.pos = { ...p };
    this.prev = { ...p };
    if (facing !== undefined) this.facing = facing;
  }

  step(input: MoveInput, dtS: number): void {
    this.prev = { ...this.pos };
    let { x, y } = input;
    const len = Math.hypot(x, y);
    const moving = len > 1e-3;
    if (len > 1) {
      x /= len;
      y /= len;
    }
    if (moving) {
      const dir = this.cam.groundDirFromInput(x, y);
      const speed = input.run ? RUN_SPEED : WALK_SPEED;
      this.pos = this.nav.moveCircle(this.pos, { x: dir.x * speed * dtS, z: dir.z * speed * dtS }, RADIUS_M);
      this.facing = facingFromInput(x, y);
    }
    const state = moving ? 'walk' : 'idle';
    if (state !== this.anim.state) this.animT = 0;
    this.animT += dtS;
    const [fps, frames] = state === 'walk' ? [WALK_FPS, WALK_FRAMES] : [IDLE_FPS, IDLE_FRAMES];
    this.anim = { state, frame: Math.floor(this.animT * fps + 1e-6) % frames };
  }
}

/** The screen facing of a world-space ground direction (used for doors and NPC placement). */
export function facingFromWorldDir(dx: number, dz: number, cam: IsoCamera): Facing {
  const r = cam.groundDirFromInput(1, 0);
  const f = cam.groundDirFromInput(0, 1);
  return facingFromInput(dx * r.x + dz * r.z, dx * f.x + dz * f.z);
}
