/**
 * The player controller.
 *
 * Movement is screen-relative and collision is against the nav grid only, per
 * the brief: no per-prop collision, no physics. Sliding along a wall is done by
 * retrying each axis separately, which at 0.5 m cells feels correct and needs no
 * fixed-timestep body solver.
 *
 * The eight facing directions are five authored views plus horizontal mirroring;
 * the walk cycle alternates the stride pose with the idle pose at 7 fps and adds
 * a 4.5 cm bob so the alternation reads as steps rather than a twitch.
 */

import { playerSpriteId, type PlayerView } from '../content/art/player'
import type { NavGrid } from './NavGrid'

export interface MoveBasis {
  readonly forwardX: number
  readonly forwardZ: number
  readonly rightX: number
  readonly rightZ: number
}

export interface PlayerInput {
  readonly forward: number
  readonly right: number
}

interface ViewEntry {
  readonly view: PlayerView
  readonly flip: boolean
}

/** Indexed by screen octant, starting at "up". */
const VIEW_BY_OCTANT: readonly ViewEntry[] = [
  { view: 'n', flip: false },
  { view: 'ne', flip: false },
  { view: 'e', flip: false },
  { view: 'se', flip: false },
  { view: 's', flip: false },
  { view: 'se', flip: true },
  { view: 'e', flip: true },
  { view: 'ne', flip: true },
]

/**
 * Body radius, in metres. The nav grids are eroded by this radius, which is the
 * contract that lets collision be a single cell lookup: a walkable cell is a
 * cell this body fits inside.
 */
export const PLAYER_RADIUS = 0.28

const WALK_FPS = 7
const BOB_METRES = 0.045
/** Below this input magnitude the player is standing, not walking. */
const DEAD_INPUT = 0.15

export class Player {
  x = 0
  z = 0
  readonly radius = PLAYER_RADIUS
  readonly speed = 3.4

  private grid: NavGrid
  private offsetX = 0
  private offsetZ = 0
  private view: PlayerView = 's'
  private flip = false
  private moving = false
  private walkTime = 0
  private instance = -1

  constructor(grid: NavGrid) {
    this.grid = grid
  }

  /** Swaps the collision grid when travelling between district and interior. */
  setScene(grid: NavGrid, offsetX: number, offsetZ: number): void {
    this.grid = grid
    this.offsetX = offsetX
    this.offsetZ = offsetZ
  }

  teleport(x: number, z: number): void {
    this.x = x
    this.z = z
    this.moving = false
    this.walkTime = 0
  }

  attachSprite(index: number): void {
    this.instance = index
  }

  get instanceIndex(): number {
    return this.instance
  }

  get isMoving(): boolean {
    return this.moving
  }

  get facing(): ViewEntry {
    return { view: this.view, flip: this.flip }
  }

  update(dtSeconds: number, input: PlayerInput, basis: MoveBasis): void {
    const magnitude = Math.hypot(input.right, input.forward)
    this.moving = magnitude > DEAD_INPUT
    if (!this.moving) {
      this.walkTime = 0
      return
    }

    const octant = Math.round(Math.atan2(input.right, input.forward) / (Math.PI / 4))
    const entry = VIEW_BY_OCTANT[((octant % 8) + 8) % 8]
    if (entry !== undefined) {
      this.view = entry.view
      this.flip = entry.flip
    }

    // Normalise so diagonals are not faster than cardinals.
    const scale = 1 / Math.max(1, magnitude)
    const screenRight = input.right * scale
    const screenForward = input.forward * scale
    const dx = (basis.rightX * screenRight + basis.forwardX * screenForward) * this.speed * dtSeconds
    const dz = (basis.rightZ * screenRight + basis.forwardZ * screenForward) * this.speed * dtSeconds

    this.step(dx, dz)
    this.walkTime += dtSeconds
  }

  /** Full move if possible, otherwise slide along whichever axis is free. */
  private step(dx: number, dz: number): void {
    if (this.canStand(this.x + dx, this.z + dz)) {
      this.x += dx
      this.z += dz
      return
    }
    if (this.canStand(this.x + dx, this.z)) {
      this.x += dx
      return
    }
    if (this.canStand(this.x, this.z + dz)) {
      this.z += dz
    }
  }

  /**
   * One lookup, because the grid has already been eroded by `PLAYER_RADIUS`.
   * Sampling the body's corners here as well would double-count the radius —
   * and it wedges the player on any cell whose edge touches a wall, which is
   * most cells bordering a street.
   */
  private canStand(x: number, z: number): boolean {
    return this.grid.isWalkableWorld(x - this.offsetX, z - this.offsetZ)
  }

  get spriteId(): string {
    return playerSpriteId(this.view, this.walkFrame === 0 ? 'idle' : 'walk')
  }

  get bob(): number {
    return this.walkFrame === 1 ? BOB_METRES : 0
  }

  private get walkFrame(): number {
    if (!this.moving) return 0
    return Math.floor(this.walkTime * WALK_FPS * 2) % 2
  }
}
