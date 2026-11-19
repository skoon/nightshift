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

import { CAMERA_PITCH_DEGREES, CAMERA_YAW_DEGREES } from '../render/Camera'
import type { SpriteId } from '../content/art/sprites'
import type { Block, Prop, Street } from './Block'

export interface ViewDirection {
  readonly x: number
  readonly y: number
  readonly z: number
}

export interface PropContext {
  readonly blocks: readonly Block[]
  readonly streets: readonly Street[]
  readonly random: () => number
  /** Camera forward. Wall dressing is mounted for this one fixed view. */
  readonly view: ViewDirection
}

/**
 * Camera forward for the fixed rig, used when a caller has no rig to hand.
 *
 * The scatter has to know the lens: advertising is mounted flat on the walls
 * that face it, and a panel hidden behind a nearer rooftop is skipped rather
 * than drawn as a bright triangle. That makes the view angle legitimate input,
 * not a render-layer concern leaking into the world build.
 */
export function fixedView(): ViewDirection {
  const pitch = (CAMERA_PITCH_DEGREES * Math.PI) / 180
  const yaw = (CAMERA_YAW_DEGREES * Math.PI) / 180
  return {
    x: -Math.sin(yaw) * Math.cos(pitch),
    y: -Math.sin(pitch),
    z: -Math.cos(yaw) * Math.cos(pitch),
  }
}

/**
 * Gap between a wall panel and the facade it hangs on.
 *
 * Not z-fighting but depth resolution: at the ortho camera's distance the
 * scene's depth buffer cannot separate a panel from its wall at a few
 * centimetres, and the wall wins. A third of a metre reads as a sign standing
 * off the facade on mounts and is reliably in front of it.
 */
const PANEL_CLEARANCE = 0.34
/** Gap for wall units, which stand proud of the wall a little more. */
const UNIT_CLEARANCE = 0.4
/** Gap for ground clutter, which sits against the wall rather than on it. */
const CLUTTER_CLEARANCE = 0.42

/**
 * A 3x3 grid of samples across the panel, corners and edge midpoints included.
 * If every one of them sees the camera, no single box can be slicing the panel,
 * which is what turns a billboard into a floating triangle.
 */
const PANEL_SAMPLES: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [0, 0],
  [1, 0],
  [-1, 0.5],
  [0, 0.5],
  [1, 0.5],
  [-1, 1],
  [0, 1],
  [1, 1],
]

/** Tests a slightly larger quad than the sprite, so a near miss still fails. */
const PANEL_MARGIN = 1.18

/** Slab test: does the ray from the sample reach a block before leaving it? */
function rayHitsBlock(
  originX: number,
  originY: number,
  originZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  block: Block,
): boolean {
  const halfWidth = block.width / 2
  const halfDepth = block.depth / 2
  let near = 0.02
  let far = 400

  if (Math.abs(dirX) < 1e-9) {
    if (originX < block.x - halfWidth || originX > block.x + halfWidth) return false
  } else {
    const inverse = 1 / dirX
    let entry = (block.x - halfWidth - originX) * inverse
    let exit = (block.x + halfWidth - originX) * inverse
    if (entry > exit) {
      const swap = entry
      entry = exit
      exit = swap
    }
    if (entry > near) near = entry
    if (exit < far) far = exit
    if (near > far) return false
  }

  if (Math.abs(dirY) < 1e-9) {
    if (originY < 0 || originY > block.height) return false
  } else {
    const inverse = 1 / dirY
    let entry = (0 - originY) * inverse
    let exit = (block.height - originY) * inverse
    if (entry > exit) {
      const swap = entry
      entry = exit
      exit = swap
    }
    if (entry > near) near = entry
    if (exit < far) far = exit
    if (near > far) return false
  }

  if (Math.abs(dirZ) < 1e-9) {
    if (originZ < block.z - halfDepth || originZ > block.z + halfDepth) return false
  } else {
    const inverse = 1 / dirZ
    let entry = (block.z - halfDepth - originZ) * inverse
    let exit = (block.z + halfDepth - originZ) * inverse
    if (entry > exit) {
      const swap = entry
      entry = exit
      exit = swap
    }
    if (entry > near) near = entry
    if (exit < far) far = exit
    if (near > far) return false
  }

  return true
}

/**
 * True when any block stands between this point and the lens.
 *
 * The projection is orthographic, so the line of sight is the same for every
 * pixel: walking from the point back along the camera's forward vector is the
 * whole test, and no camera position is needed.
 */
function occluded(
  x: number,
  y: number,
  z: number,
  blocks: readonly Block[],
  view: ViewDirection,
): boolean {
  for (const block of blocks) {
    if (rayHitsBlock(x, y, z, -view.x, -view.y, -view.z, block)) return true
  }
  return false
}

