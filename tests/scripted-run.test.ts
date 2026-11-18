/**
 * The M4 acceptance run: a full shift, driven exactly the way the game will
 * drive it, against the shipped content.
 *
 * The slot logic here stands in for M5's slot data — the harness assigns a band
 * to a die and applies its consequences — so the cycle, dice, upkeep, clock and
 * drive code all exercise each other instead of being tested in isolation.
 */

import balanceJson from '../src/content/balance.json'
import slotsJson from '../src/content/district-01/slots.json'
import drivesJson from '../src/content/drives.json'
import { EventBus, type GameEvents } from '../src/core/EventBus'
import type { RiskTier } from '../src/sim/DicePool'
import { Simulation } from '../src/sim/Simulation'
import { assert, assertEqual, test } from './harness'

const CYCLES = 24
/** A meal must beat upkeep, or eating is a treadmill the player can never leave. */
const FOOD_COST = 3
const FOOD_ENERGY = 2

interface SlotScript {
  readonly id: string
  readonly risk: RiskTier
  readonly clock: string
}

/** One faux slot per tier, so the run exercises every band table. */
const SLOTS: readonly SlotScript[] = [
  { id: 'dishwash', risk: 'safe', clock: 'kudo-trust' },
  { id: 'crate-haul', risk: 'standard', clock: 'vent-debt' },
  { id: 'vent-dive', risk: 'dangerous', clock: 'signal' },
]

interface RunResult {
  readonly sim: Simulation
  readonly trace: readonly string[]
  readonly completed: readonly string[]
  readonly counts: { readonly begin: number; readonly end: number; readonly spent: number }
}

function run(seed: number): RunResult {
  const bus = new EventBus<GameEvents>()
  const sim = Simulation.fromContent(bus, balanceJson, drivesJson, slotsJson, seed)
  const counts = { begin: 0, end: 0, spent: 0 }
  const completed: string[] = []
  const trace: string[] = []

  bus.on('cycle:begin', () => {
    counts.begin += 1
  })
  bus.on('cycle:end', () => {
    counts.end += 1
  })
  bus.on('die:spent', () => {
    counts.spent += 1
  })
  bus.on('drive:completed', ({ id }) => completed.push(id))

  for (let index = 0; index < CYCLES; index += 1) {
    if (sim.ended) break
    sim.beginCycle()
    sim.roll()

    let spent = 0
    while (sim.pool.remaining > 0) {
      const slot = SLOTS[(spent + index) % SLOTS.length]
      if (slot === undefined) throw new Error('slot rotation produced no slot')
      const die = sim.spendDie(0, slot.risk)
      if (die.band === 'positive') {
        sim.resources.apply({ cred: slot.risk === 'dangerous' ? 6 : 3 }, `${slot.id}:positive`)
        sim.clocks.advance(slot.clock, 1)
      } else if (die.band === 'neutral') {
        sim.resources.apply({ cred: slot.risk === 'dangerous' ? 3 : 1 }, `${slot.id}:neutral`)
      } else {
        sim.resources.apply({ energy: slot.risk === 'dangerous' ? -2 : -1 }, `${slot.id}:negative`)
      }
      spent += 1
    }

    if (sim.resources.cred >= FOOD_COST && sim.resources.energy <= 3) {
      sim.resources.apply({ cred: -FOOD_COST, energy: FOOD_ENERGY }, 'food')
    }

    const summary = sim.endCycle()
    const resources = sim.resources
    trace.push(
      `c${String(summary.cycle).padStart(2, '0')}  condition ${String(resources.condition).padStart(3)}  ` +
        `energy ${resources.energy}  cred ${String(resources.cred).padStart(3)}  ` +
        `clocks ${sim.clocks.list().map((clock) => `${clock.id}:${clock.value}/${clock.segments}`).join(' ')}`,
    )

    assert(resources.energy >= 0 && resources.energy <= 5, `cycle ${summary.cycle}: energy out of range`)
    assert(resources.condition >= 0 && resources.condition <= 100, `cycle ${summary.cycle}: condition out of range`)
    assert(resources.cred >= 0, `cycle ${summary.cycle}: negative cred`)
    assertEqual(sim.pool.remaining, 0, `cycle ${summary.cycle}: pool drained`)
    assertEqual(sim.cycle.phase, 'ended', `cycle ${summary.cycle}: cycle closed`)
    for (const clock of sim.clocks.list()) {
      assert(clock.value >= 0 && clock.value <= clock.segments, `${clock.id} left its track`)
    }
  }

  return { sim, trace, completed, counts }
}

test('shipped content parses into a playable start state', () => {
  const bus = new EventBus<GameEvents>()
  const sim = Simulation.fromContent(bus, balanceJson, drivesJson, slotsJson, 1)
  assertEqual(sim.resources.condition, 100, 'starts at full Condition')
  assertEqual(sim.resources.energy, 5, 'starts with five Energy')
  assertEqual(sim.resources.cred, 8, 'starts with eight Cred')
  assertEqual(sim.drives.list().length, 3, 'three drives ship')
  sim.beginCycle()
  assertEqual(sim.cycle.poolSize, 5, 'full Condition buys the maximum pool')
})

test('a full twenty-four-cycle shift runs without starving the run', () => {
  const { sim, trace, completed, counts } = run(7)

  console.log('         cycle  resources                    clocks')
  for (const line of trace) console.log(`         ${line}`)

  assertEqual(counts.begin, CYCLES, 'every cycle opened')
  assertEqual(counts.end, CYCLES, 'every cycle closed')
  assertEqual(counts.spent >= CYCLES * 2, true, `dice were spent every cycle (${counts.spent})`)
  assertEqual(sim.ended, false, 'the run survived the full shift')
  assert(completed.length >= 1, `at least one drive completed (got ${completed.length})`)
  assertEqual(trace.length, CYCLES, 'a trace line per cycle')
})

test('rolling and ending without working the dice cannot finish the shift', () => {
  const bus = new EventBus<GameEvents>()
  const sim = Simulation.fromContent(bus, balanceJson, drivesJson, slotsJson, 7)

  let cycles = 0
  while (!sim.ended && cycles < CYCLES) {
    sim.beginCycle()
    sim.roll()
    sim.endCycle()
    cycles += 1
  }

  assert(sim.ended, 'idling spends Condition until the run ends')
  assert(cycles < CYCLES, `the idle run should die before the last cycle (reached ${cycles})`)
  assertEqual(sim.drives.list().filter((drive) => drive.complete).length, 0, 'idling closes no threads')
})

test('the same seed reproduces the same shift exactly', () => {
  const first = run(7).sim.snapshot
  const again = run(7).sim.snapshot
  const other = run(8).sim.snapshot
  assertEqual(JSON.stringify(first), JSON.stringify(again), 'seed 7 twice')
  assert(JSON.stringify(first) !== JSON.stringify(other), 'a different seed should diverge')
})
