/**
 * Deterministic randomness for the simulation.
 *
 * `Math.random` is banned inside `sim/` (the test runner enforces it): balance
 * bugs are only reproducible if a seed reproduces a run, and a run has to be
 * reproducible for a bug report to mean anything.
 */

import { fail } from './Validation'

export interface RandomSource {
  /** Uniform in [0, 1). */
  next(): number
}

/** Avalanches the seed so neighbouring seeds do not produce neighbouring runs. */
export function mixSeed(seed: number): number {
  let hash = seed >>> 0
  hash ^= hash >>> 16
  hash = Math.imul(hash, 0x7feb352d) >>> 0
  hash ^= hash >>> 15
  hash = Math.imul(hash, 0x846ca68b) >>> 0
  hash ^= hash >>> 16
  return hash >>> 0
}

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export class Random implements RandomSource {
  private readonly step: () => number

  constructor(seed: number) {
    if (!Number.isInteger(seed)) fail(`seed ${seed} must be a whole number`)
    this.step = mulberry32(mixSeed(seed))
  }

  next(): number {
    return this.step()
  }

  /** Uniform integer in [min, max]. */
  int(min: number, max: number): number {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      fail(`int(${min}, ${max}) needs whole numbers with max >= min`)
    }
    return min + Math.floor(this.next() * (max - min + 1))
  }

  die(sides: number): number {
    return this.int(1, sides)
  }
}
