/**
 * The crowd is pure simulation over the streets the generator already produced,
 * so its lanes and its bounds can be checked without a renderer. The sink is a
 * recording stub: if a pedestrian is in the road, the recorded position says so.
 */

import type { SpriteAddOptions } from '../src/render/SpriteBatch'
import type { District, Street } from '../src/world/Block'
import { Crowd, CROWD_SIZE, TRAFFIC_SIZE, type CrowdSink } from '../src/world/Crowd'
import { NavGrid } from '../src/world/NavGrid'
import { assert, assertEqual, test } from './harness'

class RecordingSink implements CrowdSink {
  readonly added: Array<{ id: string; options: SpriteAddOptions | undefined }> = []
  readonly positions: Array<{ x: number; y: number; z: number }> = []

  add(spriteId: string, x: number, y: number, z: number, options?: SpriteAddOptions): number {
    const index = this.added.length
    this.added.push({ id: spriteId, options })
    this.positions.push({ x, y, z })
    return index
  }

  setPosition(index: number, x: number, y: number, z: number): void {
    this.positions[index] = { x, y, z }
  }

  setSprite(_index: number, _spriteId: string, _flip?: boolean): void {}
}

const STREETS: readonly Street[] = [
  { axis: 'z', centre: -6.4, width: 4.2 },
  { axis: 'x', centre: 3.7, width: 3.4 },
  { axis: 'z', centre: 12.1, width: 5 },
]

function makeDistrict(): District {
  return {
    seed: 1,
    size: 112,
    blocks: [],
    plots: [],
    props: [],
    lamps: [],
    streets: STREETS,
    spawn: { x: 0, z: 0 },
    nav: new NavGrid(112),
    repairs: 0,
  }
}

/** The street lens's basis: 45 degrees of yaw, ground-projected. */
const BASIS = { forwardX: -0.7071, forwardZ: -0.7071, rightX: 0.7071, rightZ: -0.7071 }

function positionOf(sink: RecordingSink, index: number): { x: number; y: number; z: number } {
  const point = sink.positions[index]
  if (point === undefined) throw new Error(`sink has no position for instance ${index}`)
  return point
}

test('the crowd fills the pavements and the cars fill their lanes', () => {
  const sink = new RecordingSink()
  const crowd = new Crowd(sink, makeDistrict(), 7)
  assertEqual(crowd.pedestrians.length, CROWD_SIZE, 'every pedestrian was spawned')
  assertEqual(crowd.vehicles.length, TRAFFIC_SIZE, 'every vehicle was spawned')
  assertEqual(sink.added.length, CROWD_SIZE + TRAFFIC_SIZE, 'one instance per agent')

  for (let stepIndex = 0; stepIndex < 240; stepIndex += 1) crowd.update(1 / 60, BASIS)

  for (const person of crowd.pedestrians) {
    const point = positionOf(sink, person.index)
    const across = person.street.axis === 'z' ? point.x : point.z
    const along = person.street.axis === 'z' ? point.z : point.x
    // Outside the kerb: the lane is a pavement, not the roadway.
    assert(
      Math.abs(person.lane) >= person.street.width / 2,
      `pedestrian ${person.index} is standing in the road`,
    )
    assert(
      Math.abs(across - (person.street.centre + person.lane)) < 1e-6,
      `pedestrian ${person.index} left its pavement`,
    )
    assert(
      Math.abs(along) <= 52 + 1e-6,
      `pedestrian ${person.index} walked past the end of the district`,
    )
  }

  for (const vehicle of crowd.vehicles) {
    const point = positionOf(sink, vehicle.index)
    const across = vehicle.street.axis === 'z' ? point.x : point.z
    // Inside the kerbs: a car is on the roadway, in its own half of it.
    assert(
      Math.abs(vehicle.lane) <= vehicle.street.width / 2,
      `vehicle ${vehicle.index} is parked on the pavement`,
    )
    assert(
      Math.abs(across - (vehicle.street.centre + vehicle.lane)) < 1e-6,
      `vehicle ${vehicle.index} drifted out of its lane`,
    )
  }
})

test('the same seed populates the same street', () => {
  const first = new RecordingSink()
  const second = new RecordingSink()
  const a = new Crowd(first, makeDistrict(), 21)
  const b = new Crowd(second, makeDistrict(), 21)
  for (let stepIndex = 0; stepIndex < 180; stepIndex += 1) {
    a.update(1 / 60, BASIS)
    b.update(1 / 60, BASIS)
  }
  for (let index = 0; index < first.positions.length; index += 1) {
    const left = positionOf(first, index)
    const right = positionOf(second, index)
    assertEqual(left.x, right.x, `instance ${index} x`)
    assertEqual(left.z, right.z, `instance ${index} z`)
  }
})

test('walkers turn at the end of the street instead of teleporting', () => {
  const sink = new RecordingSink()
  const crowd = new Crowd(sink, makeDistrict(), 3)
  // Long enough to cross the district twice over: every walker has reached an
  // end, turned, and kept walking.
  for (let stepIndex = 0; stepIndex < 4000; stepIndex += 1) crowd.update(1 / 60, BASIS)
  for (const person of crowd.pedestrians) {
    assert(
      Math.abs(person.along) <= 52 + 1e-6,
      `pedestrian ${person.index} left the street at ${person.along.toFixed(2)}`,
    )
  }
})
