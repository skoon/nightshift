import balanceJson from '../src/content/balance.json'
import slotsJson from '../src/content/district-01/slots.json'
import drivesJson from '../src/content/drives.json'
import { EventBus, type GameEvents } from '../src/core/EventBus'
import { Clocks } from '../src/sim/Clocks'
import { Resources, type ResourceDelta } from '../src/sim/Resources'
import { Simulation } from '../src/sim/Simulation'
import { Slots, type SlotsContent } from '../src/sim/Slots'
import { assert, assertEqual, assertThrows, test } from './harness'

function makeWorld() {
  const bus = new EventBus<GameEvents>()
  const clocks = new Clocks(bus, [{ id: 'trust', label: 'Trust', segments: 4 }])
  const resources = new Resources(bus, { condition: 90, energy: 3, cred: 5 }, { condition: 100, energy: 5, cred: 999 })
  const content: SlotsContent = {
    locations: [{ id: 'stand', plot: 'plot-01', name: 'Stand' }],
    slots: [
      {
        id: 'dishes',
        location: 'stand',
        label: 'Wash dishes',
        risk: 'safe',
        unlockIf: null,
        outcomes: {
          positive: { text: 'Paid.', cred: 3, energy: 0, condition: 0, clocks: [{ id: 'trust', amount: 1 }] },
          neutral: { text: 'Meh.', cred: 1, energy: 0, condition: 0, clocks: [] },
          negative: { text: 'Ouch.', cred: 0, energy: -1, condition: 0, clocks: [] },
        },
      },
      {
        id: 'scrub',
        location: 'stand',
        label: 'Scrub',
        risk: 'standard',
        unlockIf: { cred: 6 },
        outcomes: {
          positive: { text: 'Clean.', cred: -6, energy: 0, condition: 2, clocks: [] },
          neutral: { text: 'Cleaner.', cred: -6, energy: 0, condition: 1, clocks: [] },
          negative: { text: 'Broken.', cred: -6, energy: 0, condition: 0, clocks: [] },
        },
      },
    ],
  }
  const slots = new Slots(bus, resources, clocks, content)
  return { bus, clocks, resources, slots }
}

test('slots list with their lock state and a readable reason', () => {
  const { slots } = makeWorld()
  const views = slots.listAt('stand')
  assertEqual(views.length, 2, 'both slots are listed')
  assertEqual(views[0]?.unlocked ?? false, true, 'the free slot is open')
  assertEqual(views[1]?.unlocked ?? true, false, 'the paid slot is locked at 5 Cred')
  assertEqual(views[1]?.reason ?? '', 'needs 6 Cred', 'the reason names the requirement')
})

test('a positive resolution pays, advances clocks and reports the landed delta', () => {
  const { bus, slots, clocks, resources } = makeWorld()
  const events: { band: string; applied: ResourceDelta }[] = []
  bus.on('slot:resolved', ({ band, applied }) => events.push({ band, applied }))

  const resolution = slots.resolve('dishes', 'positive')
  assertEqual(resolution.text, 'Paid.', 'the outcome text travels with the resolution')
  assertEqual(resources.cred, 8, 'cred went from 5 to 8')
  assertEqual(clocks.value('trust'), 1, 'the clock advanced')
  assertEqual(events.length, 1, 'one event')
  assertEqual(events[0]?.applied.cred ?? 0, 3, 'the event reports the landed delta')
})

test('a locked slot refuses to resolve until its requirement is met', () => {
  const { slots, resources } = makeWorld()
  assertThrows(() => slots.resolve('scrub', 'positive'), 'is locked', 'locked slots cannot be spent on')
  resources.apply({ cred: 2 }, 'test')
  assertEqual(slots.listAt('stand')[1]?.unlocked ?? false, true, 'paying up unlocks it')
  const resolution = slots.resolve('scrub', 'positive')
  assertEqual(resolution.change.applied.cred, -6, 'the scrub takes its fee')
  assertEqual(resources.condition, 92, 'and repairs two Condition')
})

test('a worked slot is spent until the shift rolls again', () => {
  const { bus, slots } = makeWorld()
  slots.resolve('dishes', 'positive')

  const worked = slots.listAt('stand')[0]
  assertEqual(worked?.unlocked ?? true, false, 'the worked slot closes for the shift')
  assertEqual(worked?.reason ?? '', 'already worked this shift', 'and says why')
  assertThrows(() => slots.resolve('dishes', 'neutral'), 'is locked', 'it cannot be worked twice')

  bus.emit('cycle:begin', { cycle: 2, poolSize: 5 })
  assertEqual(slots.listAt('stand')[0]?.unlocked ?? false, true, 'the next roll reopens it')
})

test('unknown slots and unknown clock references are rejected', () => {
  const { bus, slots, resources, clocks } = makeWorld()
  assertThrows(() => slots.get('ghost'), 'unknown slot "ghost"', 'an unknown slot id throws')
  assertThrows(() => slots.listAt('nowhere'), 'unknown location "nowhere"', 'an unknown location throws')

  const broken: SlotsContent = {
    locations: [{ id: 'stand', plot: 'plot-01', name: 'Stand' }],
    slots: [
      {
        id: 'bad',
        location: 'stand',
        label: 'Bad',
        risk: 'safe',
        unlockIf: null,
        outcomes: {
          positive: { text: 'x', cred: 0, energy: 0, condition: 0, clocks: [{ id: 'ghost', amount: 1 }] },
          neutral: { text: 'x', cred: 0, energy: 0, condition: 0, clocks: [] },
          negative: { text: 'x', cred: 0, energy: 0, condition: 0, clocks: [] },
        },
      },
    ],
  }
  assertThrows(
    () => new Slots(bus, resources, clocks, broken),
    'pays into unknown clock "ghost"',
    'slot payout clocks are validated at construction',
  )
})

test('shipped locations and slots match the slice shape', () => {
  const bus = new EventBus<GameEvents>()
  const sim = Simulation.fromContent(bus, balanceJson, drivesJson, slotsJson, 7)

  assertEqual(sim.locations.length, 12, 'twelve locations')
  const plots = new Set(sim.locations.map((location) => location.plot))
  assertEqual(plots.size, 12, 'every location owns a different plot')

  const ids: string[] = []
  for (const location of sim.locations) {
    const slots = sim.slots.listAt(location.id)
    assert(slots.length >= 1 && slots.length <= 3, `${location.id} exposes 1-3 slots (got ${slots.length})`)
    ids.push(...slots.map((slot) => slot.id))
  }
  assertEqual(new Set(ids).size, ids.length, 'slot ids are unique')
  assertEqual(ids.length, 25, 'twenty-five authored slots')

  const open = sim.locations.reduce((count, location) => {
    return count + sim.slots.listAt(location.id).filter((slot) => slot.unlocked).length
  }, 0)
  assert(open >= 12, `at least one slot per location is open at the start (got ${open})`)
})
