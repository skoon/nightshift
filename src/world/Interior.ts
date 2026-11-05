/**
 * Authored interiors.
 *
 * Interiors are data (`src/content/district-01/interiors.json`) validated on
 * load, per the brief. Validation is strict and throws with the field name:
 * authored content is exactly where a silent typo turns into an invisible wall
 * three milestones later.
 *
 * Each interior is built at its own origin far outside the district, in the same
 * scene. Entering a room is then a camera and controller teleport — no scene
 * graph rebuilding, no visibility toggling, and the two instanced batches keep
 * their draw-call cost whether the player is on the street or indoors.
 */

import interiorsJson from '../content/district-01/interiors.json'
import { SPRITES, type SpriteId } from '../content/art/sprites'
import { CELL_METRES, NavGrid } from './NavGrid'
import { PLAYER_RADIUS } from './Player'

export interface InteriorProp {
  readonly sprite: SpriteId
  readonly x: number
  readonly z: number
  readonly scale: number
}

export interface InteriorLight {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly intensity: number
  readonly range: number
}

export interface InteriorDef {
  readonly id: string
  readonly plot: string
  readonly title: string
  readonly width: number
  readonly depth: number
  readonly wallColor: readonly [number, number, number]
  readonly props: readonly InteriorProp[]
  readonly lights: readonly InteriorLight[]
  readonly entry: { readonly x: number; readonly z: number }
  readonly exit: { readonly x: number; readonly z: number }
}

export interface InteriorScene extends InteriorDef {
  /** World-space centre of the room. */
  readonly originX: number
  readonly originZ: number
  /** Top of the floor slab; the player walks at this height. */
  readonly floorY: number
  readonly nav: NavGrid
}

const WALL_THICKNESS = 0.5
const WALL_HEIGHT = 2.6
const FLOOR_THICKNESS = 0.1
/** Rooms are laid out on a private grid well beyond the district's ground plane. */
const ORIGIN_START_X = 320
const ORIGIN_STRIDE = 48

const KNOWN_SPRITES = new Set<string>(SPRITES.map((sprite) => sprite.id))

type JsonRecord = Record<string, unknown>

function asRecord(value: unknown, label: string): JsonRecord {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`NIGHTSHIFT: interiors ${label} must be an object`)
  }
  return value as JsonRecord
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`NIGHTSHIFT: interiors ${label} must be an array`)
  return value
}

function asNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`NIGHTSHIFT: interiors ${label} must be a finite number`)
  }
  return value
}

function asString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`NIGHTSHIFT: interiors ${label} must be a non-empty string`)
  }
  return value
}

function asColour(value: unknown, label: string): readonly [number, number, number] {
  const items = asArray(value, label)
  if (items.length !== 3) throw new Error(`NIGHTSHIFT: interiors ${label} must have 3 channels`)
  return [
    asNumber(items[0], `${label}[0]`),
    asNumber(items[1], `${label}[1]`),
    asNumber(items[2], `${label}[2]`),
  ]
}

function asPoint(value: unknown, label: string): { x: number; z: number } {
  const record = asRecord(value, label)
  return { x: asNumber(record.x, `${label}.x`), z: asNumber(record.z, `${label}.z`) }
}

function asSprite(value: unknown, label: string): SpriteId {
  const id = asString(value, label)
  if (!KNOWN_SPRITES.has(id)) throw new Error(`NIGHTSHIFT: interiors ${label} is not a known sprite: ${id}`)
  return id as SpriteId
}

function parseInterior(value: unknown, index: number): InteriorDef {
  const label = `interiors[${index}]`
  const record = asRecord(value, label)

  const width = asNumber(record.width, `${label}.width`)
  const depth = asNumber(record.depth, `${label}.depth`)
  if (width < 6 || depth < 6) throw new Error(`NIGHTSHIFT: interiors ${label} is too small to walk in`)

  const props = asArray(record.props ?? [], `${label}.props`).map((entry, propIndex): InteriorProp => {
    const prop = asRecord(entry, `${label}.props[${propIndex}]`)
    return {
      sprite: asSprite(prop.sprite, `${label}.props[${propIndex}].sprite`),
      x: asNumber(prop.x, `${label}.props[${propIndex}].x`),
      z: asNumber(prop.z, `${label}.props[${propIndex}].z`),
      scale: prop.scale === undefined ? 1 : asNumber(prop.scale, `${label}.props[${propIndex}].scale`),
    }
  })

  const lights = asArray(record.lights ?? [], `${label}.lights`).map((entry, lightIndex): InteriorLight => {
    const light = asRecord(entry, `${label}.lights[${lightIndex}]`)
    return {
      x: asNumber(light.x, `${label}.lights[${lightIndex}].x`),
      y: asNumber(light.y, `${label}.lights[${lightIndex}].y`),
      z: asNumber(light.z, `${label}.lights[${lightIndex}].z`),
      intensity: asNumber(light.intensity, `${label}.lights[${lightIndex}].intensity`),
      range: asNumber(light.range, `${label}.lights[${lightIndex}].range`),
    }
  })

  return {
    id: asString(record.id, `${label}.id`),
    plot: asString(record.plot, `${label}.plot`),
    title: asString(record.title, `${label}.title`),
    width,
    depth,
    wallColor: asColour(record.wallColor, `${label}.wallColor`),
    props,
    lights,
    entry: asPoint(record.entry, `${label}.entry`),
    exit: asPoint(record.exit, `${label}.exit`),
  }
}

export function loadInteriors(): InteriorScene[] {
  const root = asRecord(interiorsJson, 'root')
  const version = asNumber(root.version, 'version')
  if (version !== 1) throw new Error(`NIGHTSHIFT: unsupported interiors version ${version}`)

  const entries = asArray(root.interiors, 'interiors')
  const scenes = entries.map((entry, index): InteriorScene => {
    const def = parseInterior(entry, index)
    const nav = new NavGrid(def.width, def.depth)
    const halfWidth = def.width / 2
    const halfDepth = def.depth / 2

    // Walls block movement; the floor slab does not.
    nav.blockRect(0, -halfDepth + WALL_THICKNESS / 2, def.width, WALL_THICKNESS)
    nav.blockRect(0, halfDepth - WALL_THICKNESS / 2, def.width, WALL_THICKNESS)
    nav.blockRect(-halfWidth + WALL_THICKNESS / 2, 0, WALL_THICKNESS, def.depth)
    nav.blockRect(halfWidth - WALL_THICKNESS / 2, 0, WALL_THICKNESS, def.depth)
    nav.erode(Math.ceil(PLAYER_RADIUS / CELL_METRES))

    return {
      ...def,
      originX: ORIGIN_START_X + index * ORIGIN_STRIDE,
      originZ: 0,
      floorY: FLOOR_THICKNESS,
      nav,
    }
  })

  const ids = new Set(scenes.map((scene) => scene.id))
  if (ids.size !== scenes.length) throw new Error('NIGHTSHIFT: duplicate interior ids')

  const plots = new Set(scenes.map((scene) => scene.plot))
  if (plots.size !== scenes.length) throw new Error('NIGHTSHIFT: two interiors claim the same plot')

  return scenes
}

export const INTERIOR_WALLS = {
  thickness: WALL_THICKNESS,
  height: WALL_HEIGHT,
  floorThickness: FLOOR_THICKNESS,
} as const
