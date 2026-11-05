import { EventBus, type GameEvents } from '../src/core/EventBus'
import { Clocks } from '../src/sim/Clocks'
import { Drives } from '../src/sim/Drives'
import { assertEqual, assertThrows, test } from './harness'

function makeClocks() {
  const bus = new EventBus<GameEvents>()
  const clocks = new Clocks(bus, [
    { id: 'short', label: 'Short', segments: 2 },
    { id: 'long', label: 'Long', segments: 3 },
  ])
  return { bus, clocks }
}

test('a clock fills once and holds at its segment count', () => {
  const { bus, clocks } = makeClocks()
  const filled: string[] = []
  bus.on('clock:filled', ({ id }) => filled.push(id))

  clocks.advance('short')
  assertEqual(clocks.value('short'), 1, 'one segment')
  assertEqual(clocks.isFilled('short'), false, 'not filled yet')
  clocks.advance('short')
  assertEqual(clocks.value('short'), 2, 'two segments')
  assertEqual(clocks.isFilled('short'), true, 'filled')
  clocks.advance('short')
  clocks.advance('short')
  assertEqual(clocks.value('short'), 2, 'clamped at its segments')
  assertEqual(filled.length, 1, 'the fill event fired exactly once')
})

test('regressing below full re-arms the fill event', () => {
  const { bus, clocks } = makeClocks()
  const filled: string[] = []
  bus.on('clock:filled', ({ id }) => filled.push(id))

  clocks.advance('short', 2)
  assertEqual(filled.length, 1, 'first fill')
  clocks.regress('short')
  assertEqual(clocks.value('short'), 1, 'regressed by one')
  assertEqual(clocks.isFilled('short'), false, 'no longer full')
  clocks.advance('short')
  assertEqual(filled.length, 2, 'the second fill fires again')
})

test('clocks clamp at zero and reject unknown ids', () => {
  const { clocks } = makeClocks()
  clocks.regress('long', 5)
  assertEqual(clocks.value('long'), 0, 'cannot regress below zero')
  assertThrows(() => clocks.advance('ghost'), 'unknown clock "ghost"', 'advancing an unknown clock throws')
  assertThrows(() => clocks.advance('short', 0), 'must be a non-zero whole number', 'a zero shift is rejected')
})

test('clock changes carry the applied delta and segment count', () => {
  const { bus, clocks } = makeClocks()
  const changes: { value: number; segments: number; delta: number }[] = []
  bus.on('clock:changed', ({ value, segments, delta }) => changes.push({ value, segments, delta }))

  clocks.advance('long', 2)
  clocks.advance('long', 5)
  assertEqual(changes.length, 2, 'one event per real change')
  assertEqual(changes[0]?.delta ?? 0, 2, 'first delta')
  assertEqual(changes[1]?.delta ?? 0, 1, 'the clamped step still reports the 1 that landed')
  assertEqual(changes[1]?.segments ?? 0, 3, 'segment count travels with the event')
})

test('a drive completes only when every clock it names is full', () => {
  const { bus, clocks } = makeClocks()
  const drives = new Drives(bus, clocks, [
    { id: 'pair', title: 'Pair', summary: 'Two clocks', clocks: ['short', 'long'] },
  ])
  bus.on('clock:changed', () => {
    drives.evaluate()
  })
  const completed: string[] = []
  bus.on('drive:completed', ({ id }) => completed.push(id))

  clocks.advance('short', 2)
  assertEqual(completed.length, 0, 'one clock of two is not enough')
  clocks.advance('long', 2)
  assertEqual(completed.length, 0, 'still short')
  clocks.advance('long')
  assertEqual(completed.length, 1, 'both clocks full completes the drive')
  assertEqual(completed[0] ?? '', 'pair', 'the right drive completed')

  const again = drives.evaluate()
  assertEqual(again.length, 0, 'completion is announced once')
  assertEqual(drives.isComplete('pair'), true, 'completion is remembered')
})

test('a drive referencing an unknown clock is rejected at construction', () => {
  const { bus, clocks } = makeClocks()
  assertThrows(
    () => new Drives(bus, clocks, [{ id: 'broken', title: 'Broken', summary: 'Missing clock', clocks: ['ghost'] }]),
    'references unknown clock "ghost"',
    'dangling drive references are rejected',
  )
})
