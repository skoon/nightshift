/**
 * The street's population.
 *
 * A district of closed doors has nobody in it, which reads as a set rather than
 * a city. This module walks a seeded crowd along the pavements and drives cars
 * down the roads, using the streets the generator already produced: no path
 * search, no collision query, no extra draw call. Every agent is one instance in
 * the batch the district's props already live in, and a pedestrian's four
 * sprites exist because a street only ever offers two screen directions.
 *
 * The model is deliberately two-dimensional. Pedestrians keep to the middle of
 * the 0.78 m pavement strip, traffic keeps to the middle of its lane, and a car
 * that catches another slows to its speed instead of driving through it. All of
 * it is derived from `Street`, so a wider street widens the lanes by itself.
 *
 * Nothing here decides anything: positions are pure functions of seed, street
 * and elapsed time, so the same seed populates the same city every load.
 */

import { Color } from 'three'
import {
  pedestrianSpriteId,
  type PedestrianPose,
  type PedestrianView,
} from '../content/art/pedestrians'
import type { VehicleSpriteId } from '../content/art/vehicles'
import type { SpriteAddOptions } from '../render/SpriteBatch'
import { mixSeed, mulberry32 } from '../sim/Random'
import type { District, Street } from './Block'

/** The batch surface the crowd writes through, so the sim is testable. */
export interface CrowdSink {
  add(spriteId: string, x: number, y: number, z: number, options?: SpriteAddOptions): number
  setPosition(index: number, x: number, y: number, z: number): void
  setSprite(index: number, spriteId: string, flip?: boolean): void
}

/** Screen basis the facing is resolved against; structural copy of MoveBasis. */
export interface CrowdBasis {
  readonly forwardX: number
  readonly forwardZ: number
  readonly rightX: number
  readonly rightZ: number
}

export const CROWD_SIZE = 26
export const TRAFFIC_SIZE = 9

/** People and cars stay inside the built blocks, not on the empty rim. */
const END_MARGIN = 4
/** The pavement strip is 0.78 m wide; its middle is this far off the kerb. */
const SIDEWALK_CENTRE = 0.39
const WALK_FPS = 6
const WALK_SPEED_MIN = 1.05
const WALK_SPEED_MAX = 1.6
/** Share of the crowd that is standing about rather than walking. */
const STANDING_SHARE = 0.2
const PEDESTRIAN_SCALE_MIN = 0.9
const PEDESTRIAN_SCALE_MAX = 1.08
/**
 * The district's people are lit by the street, not by themselves; this is the
 * floor that keeps a figure readable between two lamp pools.
 */
const PEDESTRIAN_EMISSIVE = 0.45
/** Cars carry their own lights, so they need less than a person does. */
const VEHICLE_EMISSIVE = 0.35
const CAR_SPEED_MIN = 5.5
const CAR_SPEED_MAX = 8.5
/** A car this close behind another matches its speed rather than passing it. */
const CAR_FOLLOW_GAP = 6.5
/** Lanes sit a quarter of the street either side of the centre line. */
const LANE_SHARE = 0.25

/** Coat colours: rust, amber, cyan, bone, magenta, sea green, violet. */
const PEDESTRIAN_TINTS: ReadonlyArray<readonly [number, number, number]> = [
  [1.25, 0.62, 0.52],
  [1.25, 1.02, 0.66],
  [0.62, 1.18, 1.14],
  [1.15, 1.1, 1.02],
  [1.3, 0.66, 1.02],
  [0.72, 1.12, 0.86],
  [0.9, 0.82, 1.3],
]

/** Paint: the body is bone-toned, so these read as colour rather than as shade. */
const VEHICLE_TINTS: ReadonlyArray<readonly [number, number, number]> = [
  [1.35, 0.5, 0.42],
  [1.22, 1.06, 0.72],
  [0.55, 1.2, 1.16],
  [0.82, 0.72, 1.4],
  [1.3, 0.88, 0.42],
  [1.2, 0.56, 0.92],
  [0.7, 0.95, 1.3],
]

export interface Pedestrian {
  /** Instance in the shared sprite batch. */
  readonly index: number
  readonly street: Street
  /** Signed distance from the street's centre line, on the pavement side. */
  readonly lane: number
  readonly walking: boolean
  readonly speed: number
  readonly scale: number
  /** Metres along the street, measured from the district centre. */
  along: number
  direction: 1 | -1
  /** Walk-cycle clock, in seconds. */
  phase: number
  view: PedestrianView
  flip: boolean
  /** Frame key of the last `setSprite`, so an unchanged pose is not re-uploaded. */
  frame: string
}

