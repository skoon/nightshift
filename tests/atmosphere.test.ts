/**
 * Atmosphere is authored data, so the parser is the part that can fail on a
 * designer's edit. The renderer applies the values in the browser.
 */

import atmosphereJson from '../src/content/atmosphere.json'
import { parseAtmosphere } from '../src/render/Atmosphere'
import { assert, assertEqual, assertThrows, test } from './harness'

test('shipped atmosphere defines four distinct, in-range phases', () => {
  const content = parseAtmosphere(atmosphereJson)
  assertEqual(content.phases.length, 4, 'four phases')
  assertEqual(
    new Set(content.phases.map((phase) => phase.id)).size,
    content.phases.length,
    'unique phase ids',
  )

  for (const phase of content.phases) {
    assert(phase.rain >= 0 && phase.rain <= 1, `${phase.id}: rain is a fraction`)
    assert(phase.fogDensity > 0 && phase.fogDensity <= 0.5, `${phase.id}: fog density is sane`)
    assert(phase.bloom > 0 && phase.bloom <= 3, `${phase.id}: bloom is sane`)
    assertEqual(phase.fog.length, 3, `${phase.id}: fog has three channels`)
    assertEqual(phase.grade.length, 3, `${phase.id}: grade has three channels`)
  }
})

const PHASE = {
  id: 'test-phase',
  label: 'Test phase',
  fog: [0.05, 0.1, 0.12],
  fogDensity: 0.05,
  bloom: 1,
  grade: [1, 1, 1],
  lift: 0,
  rain: 0.5,
  clear: [0.02, 0.03, 0.04],
}

test('atmosphere rejects short phase lists, duplicates and bad colours by path', () => {
  assertThrows(
    () => parseAtmosphere({ version: 1, phases: [PHASE] }),
    'atmosphere.phases must hold',
    'one phase is not a cycle',
  )
  assertThrows(
    () =>
      parseAtmosphere({
        version: 1,
        phases: [PHASE, { ...PHASE, label: 'Second' }],
      }),
    'is used twice',
    'duplicate id',
  )
  assertThrows(
    () =>
      parseAtmosphere({
        version: 1,
        phases: [PHASE, { ...PHASE, id: 'second', fog: [0, 0] }],
      }),
    'exactly three channels',
    'short colour',
  )
  assertThrows(
    () =>
      parseAtmosphere({
        version: 1,
        phases: [PHASE, { ...PHASE, id: 'second', rain: 1.5 }],
      }),
    'atmosphere.phases[1].rain',
    'rain out of range',
  )
})