/** True when the whole panel is in the clear, so nothing can slice it. */
function panelVisible(
  x: number,
  y: number,
  z: number,
  tangentX: number,
  tangentZ: number,
  halfWidth: number,
  height: number,
  blocks: readonly Block[],
  view: ViewDirection,
): boolean {
  for (const sample of PANEL_SAMPLES) {
    const along = sample[0] * halfWidth * PANEL_MARGIN
    const up = sample[1] * height * PANEL_MARGIN
    if (occluded(x + tangentX * along, y + up, z + tangentZ * along, blocks, view)) return false
  }
  return true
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

/** A wall that lines a street, as a run along the street. */
interface FacadeRun {
  /** Coordinate of the wall across the street. */
  readonly edge: number
  /** Extent along the street. */
  readonly from: number
  readonly to: number
  readonly height: number
}

/**
 * Walls lining a street, split by which side of it they stand on. Only walls
 * close enough to face the street count: a block one rank back is not a facade
 * the street can be strung to.
 */
function facadesOn(street: Street, blocks: readonly Block[]): { left: FacadeRun[]; right: FacadeRun[] } {
  const left: FacadeRun[] = []
  const right: FacadeRun[] = []
  const reach = street.width / 2 + 1.2
  for (const block of blocks) {
    if (street.axis === 'z') {
      const facing = Math.abs(block.x - street.centre) - block.width / 2
      const side = Math.sign(street.centre - block.x)
      if (facing > reach || side === 0) continue
      const run = {
        edge: block.x + side * (block.width / 2),
        from: block.z - block.depth / 2,
        to: block.z + block.depth / 2,
        height: block.height,
      }
      if (run.edge < street.centre) left.push(run)
      else right.push(run)
    } else {
      const facing = Math.abs(block.z - street.centre) - block.depth / 2
      const side = Math.sign(street.centre - block.z)
      if (facing > reach || side === 0) continue
      const run = {
        edge: block.z + side * (block.depth / 2),
        from: block.x - block.width / 2,
        to: block.x + block.width / 2,
        height: block.height,
      }
      if (run.edge < street.centre) left.push(run)
      else right.push(run)
    }
  }
  return { left, right }
}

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
  const { blocks, streets, random, view } = context
  const props: Prop[] = []

  const pick = <T>(items: readonly T[]): T | undefined => items[Math.floor(random() * items.length)]
  const neon = (): readonly [number, number, number] =>
    pick(NEON_TINTS) ?? NEON_TINTS[0] ?? ([1, 1, 1] as const)

  // Horizontal direction from the district back toward the lens.
  const towardLength = Math.hypot(-view.x, -view.z) || 1
  const towardX = -view.x / towardLength
  const towardZ = -view.z / towardLength
  const facesCamera = (side: WallSide): boolean => side.nx * towardX + side.nz * towardZ > 0.1

  for (const block of blocks) {
    const sides = wallSides(block)

    for (const side of sides) {
      // Wall dressing is bought for this one lens. A panel on the far side of
      // its block is invisible at best and a bright sliver around the roofline
      // at worst, so only the walls that face the camera carry anything.
      if (!facesCamera(side)) continue

      const alongX = side.nz !== 0 ? 1 : 0
      const alongZ = side.nx !== 0 ? 1 : 0
      const tangentX = -side.nz
      const tangentZ = side.nx

      // Signs climb the facade; a short plot only gets low ones.
      if (block.height >= 6 && random() < 0.95) {
        // The full-visibility test throws a lot of candidates away, so each
        // visible wall is asked for more panels than a sleeve of billboards
        // needed. Only the ones that pass are kept.
        const signCount = 1 + (random() < 0.65 ? 1 : 0) + (random() < 0.3 ? 1 : 0)
        for (let index = 0; index < signCount; index += 1) {
          const sprite = pick(SIGN_SPRITES)
          if (sprite === undefined) continue
          const scale = 0.9 + random() * 0.6
          // Widest sign sprite is 16 x 20 px, so these cover every panel with
          // a little margin and keep the whole quad inside the wall span.
          const halfWidth = 0.7 * scale
          const panelHeight = 1.75 * scale
          const maxAlong = side.span / 2 - halfWidth - 0.2
          if (maxAlong <= 0) continue
          // Leave room for the whole panel below the parapet: a sign whose top
          // pokes over its own roof reads as a triangle from this camera.
          const ceiling = block.height - 0.6 - panelHeight
          if (ceiling < 2.8) continue
          // Biased towards the parapet. From a 50-degree camera the top of a
          // facade clears the rooftops in front of it far more often than its
          // street level does, and a panel that survives that test is also the
          // one the player actually reads.
          const y = ceiling - (ceiling - 2.8) * random() * random()
          const along = (random() * 2 - 1) * maxAlong
          const x = side.x + alongX * along + side.nx * PANEL_CLEARANCE
          const z = side.z + alongZ * along + side.nz * PANEL_CLEARANCE
          // Nothing may stand in front of any part of it. A half-hidden panel
          // is a triangle, and a triangle is worse than an empty wall.
          if (!panelVisible(x, y, z, tangentX, tangentZ, halfWidth, panelHeight, blocks, view)) continue
          props.push({
            sprite,
            x,
            y,
            z,
            scale,
            flip: random() > 0.5,
            tint: neon(),
            emissive: 1,
            facing: [side.nx, side.nz],
          })
        }
      }

      // Advertising takes over the larger facades: a screen two metres wide
      // does more for the dystopia than another poster-sized decal.
      if (block.height >= 8 && side.span >= 3.6 && random() < 0.5) {
        const scale = 1.3 + random() * 0.7
        const halfWidth = 0.7 * scale
        const panelHeight = 1.75 * scale
        const maxAlong = side.span / 2 - halfWidth - 0.2
        const ceiling = block.height - 0.6 - panelHeight
        if (maxAlong > 0 && ceiling >= 4.4) {
          const y = ceiling - (ceiling - 4.4) * random() * random()
          const along = (random() * 2 - 1) * maxAlong
          const x = side.x + alongX * along + side.nx * PANEL_CLEARANCE
          const z = side.z + alongZ * along + side.nz * PANEL_CLEARANCE
          if (panelVisible(x, y, z, tangentX, tangentZ, halfWidth, panelHeight, blocks, view)) {
            props.push({
              sprite: random() < 0.65 ? 'holo-ad' : 'banner',
              x,
              y,
              z,
              scale,
              flip: random() > 0.5,
              tint: neon(),
              emissive: 1,
              facing: [side.nx, side.nz],
            })
          }
        }
      }

      if (random() < 0.38) {
        const sprite = pick(WALL_SPRITES)
        if (sprite !== undefined) {
          const along = (random() - 0.5) * Math.max(0, side.span - 2)
          props.push({
            sprite,
            x: side.x + alongX * along + side.nx * UNIT_CLEARANCE,
            y: 2.4 + random() * Math.min(4.5, Math.max(0.5, block.height - 3)),
            z: side.z + alongZ * along + side.nz * UNIT_CLEARANCE,
            scale: 0.8 + random() * 0.45,
            flip: false,
            tint: [0.85, 0.92, 1.0],
            emissive: sprite === 'vent' ? 0.8 : 0.12,
            facing: [side.nx, side.nz],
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

    // Ground clutter hugs the base of each wall, just inside the street. Only
    // on walls the camera can see: clutter on the blind side is a sprite the
    // frame never shows.
    const visibleSides = sides.filter(facesCamera)
    const clutter = 1 + Math.floor(random() * 3)
    for (let index = 0; index < clutter; index += 1) {
      const side = visibleSides[Math.floor(random() * visibleSides.length)]
      const sprite = pick(GROUND_SPRITES)
      if (side === undefined || sprite === undefined) continue
      const along = (random() - 0.5) * Math.max(0, side.span - 1.5)
      const alongX = side.nz !== 0 ? 1 : 0
      const alongZ = side.nx !== 0 ? 1 : 0
      props.push({
        sprite,
        x: side.x + alongX * along + side.nx * CLUTTER_CLEARANCE,
        y: 0,
        z: side.z + alongZ * along + side.nz * CLUTTER_CLEARANCE,
        scale: 0.85 + random() * 0.35,
        flip: random() > 0.5,
        tint: [1.0, 0.95, 0.88],
        emissive: 0.08,
        facing: [side.nx, side.nz],
      })
    }
  }

  // Cables hang between two facades that actually face each other. The first
  // pass centred a fixed-width bar on the street's centre line, so both ends
  // hung in mid-air — the black bars that read as neither wire nor structure.
  const cableWidth = 20 / 12
  for (const street of streets) {
    const { left, right } = facadesOn(street, blocks)
    for (const near of left) {
      const partners = right.filter((far) => Math.min(near.to, far.to) - Math.max(near.from, far.from) > 1.2)
      if (partners.length === 0 || random() > 0.6) continue
      const far = partners[Math.floor(random() * partners.length)]
      if (far === undefined) continue
      const span = far.edge - near.edge
      if (span < 2) continue

      const scale = span / cableWidth
      // The sprite is drawn upward from its base and its top row is the wire,
      // so the base sits one sprite-height below the line it attaches to.
      const spriteHeight = 0.5 * scale
      const roofline = Math.min(near.height, far.height) - 0.6
      const line = Math.max(3.2, roofline - random() * 1.6)
      const from = Math.max(near.from, far.from)
      const to = Math.min(near.to, far.to)
      const along = from + random() * (to - from)
      const across = (near.edge + far.edge) / 2

      props.push({
        sprite: 'cable',
        x: street.axis === 'z' ? across : along,
        y: line - spriteHeight,
        z: street.axis === 'z' ? along : across,
        scale,
        flip: random() > 0.5,
        tint: [0.45, 0.52, 0.6],
        emissive: 0,
        // Across the street, not along the lens's right axis.
        span: street.axis === 'z' ? [1, 0] : [0, 1],
      })
    }
  }

  return props
}
