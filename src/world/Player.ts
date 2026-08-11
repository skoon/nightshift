/**
 * Player controller (§7 M3): 8-direction walk animation + collision against
 * whatever `MoveResolver` it's currently handed (the district NavGrid, or an
 * interior's room bounds — see Interior.ts). Headless: no three.js, no DOM.
 *
 * dir 0..7 = S, SE, E, NE, N, NW, W, SW, matching the atlas layout in
 * render/art/generate.ts (`index.characters[look][dir][frame]`).
 */

import { WALK_FRAMES } from '../render/art/generate';
import type { MoveResolver } from './NavGrid';

/** Seconds per walk-cycle frame. */
const FRAME_TIME = 0.12;

/**
 * Maps a world-space movement vector to one of the 8 authored facings.
 * South (dir 0) is +Z, matching the camera's fixed 45° yaw where "down
 * screen" reads as +Z world.
 */
export function facingFromVector(dx: number, dz: number): number {
  let angle = Math.atan2(dx, dz);
  if (angle < 0) angle += Math.PI * 2;
  return Math.round(angle / (Math.PI / 4)) % 8;
}

export class Player {
  x: number;
  z: number;
  dir = 0;
  frame = 0;
  moving = false;

  #animT = 0;

  constructor(
    x: number,
    z: number,
    private bounds: MoveResolver,
  ) {
    this.x = x;
    this.z = z;
  }

  /** Swap the collision surface — used when entering/exiting an interior. */
  setBounds(bounds: MoveResolver): void {
    this.bounds = bounds;
  }

  /** dx,dz = desired world-space delta for this frame (already speed*dt
   *  scaled and screen-relative — main.ts derives that from the camera). */
  update(dt: number, dx: number, dz: number): void {
    this.moving = dx !== 0 || dz !== 0;
    if (this.moving) {
      this.dir = facingFromVector(dx, dz);
      [this.x, this.z] = this.bounds.resolveMove(this.x, this.z, dx, dz);
      this.#animT += dt;
      this.frame = Math.floor(this.#animT / FRAME_TIME) % WALK_FRAMES;
    } else {
      this.#animT = 0;
      this.frame = 0; // idle = frame 0 (§7 M3)
    }
  }
}
