/**
 * District data model.
 *
 * The generator emits plain data; nothing here knows about Three.js. Render and
 * simulation both consume the same `District`, which is what keeps `sim/` free of
 * `render/` imports when M3 and M4 arrive.
 */

import type { SpriteId } from '../content/art/sprites'
import type { NavGrid } from './NavGrid'

export interface Footprint {
  readonly x: number
  readonly z: number
  readonly width: number
  readonly depth: number
}

export type BlockKind = 'building' | 'plot' | 'landmark'

export interface Block extends Footprint {
  readonly id: number
  readonly kind: BlockKind
  /** Metres. */
  readonly height: number
  readonly floors: number
  readonly tint: readonly [number, number, number]
}

/** A reserved plot is where an authored interior attaches (M3). */
export interface Plot extends Footprint {
  readonly id: string
  readonly blockId: number
  /** Doorway on the street-facing wall; its normal points into the street. */
  readonly door: { readonly x: number; readonly z: number; readonly nx: number; readonly nz: number }
}

export interface Prop {
  readonly sprite: SpriteId
  readonly x: number
  readonly y: number
  readonly z: number
  readonly scale: number
  readonly flip: boolean
  readonly tint: readonly [number, number, number]
  readonly emissive: number
  /**
   * Outward wall normal (nx, nz) for wall-mounted dressing. Present means the
   * sprite is mounted flat on that wall; absent means it is a camera-facing
   * billboard standing free (aerials, rooftop ads, cables).
   */
  readonly facing?: readonly [number, number]
  /**
   * World direction (nx, nz) the sprite's width runs along. Used by cables: a
   * billboard's width follows the lens, which is diagonal to every street.
   */
  readonly span?: readonly [number, number]
}

export interface StreetLamp {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly intensity: number
  readonly range: number
  readonly flicker: number
}

/** A street runs parallel to `axis`; `centre` is its coordinate on the other axis. */
export interface Street {
  readonly axis: 'x' | 'z'
  readonly centre: number
  readonly width: number
}

export interface District {
  readonly seed: number
  /** Metres per side. */
  readonly size: number
  readonly blocks: readonly Block[]
  readonly plots: readonly Plot[]
  readonly props: readonly Prop[]
  readonly lamps: readonly StreetLamp[]
  readonly streets: readonly Street[]
  readonly spawn: { readonly x: number; readonly z: number }
  readonly nav: NavGrid
  /** Connectivity repairs the generator had to perform; 0 means the layout was sound. */
  readonly repairs: number
}
