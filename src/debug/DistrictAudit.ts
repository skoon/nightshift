/**
 * District acceptance harness.
 *
 * M2's gate is behavioural, so it needs a programmatic audit rather than a
 * screenshot: the same seed must reproduce, ten seeds must differ, no two
 * footprints may overlap, every walkable cell must be reachable from spawn, and
 * generation must finish inside 400 ms. All four are measured here and surfaced
 * through `window.nightshift` in development.
 */

import type { District, Footprint } from '../world/Block'
import { generateDistrict } from '../world/DistrictGen'
import { CELL_METRES } from '../world/NavGrid'

const OVERLAP_EPSILON = 0.02

export interface DistrictAudit {
  readonly seed: number
  readonly blocks: number
  readonly plots: number
  readonly props: number
  readonly lamps: number
  readonly generationMs: number
  readonly overlaps: number
  readonly walkableCells: number
  readonly unreachableCells: number
  readonly reachableFraction: number
  readonly repairs: number
  readonly spawnWalkable: boolean
  readonly hash: string
}

export interface SeedAudit {
  readonly reports: readonly DistrictAudit[]
  readonly distinct: number
  readonly allDistinct: boolean
  readonly allWalkable: boolean
  readonly allOverlapFree: boolean
  readonly slowestMs: number
  readonly totalMs: number
  readonly pass: boolean
}

function overlaps(a: Footprint, b: Footprint): boolean {
  const gapX = Math.abs(a.x - b.x) * 2 - (a.width + b.width)
  const gapZ = Math.abs(a.z - b.z) * 2 - (a.depth + b.depth)
  return gapX < -OVERLAP_EPSILON && gapZ < -OVERLAP_EPSILON
}

function fingerprint(district: District): string {
  let hash = 0x811c9dc5
  for (const block of district.blocks) {
    const record =
      `${block.kind}|${block.x.toFixed(2)}|${block.z.toFixed(2)}|` +
      `${block.width.toFixed(2)}|${block.depth.toFixed(2)}|${block.height.toFixed(2)}`
    for (let index = 0; index < record.length; index += 1) {
      hash ^= record.charCodeAt(index)
      hash = Math.imul(hash, 0x01000193) >>> 0
    }
  }
  return hash.toString(16).padStart(8, '0')
}

export function auditDistrict(seed: number): DistrictAudit {
  const started = performance.now()
  const district = generateDistrict(seed)
  const generationMs = performance.now() - started

  let overlapCount = 0
  for (let a = 0; a < district.blocks.length; a += 1) {
    const first = district.blocks[a]
    if (first === undefined) continue
    for (let b = a + 1; b < district.blocks.length; b += 1) {
      const second = district.blocks[b]
      if (second === undefined) continue
      if (overlaps(first, second)) overlapCount += 1
    }
  }

  const walkableCells = district.nav.walkableCount()
  const unreachableCells = district.nav.unreachableCount()
  const reachableFraction = walkableCells === 0 ? 0 : district.nav.reachedCount / walkableCells

  return {
    seed,
    blocks: district.blocks.length,
    plots: district.plots.length,
    props: district.props.length,
    lamps: district.lamps.length,
    generationMs: Number(generationMs.toFixed(1)),
    overlaps: overlapCount,
    walkableCells,
    unreachableCells,
    reachableFraction: Number(reachableFraction.toFixed(4)),
    repairs: district.repairs,
    spawnWalkable: district.nav.isWalkableWorld(district.spawn.x, district.spawn.z),
    hash: fingerprint(district),
  }
}

export function auditSeeds(seeds: readonly number[]): SeedAudit {
  const started = performance.now()
  const reports = seeds.map((seed) => auditDistrict(seed))
  const totalMs = performance.now() - started

  const distinctHashes = new Set(reports.map((report) => report.hash))
  const slowestMs = reports.reduce((slowest, report) => Math.max(slowest, report.generationMs), 0)
  const allWalkable =
    reports.every((report) => report.unreachableCells === 0 && report.spawnWalkable) &&
    reports.every((report) => report.reachableFraction === 1)
  const allOverlapFree = reports.every((report) => report.overlaps === 0)
  const allDistinct = distinctHashes.size === reports.length

  return {
    reports,
    distinct: distinctHashes.size,
    allDistinct,
    allWalkable,
    allOverlapFree,
    slowestMs: Number(slowestMs.toFixed(1)),
    totalMs: Number(totalMs.toFixed(1)),
    pass: allDistinct && allWalkable && allOverlapFree && slowestMs < 400,
  }
}

/** Metres of walkable cell, for log lines that want to talk in metres. */
export const WALK_METRES_PER_CELL = CELL_METRES
