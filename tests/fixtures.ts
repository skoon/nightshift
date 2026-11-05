import type { Band, BandTable, PoolConfig } from '../src/sim/DicePool'

export const TEST_BANDS: BandTable = {
  safe: [
    { band: 'negative', from: 1, to: 1 },
    { band: 'neutral', from: 2, to: 4 },
    { band: 'positive', from: 5, to: 6 },
  ],
  standard: [
    { band: 'negative', from: 1, to: 2 },
    { band: 'neutral', from: 3, to: 4 },
    { band: 'positive', from: 5, to: 6 },
  ],
  dangerous: [
    { band: 'negative', from: 1, to: 3 },
    { band: 'neutral', from: 4, to: 5 },
    { band: 'positive', from: 6, to: 6 },
  ],
}

export const TEST_POOL: PoolConfig = { base: 1, conditionPerDie: 20, min: 1, max: 5 }

/** Six values, so a mistyped table fails in the test rather than in play. */
export const EXPECTED_BANDS: Readonly<Record<keyof BandTable, readonly Band[]>> = {
  safe: ['negative', 'neutral', 'neutral', 'neutral', 'positive', 'positive'],
  standard: ['negative', 'negative', 'neutral', 'neutral', 'positive', 'positive'],
  dangerous: ['negative', 'negative', 'negative', 'neutral', 'neutral', 'positive'],
}
