/**
 * The bark layer is a table, a picker and a DOM line. These tests hold the
 * table to its flavour-only rule and prove the picker recycles rather than
 * running silent.
 */

import barksJson from '../src/content/district-01/barks.json'
import { Ambient, parseBarkContent, sanitizeBarkText, type BarkLine } from '../src/narrative/Ambient'
import { Random } from '../src/sim/Random'
import { assert, assertEqual, assertThrows, test } from './harness'

function barks(): ReturnType<typeof parseBarkContent> {
  return parseBarkContent(barksJson)
}

test('the authored bark table is large, unique and flavour-only', () => {
  const content = barks()
  assert(content.fallbacks.length >= 30, `at least thirty fallbacks (got ${content.fallbacks.length})`)
  assertEqual(new Set(content.fallbacks.map((bark) => bark.text)).size, content.fallbacks.length, 'no repeats')

  for (const bark of content.fallbacks) {
    assert(content.archetypes.includes(bark.archetype), `"${bark.archetype}" is a declared speaker`)
    assertEqual(sanitizeBarkText(bark.text), bark.text, `"${bark.text}" survives the flavour filter`)
  }
})

test('a bark that names mechanics, a digit or a bad length is rejected', () => {
  assertEqual(sanitizeBarkText('  "The rain   gets in."  '), 'The rain gets in.', 'quotes and runs collapse')
  assertEqual(sanitizeBarkText('Pay three cred and hold still.'), null, 'mechanics are not flavour')
  assertEqual(sanitizeBarkText('Wait 3 seconds by the vent.'), null, 'digits are not flavour')
  assertEqual(sanitizeBarkText('short'), null, 'too short')
  assertEqual(sanitizeBarkText('a'.repeat(181)), null, 'too long')
})

test('barks.json rejects an unknown speaker with a path-named error', () => {
  assertThrows(
    () =>
      parseBarkContent({
        version: 1,
        archetypes: ['courier'],
        fallbacks: [{ archetype: 'medic', text: 'A line long enough to pass.' }],
      }),
    'barks.fallbacks[0].archetype',
    'unknown speaker',
  )
})

test('the pool starts full of authored barks and never runs dry', () => {
  const content = barks()
  const heard: BarkLine[] = []
  const ambient = new Ambient({
    content,
    random: new Random(3),
    onBark: (bark) => heard.push(bark),
  })

  ambient.onDistrictLoad()
  assertEqual(ambient.stats.pool, content.fallbacks.length, 'load fills the pool from barks.json')

  const first = ambient.forceBark()
  assert(
    content.fallbacks.some((bark) => bark.text === first.text),
    'the first bark came from the table',
  )
  for (let index = 0; index < content.fallbacks.length - 1; index += 1) ambient.forceBark()
  const unique = new Set(heard.map((bark) => bark.text))
  assertEqual(unique.size, content.fallbacks.length, 'one pass through the table repeats nothing')

  for (let index = 0; index < 12; index += 1) ambient.forceBark()
  assertEqual(heard.length, content.fallbacks.length + 12, 'the pool recycles instead of going silent')
})
