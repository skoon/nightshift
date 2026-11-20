/**
 * Authored interiors.
 *
 * Interiors are data (`src/content/district-01/interiors.json`) validated on
 * load, per the brief. Validation is strict and throws with the field name:
 * authored content is exactly where a silent typo turns into an invisible wall
 * three milestones later.
 *
 * A room is a floor, four walls, `fixtures` (solid furniture), `props` (billboard
 * dressing, optionally mounted flat on a wall) and `people` (the faces the
 * location's work and dialogue belong to). Fixtures block the nav grid, so a
 * counter is something to walk around rather than through; the loader refuses a
 * room whose entry or exit pad a fixture has walled off.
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
  /** Height above the floor. A billboard's origin is its bottom centre. */
  readonly y: number
  /** Mounted flat on a wall, by the wall's inward normal. */
  readonly facing: readonly [number, number] | null
  readonly emissive: number
}

export interface InteriorFixture {
  readonly x: number
  readonly z: number
  /** Bottom of the box, above the floor. A worktop or a mattress sits on a body. */
  readonly y: number
  readonly width: number
  readonly depth: number
  readonly height: number
  readonly tint: readonly [number, number, number]
}

export interface InteriorPerson {
  readonly id: string
  readonly sprite: SpriteId
  readonly x: number
  readonly z: number
  readonly scale: number
  readonly tint: readonly [number, number, number]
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
  readonly floorColor: readonly [number, number, number]
  readonly fixtures: readonly InteriorFixture[]
  readonly props: readonly InteriorProp[]
  readonly people: readonly InteriorPerson[]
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
/** The pad the way out is drawn on: wide enough to stand on, thin as paint. */
export const EXIT_MAT = { width: 1.5, depth: 0.9, height: 0.03 } as const

/** A room-local wall slab, and the normal that points into the room. */
export interface InteriorWall {
  readonly x: number
  readonly z: number
  readonly width: number
  readonly depth: number
  /** Inward normal: the way skirting and fixtures are placed off this slab. */
  readonly nx: number
  readonly nz: number
}

/**
 * The four wall slabs, inset inside the footprint.
 *
 * Nav blocking and the geometry both come from this one list, so the wall that
 * stops the player is the wall they can see, and skirting cannot drift off it.
 */
export function interiorWalls(width: number, depth: number): InteriorWall[] {
  const halfWidth = width / 2
  const halfDepth = depth / 2
  const offset = WALL_THICKNESS / 2
  return [
    { x: 0, z: -halfDepth + offset, width, depth: WALL_THICKNESS, nx: 0, nz: 1 },
    { x: 0, z: halfDepth - offset, width, depth: WALL_THICKNESS, nx: 0, nz: -1 },
    { x: -halfWidth + offset, z: 0, width: WALL_THICKNESS, depth, nx: 1, nz: 0 },
    { x: halfWidth - offset, z: 0, width: WALL_THICKNESS, depth, nx: -1, nz: 0 },
  ]
}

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

function asDirection(value: unknown, label: string): readonly [number, number] {
  const items = asArray(value, label)
  if (items.length !== 2) throw new Error(`NIGHTSHIFT: interiors ${label} must have two components`)
  const nx = asNumber(items[0], `${label}[0]`)
  const nz = asNumber(items[1], `${label}[1]`)
  if (Math.abs(Math.hypot(nx, nz) - 1) > 1e-3) {
    throw new Error(`NIGHTSHIFT: interiors ${label} must be a unit direction`)
  }
  return [nx, nz]
}

function parseInterior(value: unknown, index: number): InteriorDef {
  const label = `interiors[${index}]`
  const record = asRecord(value, label)

  const width = asNumber(record.width, `${label}.width`)
  const depth = asNumber(record.depth, `${label}.depth`)
  if (width < 6 || depth < 6) throw new Error(`NIGHTSHIFT: interiors ${label} is too small to walk in`)

  const fixtures = asArray(record.fixtures ?? [], `${label}.fixtures`).map(
    (entry, fixtureIndex): InteriorFixture => {
      const fixture = asRecord(entry, `${label}.fixtures[${fixtureIndex}]`)
      const fixtureWidth = asNumber(fixture.width, `${label}.fixtures[${fixtureIndex}].width`)
      const fixtureDepth = asNumber(fixture.depth, `${label}.fixtures[${fixtureIndex}].depth`)
      const fixtureHeight = asNumber(fixture.height, `${label}.fixtures[${fixtureIndex}].height`)
      const fixtureY = fixture.y === undefined ? 0 : asNumber(fixture.y, `${label}.fixtures[${fixtureIndex}].y`)
      if (fixtureWidth <= 0 || fixtureDepth <= 0 || fixtureHeight <= 0) {
        throw new Error(`NIGHTSHIFT: interiors ${label}.fixtures[${fixtureIndex}] has no volume`)
      }
      if (fixtureY < 0 || fixtureY + fixtureHeight > WALL_HEIGHT + 1e-6) {
        throw new Error(`NIGHTSHIFT: interiors ${label}.fixtures[${fixtureIndex}] is outside the room's height`)
      }
      return {
        x: asNumber(fixture.x, `${label}.fixtures[${fixtureIndex}].x`),
        z: asNumber(fixture.z, `${label}.fixtures[${fixtureIndex}].z`),
        y: fixtureY,
        width: fixtureWidth,
        depth: fixtureDepth,
        height: fixtureHeight,
        tint: asColour(fixture.tint, `${label}.fixtures[${fixtureIndex}].tint`),
      }
    },
  )

  const props = asArray(record.props ?? [], `${label}.props`).map((entry, propIndex): InteriorProp => {
    const prop = asRecord(entry, `${label}.props[${propIndex}]`)
    return {
      sprite: asSprite(prop.sprite, `${label}.props[${propIndex}].sprite`),
      x: asNumber(prop.x, `${label}.props[${propIndex}].x`),
      z: asNumber(prop.z, `${label}.props[${propIndex}].z`),
      scale: prop.scale === undefined ? 1 : asNumber(prop.scale, `${label}.props[${propIndex}].scale`),
      y: prop.y === undefined ? 0 : asNumber(prop.y, `${label}.props[${propIndex}].y`),
      facing:
        prop.facing === undefined
          ? null
          : asDirection(prop.facing, `${label}.props[${propIndex}].facing`),
      emissive: prop.emissive === undefined ? 0.1 : asNumber(prop.emissive, `${label}.props[${propIndex}].emissive`),
    }
  })

  const people = asArray(record.people ?? [], `${label}.people`).map(
    (entry, personIndex): InteriorPerson => {
      const person = asRecord(entry, `${label}.people[${personIndex}]`)
      return {
        id: asString(person.id, `${label}.people[${personIndex}].id`),
        sprite: asSprite(person.sprite, `${label}.people[${personIndex}].sprite`),
        x: asNumber(person.x, `${label}.people[${personIndex}].x`),
        z: asNumber(person.z, `${label}.people[${personIndex}].z`),
        scale: person.scale === undefined ? 1 : asNumber(person.scale, `${label}.people[${personIndex}].scale`),
        tint:
          person.tint === undefined
            ? ([1, 1, 1] as const)
            : asColour(person.tint, `${label}.people[${personIndex}].tint`),
      }
    },
  )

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

  const halfWidth = width / 2
  const halfDepth = depth / 2
  for (const [fixtureIndex, fixture] of fixtures.entries()) {
    const overX = Math.abs(fixture.x) + fixture.width / 2 > halfWidth - WALL_THICKNESS + 1e-6
    const overZ = Math.abs(fixture.z) + fixture.depth / 2 > halfDepth - WALL_THICKNESS + 1e-6
    if (overX || overZ) {
      throw new Error(
        `NIGHTSHIFT: interiors ${label}.fixtures[${fixtureIndex}] pokes through a wall (${fixture.x}, ${fixture.z})`,
      )
    }
  }

  return {
    id: asString(record.id, `${label}.id`),
    plot: asString(record.plot, `${label}.plot`),
    title: asString(record.title, `${label}.title`),
    width,
    depth,
    wallColor: asColour(record.wallColor, `${label}.wallColor`),
    floorColor: asColour(record.floorColor, `${label}.floorColor`),
    fixtures,
    props,
    people,
    lights,
    entry: asPoint(record.entry, `${label}.entry`),
    exit: asPoint(record.exit, `${label}.exit`),
  }
}

export function loadInteriors(): InteriorScene[] {
  const root = asRecord(interiorsJson, 'root')
  const version = asNumber(root.version, 'version')
  if (version !== 2) throw new Error(`NIGHTSHIFT: unsupported interiors version ${version}`)

  const entries = asArray(root.interiors, 'interiors')
  const scenes = entries.map((entry, index): InteriorScene => {
    const def = parseInterior(entry, index)
    const nav = new NavGrid(def.width, def.depth)

    // Walls and furniture block movement; the floor slab and dressing do not.
    for (const wall of interiorWalls(def.width, def.depth)) {
      nav.blockRect(wall.x, wall.z, wall.width, wall.depth)
    }
    for (const fixture of def.fixtures) {
      nav.blockRect(fixture.x, fixture.z, fixture.width, fixture.depth)
    }
    nav.erode(Math.ceil(PLAYER_RADIUS / CELL_METRES))

    // A room you cannot stand in or leave is an authored mistake, not a level.
    for (const [name, point] of [
      ['entry', def.entry],
      ['exit', def.exit],
    ] as const) {
      if (!nav.isWalkableWorld(point.x, point.z)) {
        throw new Error(`NIGHTSHIFT: interiors ${def.id}.${name} is blocked by a wall or a fixture`)
      }
    }
    nav.floodFrom(nav.colOf(def.entry.x), nav.rowOf(def.entry.z))
    if (nav.nearestReachable(nav.colOf(def.exit.x), nav.rowOf(def.exit.z), 0) === null) {
      throw new Error(`NIGHTSHIFT: interiors ${def.id}.exit cannot be reached from its entry`)
    }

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
