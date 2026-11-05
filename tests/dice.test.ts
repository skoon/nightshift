import { DicePool, poolSizeFor, validateBands } from '../src/sim/DicePool'
import { Random } from '../src/sim/Random'
import type { BandTable, RiskTier } from '../src/sim/DicePool'
import { EXPECTED_BANDS, TEST_BANDS, TEST_POOL } from './fixtures'
import { assert, assertEqual, assertThrows, test } from './harness'

const SIDES = 6
const TIERS: readonly RiskTier[] = ['safe', 'standard', 'dangerous']

test('every die value maps to the authored band on every tier', () => {
  const pool = new DicePool(SIDES, TEST_BANDS)
  for (const tier of TIERS) {
    const expected = EXPECTED_BANDS[tier]
    assertEqual(expected.length, SIDES, `${tier} fixture covers every face`)
    for (const [index, band] of expected.entries()) {
      assertEqual(pool.bandFor(index + 1, tier), band, `${tier} slot on a ${index + 1}`)
    }
  }
})

test('pool size is floor(Condition / 20) + 1, clamped to 1..5', () => {
  const cases: readonly (readonly [number, number])[] = [
    [0, 1],
    [19, 1],
    [20, 2],
    [39, 2],
    [40, 3],
    [59, 3],
    [60, 4],
    [79, 4],
    [80, 5],
    [100, 5],
  ]
  for (const [condition, size] of cases) {
    assertEqual(poolSizeFor(condition, TEST_POOL), size, `Condition ${condition}`)
  }
})

test('band tables must tile 1..6 with no gaps or overlaps', () => {
  validateBands(TEST_BANDS, SIDES)

  const gap = { ...TEST_BANDS, safe: [{ band: 'negative', from: 1, to: 1 }, { band: 'neutral', from: 3, to: 6 }] }
  assertThrows(
    () => validateBands(gap as unknown as BandTable, SIDES),
    'starts at 3',
    'a gap in the safe table is rejected',
  )

  const overlap = { ...TEST_BANDS, safe: [{ band: 'negative', from: 1, to: 2 }, { band: 'neutral', from: 2, to: 6 }] }
  assertThrows(
    () => validateBands(overlap as unknown as BandTable, SIDES),
    'starts at 2',
    'an overlap in the safe table is rejected',
  )

  const short = { ...TEST_BANDS, safe: [{ band: 'negative', from: 1, to: 5 }] }
  assertThrows(() => validateBands(short as unknown as BandTable, SIDES), 'stops at 5', 'a short table is rejected')

  const unknown = { ...TEST_BANDS, dangerous: [{ band: 'great', from: 1, to: 6 }] }
  assertThrows(
    () => validateBands(unknown as unknown as BandTable, SIDES),
    'is not negative, neutral or positive',
    'an unknown band name is rejected',
  )
})

test('spending a die removes it and returns the band of the slot it was spent on', () => {
  const pool = new DicePool(SIDES, TEST_BANDS)
  const rolled = pool.roll(new Random(4), 3)
  assertEqual(pool.remaining, 3, 'three dice rolled')

  const value = rolled[0] ?? -1
  assert(value >= 1 && value <= SIDES, `a d6 lands in 1..6 (got ${value})`)

  const spent = pool.spend(0, 'dangerous')
  assertEqual(spent.value, value, 'spend reports the value it removed')
  assertEqual(spent.band, pool.bandFor(value, 'dangerous'), 'spend reports the dangerous-slot band')
  assertEqual(pool.remaining, 2, 'the spent die is gone')

  assertThrows(() => pool.spend(9, 'safe'), 'no die at index 9', 'spending past the pool throws')
  pool.spend(0, 'safe')
  pool.spend(0, 'safe')
  assertEqual(pool.remaining, 0, 'the pool empties')
  assertThrows(() => pool.spend(0, 'safe'), 'no die at index 0', 'spending an empty pool throws')
})

test('the same seed rolls the same dice', () => {
  const first = new DicePool(SIDES, TEST_BANDS).roll(new Random(12), 5).join(',')
  const again = new DicePool(SIDES, TEST_BANDS).roll(new Random(12), 5).join(',')
  const other = new DicePool(SIDES, TEST_BANDS).roll(new Random(13), 5).join(',')
  assertEqual(first, again, 'seed 12 twice')
  assert(first !== other, `a different seed should roll differently (both ${first})`)
})
