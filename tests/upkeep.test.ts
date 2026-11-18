import { EventBus, type GameEvents } from '../src/core/EventBus'
import { Cycle, type UpkeepSummary } from '../src/sim/Cycle'
import { DicePool } from '../src/sim/DicePool'
import { Random } from '../src/sim/Random'
import { Resources, type ResourceState } from '../src/sim/Resources'
import { TEST_BANDS, TEST_POOL } from './fixtures'
import { assertEqual, assertThrows, test } from './harness'

function makeRun(start: ResourceState) {
  const bus = new EventBus<GameEvents>()
  const resources = new Resources(bus, start, { condition: 100, energy: 5, cred: 999 })
  const pool = new DicePool(6, TEST_BANDS)
  const upkeep = { energy: 1, conditionIfStarved: 1, conditionPerIdleDie: 1, conditionIfIdleCycle: 8 }
  const cycle = new Cycle(bus, resources, pool, upkeep, TEST_POOL, 24)
  const ended: UpkeepSummary[] = []
  bus.on('cycle:end', ({ upkeep: summary }) => ended.push(summary))
  return { bus, resources, pool, cycle, ended }
}

/** Works every die in the pool, the way a played cycle closes. */
function drain(run: ReturnType<typeof makeRun>): void {
  run.cycle.roll(new Random(1))
  while (run.pool.remaining > 0) run.cycle.spend(0, 'safe')
}

test('upkeep spends one Energy and leaves Condition alone while fed', () => {
  const run = makeRun({ condition: 100, energy: 5, cred: 8 })
  run.cycle.begin()
  drain(run)
  const summary = run.cycle.end()
  assertEqual(summary.energy, 4, 'energy after upkeep')
  assertEqual(summary.condition, 100, 'condition is untouched')
  assertEqual(summary.starved, false, 'not starved')
  assertEqual(summary.dead, false, 'still alive')
})

test('starvation bites on the cycle Energy reaches zero', () => {
  const run = makeRun({ condition: 100, energy: 1, cred: 8 })
  run.cycle.begin()
  drain(run)
  const summary = run.cycle.end()
  assertEqual(summary.energy, 0, 'energy floors at zero')
  assertEqual(summary.starved, true, 'the cycle that runs dry is the starved one')
  assertEqual(summary.condition, 99, 'condition pays for it immediately')
})

test('staying at zero Energy costs Condition every cycle', () => {
  const run = makeRun({ condition: 50, energy: 0, cred: 0 })
  run.cycle.begin()
  drain(run)
  assertEqual(run.cycle.end().condition, 49, 'first starved cycle')
  run.cycle.begin()
  drain(run)
  assertEqual(run.cycle.end().condition, 48, 'second starved cycle')
})

test('a die left unspent is a shift the night still charges for', () => {
  const run = makeRun({ condition: 100, energy: 5, cred: 0 })
  run.cycle.begin()
  run.cycle.roll(new Random(4))
  run.cycle.spend(0, 'safe')
  run.cycle.spend(0, 'safe')

  const summary = run.cycle.end()
  assertEqual(summary.idleDice, 3, 'three of the five dice were never worked')
  assertEqual(summary.conditionCost, 3, 'each unspent die costs a Condition')
  assertEqual(summary.condition, 97, 'Condition pays for the wasted capacity')
  assertEqual(summary.energy, 4, 'upkeep still costs one Energy')
})

test('a starved cycle that also leaves dice unspent pays both charges', () => {
  const run = makeRun({ condition: 100, energy: 1, cred: 0 })
  run.cycle.begin()
  run.cycle.roll(new Random(4))
  run.cycle.spend(0, 'safe')
  run.cycle.spend(0, 'safe')

  const summary = run.cycle.end()
  assertEqual(summary.energy, 0, 'energy floors at zero')
  assertEqual(summary.starved, true, 'the cycle that runs dry is the starved one')
  assertEqual(summary.workedDice, 2, 'two dice were worked')
  assertEqual(summary.idleDice, 3, 'three were left in the pool')
  assertEqual(summary.conditionCost, 4, 'starvation 1 plus three idle dice, not the flat idle rate')
  assertEqual(summary.condition, 96, 'both charges land in one delta')
  assertEqual(summary.dead, false, 'four Condition does not end the run from full')
})

