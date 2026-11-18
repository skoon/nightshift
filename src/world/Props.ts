/**
 * Prop scatter.
 *
 * Signs, wall units, rooftop aerials, ground clutter and cables are all sprites,
 * so the whole district's dressing costs the same two draw calls as one character.
 * Nothing here touches collision: the brief restricts collision to block
 * footprints, which is also what lets props crowd the alleys without ever
 * narrowing a walkable gap.
 *
 * Puddles are deliberately not scattered: a puddle is a ground plane, and every
 * sprite in this renderer is a camera-facing vertical billboard, so a puddle
 * sprite would stand up like a blue door. Wet ground belongs to the ground
 * material in M8 instead.
 */

import type { SpriteId } from '../content/art/sprites'
import type { Block, Prop, Street } from './Block'

export interface PropContext {
  readonly size: number
  readonly blocks: readonly Block[]
  readonly streets: readonly Street[]
  readonly random: () => number
}

const NEON_TINTS: ReadonlyArray<readonly [number, number, number]> = [
  [1.0, 0.78, 0.42],
  [0.35, 1.0, 0.94],
  [1.0, 0.34, 0.68],
  [0.92, 1.0, 1.0],
  [1.0, 0.58, 0.3],
]

const SIGN_SPRITES: readonly SpriteId[] = ['sign-noodle', 'sign-clinic', 'holo-ad', 'banner', 'vending']
const WALL_SPRITES: readonly SpriteId[] = ['vent', 'aircon']
const GROUND_SPRITES: readonly SpriteId[] = ['crate', 'dumpster', 'barrel', 'trash']

interface WallSide {
  readonly x: number
  readonly z: number
  readonly nx: number
  readonly nz: number
  /** Wall length along its own tangent, in metres. */
  readonly span: number
}

function wallSides(block: Block): WallSide[] {
  return [
    { x: block.x, z: block.z - block.depth / 2, nx: 0, nz: -1, span: block.width },
    { x: block.x, z: block.z + block.depth / 2, nx: 0, nz: 1, span: block.width },
    { x: block.x - block.width / 2, z: block.z, nx: -1, nz: 0, span: block.depth },
    { x: block.x + block.width / 2, z: block.z, nx: 1, nz: 0, span: block.depth },
  ]
}