export interface Vehicle {
  readonly index: number
  readonly street: Street
  readonly lane: number
  readonly speed: number
  readonly sprite: VehicleSpriteId
  along: number
  direction: 1 | -1
  /** Whether the sprite is mirrored to face its direction of travel. */
  readonly flip: boolean
}

/** World direction of travel for a street and a lane direction. */
function travel(street: Street, direction: 1 | -1): { dx: number; dz: number } {
  return street.axis === 'z' ? { dx: 0, dz: direction } : { dx: direction, dz: 0 }
}

/**
 * The authored view for a movement direction.
 *
 * Axis-aligned walking under a 45-degree lens lands on the diagonal octants, so
 * a street only ever asks for `ne` or `se` (mirrored for the other two). The
 * fallback keeps a future diagonal path from throwing rather than from being
 * right: a walker there would face the nearer of the two.
 */
function viewFor(dx: number, dz: number, basis: CrowdBasis): { view: PedestrianView; flip: boolean } {
  const forward = dx * basis.forwardX + dz * basis.forwardZ
  const right = dx * basis.rightX + dz * basis.rightZ
  const octant = ((Math.round(Math.atan2(right, forward) / (Math.PI / 4)) % 8) + 8) % 8
  if (octant === 1) return { view: 'ne', flip: false }
  if (octant === 3) return { view: 'se', flip: false }
  if (octant === 5) return { view: 'se', flip: true }
  if (octant === 7) return { view: 'ne', flip: true }
  return octant > 4 ? { view: 'se', flip: true } : { view: 'ne', flip: false }
}

export class Crowd {
  readonly pedestrians: Pedestrian[] = []
  readonly vehicles: Vehicle[] = []
  private readonly limit: number

  constructor(
    private readonly sink: CrowdSink,
    district: District,
    seed: number,
  ) {
    this.limit = Math.max(6, district.size / 2 - END_MARGIN)
    const streets = district.streets
    if (streets.length === 0) return

    const random = mulberry32(mixSeed(seed ^ 0x51ed270b))
    const tintOf = (
      palette: ReadonlyArray<readonly [number, number, number]>,
      fallback: readonly [number, number, number],
    ): Color => {
      const pick = palette[Math.floor(random() * palette.length)] ?? fallback
      return new Color(pick[0], pick[1], pick[2])
    }

    for (let order = 0; order < CROWD_SIZE; order += 1) {
      const street = streets[Math.floor(random() * streets.length)] ?? streets[0]
      if (street === undefined) break
      const side = random() < 0.5 ? -1 : 1
      const lane = side * (street.width / 2 + SIDEWALK_CENTRE + (random() - 0.5) * 0.12)
      // Spread along the street by index instead of by pure chance: a crowd
      // drawn at random clumps, and three people inside 2 m read as one person.
      const along = -this.limit + ((order + random() * 0.8) / CROWD_SIZE) * this.limit * 2
      const walking = random() >= STANDING_SHARE
      const direction: 1 | -1 = random() < 0.5 ? 1 : -1
      const view: PedestrianView = random() < 0.5 ? 'se' : 'ne'
      const flip = random() < 0.5
      const scale = PEDESTRIAN_SCALE_MIN + random() * (PEDESTRIAN_SCALE_MAX - PEDESTRIAN_SCALE_MIN)
      const point =
        street.axis === 'z'
          ? { x: street.centre + lane, z: along }
          : { x: along, z: street.centre + lane }

      const index = this.sink.add(pedestrianSpriteId(view, 'idle'), point.x, 0, point.z, {
        tint: tintOf(PEDESTRIAN_TINTS, [1.1, 1, 0.95]),
        scale,
        emissive: PEDESTRIAN_EMISSIVE,
        // A passer-by between the lens and the player is still a person; the
        // cutaway is for the architecture, not for the crowd.
        cuttable: false,
      })

      this.pedestrians.push({
        index,
        street,
        lane,
        walking,
        speed: WALK_SPEED_MIN + random() * (WALK_SPEED_MAX - WALK_SPEED_MIN),
        scale,
        along,
        direction,
        phase: random(),
        view,
        flip,
        frame: `${pedestrianSpriteId(view, 'idle')}|${flip ? 'l' : 'r'}`,
      })
    }

    for (let order = 0; order < TRAFFIC_SIZE; order += 1) {
      const street = streets[Math.floor(random() * streets.length)] ?? streets[0]
      if (street === undefined) break
      const direction: 1 | -1 = random() < 0.5 ? 1 : -1
      const lane = direction * street.width * LANE_SHARE
      const along = -this.limit + ((order + random() * 0.7) / TRAFFIC_SIZE) * this.limit * 2
      const sprite: VehicleSpriteId = random() < 0.62 ? 'car-sedan' : 'car-van'
      const point =
        street.axis === 'z'
          ? { x: street.centre + lane, z: along }
          : { x: along, z: street.centre + lane }
      // The sprite's width is laid along the street, so one side view covers
      // both directions and `flip` points its nose down the lane it is in.
      const flip = direction < 0
      const index = this.sink.add(sprite, point.x, 0, point.z, {
        tint: tintOf(VEHICLE_TINTS, [1, 1, 1]),
        emissive: VEHICLE_EMISSIVE,
        flip,
        cuttable: false,
        span: { nx: street.axis === 'z' ? 0 : 1, nz: street.axis === 'z' ? 1 : 0 },
      })

      this.vehicles.push({
        index,
        street,
        lane,
        speed: CAR_SPEED_MIN + random() * (CAR_SPEED_MAX - CAR_SPEED_MIN),
        sprite,
        along,
        direction,
        flip,
      })
    }
  }