test('closing a cycle before its roll wastes the whole pool and pays the idle rate', () => {
  const run = makeRun({ condition: 100, energy: 5, cred: 0 })
  run.cycle.begin()
  const summary = run.cycle.end()
  assertEqual(summary.workedDice, 0, 'nothing was worked')
  assertEqual(summary.idleDice, 5, 'an unrolled cycle owes every die it was given')
  assertEqual(summary.conditionCost, 13, 'five dice plus the flat rate for a night of no work')
  assertEqual(summary.condition, 87, 'skipping the night does not skip the bill')
})

test('Condition at zero ends the run exactly once', () => {
  const run = makeRun({ condition: 1, energy: 1, cred: 0 })
  const reasons: string[] = []
  run.bus.on('run:ended', ({ reason }) => reasons.push(reason))

  run.cycle.begin()
  drain(run)
  const summary = run.cycle.end()
  assertEqual(summary.condition, 0, 'condition reaches zero')
  assertEqual(summary.dead, true, 'the run is over')
  assertEqual(reasons.length, 1, 'exactly one run:ended event')

  assertThrows(() => run.cycle.begin(), 'the run is over', 'a finished run cannot start a cycle')
  assertThrows(() => run.cycle.end(), 'cannot end a cycle', 'a finished run cannot end twice')
})

test('resource changes report the delta that actually landed', () => {
  const bus = new EventBus<GameEvents>()
  const resources = new Resources(bus, { condition: 90, energy: 1, cred: 5 }, { condition: 100, energy: 5, cred: 999 })
  const applied: number[] = []
  bus.on('resources:changed', ({ applied: delta }) => applied.push(delta.condition ?? 0))

  resources.apply({ condition: 50 }, 'test')
  assertEqual(resources.condition, 100, 'condition clamps at its cap')
  resources.apply({ energy: -99, cred: 1000, condition: -200 }, 'test')
  assertEqual(resources.energy, 0, 'energy clamps at zero')
  assertEqual(resources.condition, 0, 'condition clamps at zero')
  assertEqual(resources.cred, 999, 'cred clamps at its cap')
  assertEqual(applied[0], 10, 'the first event carried +10, not +50')
})

test('a cycle must be rolled before dice can be spent and only ended once', () => {
  const run = makeRun({ condition: 100, energy: 5, cred: 0 })
  run.cycle.begin()
  assertThrows(() => run.cycle.spend(0, 'safe'), 'cannot spend dice in phase "ready"', 'spending before rolling throws')
  run.cycle.roll(new Random(2))
  assertEqual(run.cycle.phase, 'active', 'rolling opens the assignment phase')
  run.cycle.end()
  assertThrows(() => run.cycle.end(), 'cannot end a cycle in phase "ended"', 'ending twice throws')
})

test('spending the last die reports exhaustion, and upkeep waits for the slot', () => {
  const run = makeRun({ condition: 100, energy: 5, cred: 0 })
  const exhausted: number[] = []
  run.bus.on('cycle:exhausted', ({ cycle }) => exhausted.push(cycle))

  run.cycle.begin()
  const rolled = run.cycle.roll(new Random(3))
  assertEqual(rolled.length, 5, 'Condition 100 buys the maximum pool')
  for (let index = 0; index < 5; index += 1) run.cycle.spend(0, 'safe')

  assertEqual(exhausted.length, 1, 'exhaustion is reported once')
  assertEqual(run.cycle.phase, 'active', 'the cycle stays open so the slot can apply its outcome')
  run.resources.apply({ cred: 3 }, 'slot')
  const summary = run.cycle.end()
  assertEqual(summary.energy, 4, 'upkeep resolved after the slot')
  assertEqual(run.resources.cred, 3, 'the slot payout survived upkeep')
})