export function scatterProps(context: PropContext): Prop[] {
  const { blocks, streets, size, random } = context
  const props: Prop[] = []

  const pick = <T>(items: readonly T[]): T | undefined => items[Math.floor(random() * items.length)]
  const neon = (): readonly [number, number, number] =>
    pick(NEON_TINTS) ?? NEON_TINTS[0] ?? ([1, 1, 1] as const)

  for (const block of blocks) {
    const sides = wallSides(block)

    for (const side of sides) {
      // Signs climb the facade; a short plot only gets low ones.
      if (block.height >= 6 && random() < 0.82) {
        const signCount = 1 + (random() < 0.5 ? 1 : 0)
        for (let index = 0; index < signCount; index += 1) {
          const sprite = pick(SIGN_SPRITES)
          if (sprite === undefined) continue
          // Keep the whole billboard inside the wall span; a panel that runs
          // past a corner gets sliced by the perpendicular wall and appears as
          // a floating triangle.
          const along = (random() - 0.5) * Math.max(0, side.span - 2.4)
          const alongX = side.nz !== 0 ? 1 : 0
          const alongZ = side.nx !== 0 ? 1 : 0
          // Leave room for the whole panel below the roof; a sign whose top
          // pokes over the parapet reads as a triangle from the fixed camera.
          const maxY = Math.max(3.2, block.height - 2.8)
          props.push({
            sprite,
            // Billboards face the camera, not the wall. Clear the wall by enough
            // that the quad cannot slice through it at the fixed 45-degree yaw.
            x: side.x + alongX * along + side.nx * 0.85,
            y: 3.0 + random() * (maxY - 3.0),
            z: side.z + alongZ * along + side.nz * 0.85,
            scale: 0.8 + random() * 0.8,
            flip: random() > 0.5,
            tint: neon(),
            emissive: 1,
          })
        }
      }

      // Advertising takes over the larger facades: a screen two metres wide
      // does more for the dystopia than another poster-sized decal.
      if (block.height >= 8 && side.span >= 3.6 && random() < 0.34) {
        const along = (random() - 0.5) * Math.max(0, side.span - 3.2)
        const alongX = side.nz !== 0 ? 1 : 0
        const alongZ = side.nx !== 0 ? 1 : 0
        const maxY = Math.max(4.6, block.height - 3.8)
        props.push({
          sprite: random() < 0.65 ? 'holo-ad' : 'banner',
          x: side.x + alongX * along + side.nx * 1.15,
          y: 4.2 + random() * Math.max(0.5, maxY - 4.2),
          z: side.z + alongZ * along + side.nz * 1.15,
          scale: 1.35 + random() * 0.7,
          flip: random() > 0.5,
          tint: neon(),
          emissive: 1,
        })
      }

      if (random() < 0.38) {
        const sprite = pick(WALL_SPRITES)
        if (sprite !== undefined) {
          const along = (random() - 0.5) * Math.max(0, side.span - 2)
          const alongX = side.nz !== 0 ? 1 : 0
          const alongZ = side.nx !== 0 ? 1 : 0
          props.push({
            sprite,
            x: side.x + alongX * along + side.nx * 0.55,
            y: 2.4 + random() * Math.min(4.5, Math.max(0.5, block.height - 3)),
            z: side.z + alongZ * along + side.nz * 0.55,
            scale: 0.8 + random() * 0.45,
            flip: false,
            tint: [0.85, 0.92, 1.0],
            emissive: sprite === 'vent' ? 0.8 : 0.12,
          })
        }
      }
    }

    // Rooftop ad columns put the advertising above the roofline, where it
    // silhouettes instead of competing with the street lamps.
    if (block.height >= 10 && random() < 0.26) {
      const x = block.x + (random() - 0.5) * block.width * 0.5
      const z = block.z + (random() - 0.5) * block.depth * 0.5
      props.push({
        sprite: 'antenna',
        x,
        y: block.height,
        z,
        scale: 0.9,
        flip: false,
        tint: [0.8, 0.88, 0.95],
        emissive: 0,
      })
      props.push({
        sprite: 'holo-ad',
        x,
        y: block.height + 1.2,
        z,
        scale: 1.45 + random() * 0.75,
        flip: random() > 0.5,
        tint: neon(),
        emissive: 1,
      })
    }

    if (random() < 0.42) {
      props.push({
        sprite: 'antenna',
        x: block.x + (random() - 0.5) * block.width * 0.6,
        y: block.height,
        z: block.z + (random() - 0.5) * block.depth * 0.6,
        scale: 1.1 + random() * 0.8,
        flip: false,
        tint: [1.0, 0.95, 0.9],
        emissive: 0,
      })
    }

    // Ground clutter hugs the base of each wall, just inside the street.
    const clutter = 1 + Math.floor(random() * 3)
    for (let index = 0; index < clutter; index += 1) {
      const side = sides[Math.floor(random() * sides.length)]
      const sprite = pick(GROUND_SPRITES)
      if (side === undefined || sprite === undefined) continue
      const along = (random() - 0.5) * Math.max(0, side.span - 1.5)
      const alongX = side.nz !== 0 ? 1 : 0
      const alongZ = side.nx !== 0 ? 1 : 0
      props.push({
        sprite,
        x: side.x + alongX * along + side.nx * 0.95,
        y: 0,
        z: side.z + alongZ * along + side.nz * 0.95,
        scale: 0.85 + random() * 0.35,
        flip: random() > 0.5,
        tint: [1.0, 0.95, 0.88],
        emissive: 0.08,
      })
    }
  }

  // Cables strung across the streets between facades.
  const cableWidth = 20 / 12
  for (const street of streets) {
    const span = size * 0.8
    const count = Math.floor(span / 9)
    for (let index = 0; index < count; index += 1) {
      if (random() > 0.5) continue
      const along = -span / 2 + index * 9 + random() * 4
      const alongStreetZ = street.axis === 'z'
      props.push({
        sprite: 'cable',
        x: alongStreetZ ? street.centre : along,
        y: 5.5 + random() * 3.5,
        z: alongStreetZ ? along : street.centre,
        scale: ((street.width + 1.2) / cableWidth) * (0.9 + random() * 0.25),
        flip: random() > 0.5,
        tint: [0.45, 0.52, 0.6],
        emissive: 0,
      })
    }
  }

  return props
}