  get pedestrianCount(): number {
    return this.pedestrians.length
  }

  get vehicleCount(): number {
    return this.vehicles.length
  }

  /**
   * Moves the population one step. Cheap by construction: two subtractions and a
   * comparison per agent, plus one attribute write each; the batch is already
   * uploading every frame for the player.
   */
  update(dtSeconds: number, basis: CrowdBasis): void {
    for (const person of this.pedestrians) {
      if (person.walking) {
        person.along += person.direction * person.speed * dtSeconds
        person.phase += dtSeconds
        // Reaching the end of the street turns a pedestrian around; a person
        // teleporting across the map is the one thing a static camera can catch.
        if (person.along >= this.limit) {
          person.along = this.limit
          person.direction = -1
        } else if (person.along <= -this.limit) {
          person.along = -this.limit
          person.direction = 1
        }
        const stepping = travel(person.street, person.direction)
        const facing = viewFor(stepping.dx, stepping.dz, basis)
        person.view = facing.view
        person.flip = facing.flip
      }

      const pose: PedestrianPose =
        person.walking && Math.floor(person.phase * WALK_FPS * 2) % 2 === 1 ? 'walk' : 'idle'
      const sprite = pedestrianSpriteId(person.view, pose)
      const point =
        person.street.axis === 'z'
          ? { x: person.street.centre + person.lane, z: person.along }
          : { x: person.along, z: person.street.centre + person.lane }
      this.sink.setPosition(person.index, point.x, 0, point.z)

      const frame = `${sprite}|${person.flip ? 'l' : 'r'}`
      if (frame !== person.frame) {
        this.sink.setSprite(person.index, sprite, person.flip)
        person.frame = frame
      }
    }

    for (const vehicle of this.vehicles) {
      const leader = this.leaderAhead(vehicle)
      const speed = leader === null ? vehicle.speed : Math.min(vehicle.speed, leader.speed * 0.9)
      vehicle.along += vehicle.direction * speed * dtSeconds
      // A car leaves the district at one end and arrives at the other: at 50 m
      // that happens well outside the frame the camera holds.
      if (vehicle.along > this.limit) vehicle.along = -this.limit
      else if (vehicle.along < -this.limit) vehicle.along = this.limit

      const point =
        vehicle.street.axis === 'z'
          ? { x: vehicle.street.centre + vehicle.lane, z: vehicle.along }
          : { x: vehicle.along, z: vehicle.street.centre + vehicle.lane }
      this.sink.setPosition(vehicle.index, point.x, 0, point.z)
    }
  }

  /** The nearest car ahead in the same lane, or null when the lane is clear. */
  private leaderAhead(vehicle: Vehicle): Vehicle | null {
    let leader: Vehicle | null = null
    let best = CAR_FOLLOW_GAP
    for (const other of this.vehicles) {
      if (other === vehicle) continue
      if (other.street !== vehicle.street || other.lane !== vehicle.lane) continue
      if (other.direction !== vehicle.direction) continue
      const gap = (other.along - vehicle.along) * vehicle.direction
      if (gap <= 0 || gap >= best) continue
      best = gap
      leader = other
    }
    return leader
  }
}
