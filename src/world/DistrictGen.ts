/**
 * Seeded district generator.
 *
 * Layout is a jittered street grid: bands of lots separated by 3.2-5 m streets,
 * each lot subdivided into one to three buildings with alleys between them. That
 * shape is chosen deliberately — a grid guarantees every lot touches a street on
 * all four sides, so doorways (M3) and connectivity need no search, and the
 * narrow gaps give the alley-tight sightlines the art direction calls for.
 *
 * Determinism: the layout stream and the prop stream are separate, so changing
 * prop density can never shift a building. Same seed, same district, always.
 */

import type { Block, BlockKind, District, Footprint, Plot, Street, StreetLamp } from './Block'
import { CELL_METRES, NavGrid } from './NavGrid'
import { PLAYER_RADIUS } from './Player'
import { fixedView, scatterProps, type ViewDirection } from './Props'

const DISTRICT_SIZE = 112
const PERIMETER_STREET = 5.5
const ALLEY = 2.4
const PLOT_TARGET = 12
const MIN_SPAN = 9.5
const MAX_SPAN = 14

/**
 * Four facade moods over the plum base: indigo, violet, steel blue and mauve.
 * One shade range on one blue-grey made every block in the district the same
 * building, and the reference's city is a range of violets rather than a tint.
 */
const FACADE_TINTS: ReadonlyArray<readonly [number, number, number]> = [
  [0.82, 0.9, 1.3],
  [1.22, 0.82, 1.1],
  [0.85, 1.16, 1.1],
  [1.3, 0.98, 0.94],
]

interface Span {
  readonly start: number
  readonly end: number
}

interface Gap {
  readonly centre: number
  readonly width: number
}

interface Lot extends Footprint {
  readonly kind: BlockKind
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** Avalanches the seed so neighbouring seeds do not produce neighbouring districts. */
function mixSeed(seed: number): number {
  let hash = seed >>> 0
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x7feb352d) >>> 0
  hash ^= hash >>> 15
  hash = Math.imul(hash, 0x846ca68b) >>> 0
  hash ^= hash >>> 16
  return hash >>> 0
}

function buildSpans(random: () => number, from: number, to: number): { spans: Span[]; gaps: Gap[] } {
  const spans: Span[] = []
  const gaps: Gap[] = []
  let cursor = from

  while (to - cursor >= MIN_SPAN) {
    const width = Math.min(MIN_SPAN + random() * (MAX_SPAN - MIN_SPAN), to - cursor)
    spans.push({ start: cursor, end: cursor + width })
    cursor += width

    const gap = 3.2 + random() * 1.8
    if (to - cursor - gap < MIN_SPAN) break
    gaps.push({ centre: cursor + gap / 2, width: gap })
    cursor += gap
  }

  return { spans, gaps }
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    const a = items[index]
    const b = items[other]
    if (a === undefined || b === undefined) continue
    items[index] = b
    items[other] = a
  }
  return items
}

/** Splits a lot along its long axis, leaving an alley between the pieces. */
function subdivideLot(lot: Lot, requested: number, random: () => number): Footprint[] {
  const alongX = lot.width >= lot.depth
  const long = alongX ? lot.width : lot.depth
  const parts = long < 12 ? 1 : Math.max(1, Math.min(requested, 3))
  const usable = long - ALLEY * (parts - 1)

  const weights: number[] = []
  for (let index = 0; index < parts; index += 1) weights.push(0.6 + random() * 0.8)
  const total = weights.reduce((sum, weight) => sum + weight, 0)

  const crossInset = 0.35
  const footprints: Footprint[] = []
  let cursor = alongX ? lot.x - lot.width / 2 : lot.z - lot.depth / 2

  for (const weight of weights) {
    const length = (usable * weight) / total
    if (alongX) {
      footprints.push({
        x: cursor + length / 2,
        z: lot.z,
        width: length,
        depth: lot.depth - crossInset * 2,
      })
    } else {
      footprints.push({
        x: lot.x,
        z: cursor + length / 2,
        width: lot.width - crossInset * 2,
        depth: length,
      })
    }
    cursor += length + ALLEY
  }

  return footprints
}

/**
 * `view` is the camera forward vector. The props are dressed for that one
 * angle (flush panels on the walls it can see), so callers with a live rig pass
 * it in; anything else gets the fixed rig's angle rather than no dressing.
 */
export function generateDistrict(seed: number, view: ViewDirection = fixedView()): District {
  const mixed = mixSeed(seed)
  const random = mulberry32(mixed)
  const propRandom = mulberry32(mixSeed(mixed ^ 0x9e3779b9))

  const half = DISTRICT_SIZE / 2
  const inner = half - PERIMETER_STREET

  const columns = buildSpans(random, -inner, inner)
  const rows = buildSpans(random, -inner, inner)

  const lots: Lot[] = []
  for (const column of columns.spans) {
    for (const row of rows.spans) {
      lots.push({
        x: (column.start + column.end) / 2,
        z: (row.start + row.end) / 2,
        width: column.end - column.start,
        depth: row.end - row.start,
        kind: 'building',
      })
    }
  }

  // Nearest the centre becomes the landmark, so spawn always looks at something.
  let landmarkIndex = 0
  let landmarkDistance = Number.POSITIVE_INFINITY
  lots.forEach((lot, index) => {
    const distance = Math.hypot(lot.x, lot.z)
    if (distance < landmarkDistance) {
      landmarkDistance = distance
      landmarkIndex = index
    }
  })

  const kinds: BlockKind[] = lots.map(() => 'building')
  if (lots.length > 0) kinds[landmarkIndex] = 'landmark'

  let plotCount = 0
  for (const index of shuffle([...lots.keys()], random)) {
    if (plotCount >= PLOT_TARGET) break
    if (kinds[index] !== 'building') continue
    if (random() < 0.5) {
      kinds[index] = 'plot'
      plotCount += 1
    }
  }

  const blocks: Block[] = []
  const plots: Plot[] = []
  const nav = new NavGrid(DISTRICT_SIZE)
  let nextId = 0

  const tintOf = (): readonly [number, number, number] => {
    const base = FACADE_TINTS[Math.floor(random() * FACADE_TINTS.length)] ?? ([1, 1, 1] as const)
    const shade = 0.72 + random() * 0.38
    return [base[0] * shade, base[1] * shade, base[2] * shade]
  }

  const heightFor = (lot: Lot): number => {
    const core = 1 - Math.min(1, Math.hypot(lot.x, lot.z) / (DISTRICT_SIZE * 0.45))
    return 8.5 + core * 15 + random() * 8
  }

  const push = (footprint: Footprint, kind: BlockKind, height: number): Block => {
    const block: Block = {
      ...footprint,
      id: nextId,
      kind,
      height,
      floors: Math.max(1, Math.round(height / 3.2)),
      tint: tintOf(),
    }
    nextId += 1
    blocks.push(block)
    nav.blockRect(footprint.x, footprint.z, footprint.width, footprint.depth)
    return block
  }

  lots.forEach((lot, index) => {
    const kind = kinds[index] ?? 'building'

    if (kind === 'plot') {
      const inset = 0.6
      const footprint: Footprint = {
        x: lot.x,
        z: lot.z,
        width: Math.max(4, lot.width - inset * 2),
        depth: Math.max(4, lot.depth - inset * 2),
      }
      const block = push(footprint, 'plot', 4.6 + random() * 1.8)
      plots.push({
        ...footprint,
        id: `plot-${String(plots.length + 1).padStart(2, '0')}`,
        blockId: block.id,
        // Every lot is bounded by a street on all four sides, so -z is always
        // a real street and a doorway there always opens onto one.
        door: {
          x: footprint.x,
          z: footprint.z - footprint.depth / 2 - 0.08,
          nx: 0,
          nz: -1,
        },
      })
      return
    }

    if (kind === 'landmark') {
      push(
        {
          x: lot.x,
          z: lot.z,
          width: Math.max(5, lot.width - 1.2),
          depth: Math.max(5, lot.depth - 1.2),
        },
        'landmark',
        34 + random() * 12,
      )
      return
    }

    const requested = 1 + Math.floor(random() * 3)
    for (const footprint of subdivideLot(lot, requested, random)) {
      const storey = heightFor(lot)
      push(footprint, 'building', storey * (0.85 + random() * 0.3))
    }
  })

  // Erode by the body radius so a walkable cell is a cell the player fits in.
  nav.erode(Math.ceil(PLAYER_RADIUS / CELL_METRES))

  const streets: Street[] = [
    ...columns.gaps.map((gap): Street => ({ axis: 'z', centre: gap.centre, width: gap.width })),
    ...rows.gaps.map((gap): Street => ({ axis: 'x', centre: gap.centre, width: gap.width })),
  ]

  const intersections: Array<{ x: number; z: number }> = []
  for (const column of columns.gaps) {
    for (const row of rows.gaps) {
      intersections.push({ x: column.centre, z: row.centre })
    }
  }

  /**
   * Eight lamps, and they are all eight lights: four at crossings, four
   * mid-block. The mid-block posts are the ones that matter — they are what
   * turns a lit crossing into a lit street, because their pools reach the ones
   * on either side and the road stops being a run of islands.
   */
  const lampSpots: Array<{ x: number; z: number }> = []
  const addLampSpot = (x: number, z: number): void => {
    // Two posts on top of each other is not a brighter lamp, it is a doubled
    // bulb and a wasted slot.
    for (const spot of lampSpots) {
      if (Math.hypot(spot.x - x, spot.z - z) < 5) return
    }
    lampSpots.push({ x, z })
  }

  // Crossings first, striding the intersection grid so they spread across the
  // district rather than clustering in the first street.
  const crossingStride = Math.max(1, Math.floor(intersections.length / 4))
  for (
    let index = 0;
    index < intersections.length && lampSpots.length < 4;
    index += crossingStride
  ) {
    const spot = intersections[index]
    if (spot === undefined) continue
    addLampSpot(spot.x, spot.z)
  }

  // Mid-block candidacy: the midpoint between two crossings, set in towards one
  // kerb so the post stands at the pavement edge rather than in the lane.
  const midblock: Array<{ x: number; z: number }> = []
  const kerbInset = (width: number): number => Math.max(0.25, width / 2 - 0.9)
  for (const column of columns.gaps) {
    for (let index = 0; index + 1 < rows.gaps.length; index += 1) {
      const from = rows.gaps[index]
      const to = rows.gaps[index + 1]
      if (from === undefined || to === undefined) continue
      midblock.push({
        x: column.centre + kerbInset(column.width),
        z: (from.centre + to.centre) / 2,
      })
    }
  }
  for (const row of rows.gaps) {
    for (let index = 0; index + 1 < columns.gaps.length; index += 1) {
      const from = columns.gaps[index]
      const to = columns.gaps[index + 1]
      if (from === undefined || to === undefined) continue
      midblock.push({
        x: (from.centre + to.centre) / 2,
        z: row.centre + kerbInset(row.width),
      })
    }
  }

  for (const spot of shuffle(midblock, random)) {
    if (lampSpots.length >= 8) break
    if (lampSpots.some((other) => Math.hypot(other.x - spot.x, other.z - spot.z) < 9)) continue
    addLampSpot(spot.x, spot.z)
  }

  const lamps: StreetLamp[] = lampSpots.map((spot, index) => ({
    x: spot.x,
    // Head height. The post is drawn to meet this, so raising the light is
    // what makes the lamps taller: one number, one silhouette.
    y: 5.2,
    z: spot.z,
    intensity: 0.5 + random() * 0.15,
    range: 12 + random() * 3,
    // One lamp in the row is always a little unwell, so the street is never
    // perfectly still.
    flicker: index === 2 ? 0.3 : 0.02,
  }))

  // Start on the nearest crossing rather than in the nearest alley. The fixed
  // camera looks along the block diagonal, so an alley spawn puts a facade
  // between the player and the lens on the first frame; a crossing puts the
  // road, kerbs and lane paint through the cutaway immediately.
  const crossing = intersections
    .filter((point) => nav.isWalkableWorld(point.x, point.z))
    .sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]
  const spawnCell =
    crossing === undefined
      ? nav.nearestWalkable(nav.colOf(0), nav.rowOf(0), 80) ?? { col: 0, row: 0 }
      : { col: nav.colOf(crossing.x), row: nav.rowOf(crossing.z) }
  const spawn = { x: nav.xOf(spawnCell.col), z: nav.zOf(spawnCell.row) }

  // Connectivity repair. A jittered grid should always be connected — every lot
  // is ringed by streets — so this loop is a safety net, and `repairs` is
  // reported so a layout that needs it shows up in the audit instead of hiding.
  nav.floodFrom(spawnCell.col, spawnCell.row)
  let repairs = 0
  while (repairs < 16) {
    if (nav.unreachableCount() === 0) break
    const target = nav.firstUnreachable()
    if (target === null) break
    const source = nav.nearestReachable(target.col, target.row, 26)
    if (source === null) break
    nav.carve(source.col, source.row, target.col, target.row)
    nav.floodFrom(spawnCell.col, spawnCell.row)
    repairs += 1
  }

  const props = scatterProps({
    blocks,
    streets,
    doors: plots.map((plot) => plot.door),
    random: propRandom,
    view,
  })

  return {
    seed,
    size: DISTRICT_SIZE,
    blocks,
    plots,
    props,
    lamps,
    streets,
    spawn,
    nav,
    repairs,
  }
}
