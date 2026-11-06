/**
 * Save/load is a contract with the browser: one versioned slot, parsed field by
 * field, restored without replaying entry effects or paying upkeep twice.
 */

import balanceJson from '../src/content/balance.json'
import drivesJson from '../src/content/drives.json'
import slotsJson from '../src/content/district-01/slots.json'
import { parseSave, readSave, writeSave, type SaveData, type StorageLike } from '../src/core/SaveGame'
import { EventBus, type GameEvents } from '../src/core/EventBus'
import { Simulation, type SimulationState } from '../src/sim/Simulation'
import { assert, assertEqual, assertThrows, test } from './harness'

class MemoryStorage implements StorageLike {
  private readonly values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }
}

function simulation(seed = 7): Simulation {
  return Simulation.fromContent(
    new EventBus<GameEvents>(),
    balanceJson,
    drivesJson,
    slotsJson,
    seed,
  )
}

function stateOf(sim: Simulation): SimulationState {
  const snapshot = sim.snapshot
  const clocks: Record<string, number> = {}
  for (const clock of snapshot.clocks) clocks[clock.id] = clock.value
  return {
    resources: snapshot.resources,
    clocks,
    cycle: {
      index: snapshot.cycle,
      phase: snapshot.phase,
      poolSize: snapshot.poolSize,
      dice: [...snapshot.dice],
    },
  }
}

function saveOf(sim: Simulation): SaveData {
  return {
    version: 1,
    seed: 7,
    savedAt: 1_760_000_000_000,
    simulation: stateOf(sim),
    dialogue: {
      graphId: null,
      nodeId: null,
      seen: ['kudo-first/start'],
      flags: ['kudo-fed-you'],
      finished: [],
    },
    player: { x: 1.5, z: -2.25, plot: null },
  }
}

function spentSimulation(): Simulation {
  const sim = simulation()
  sim.beginCycle()
  sim.roll()
  sim.spendDie(0, 'safe')
  sim.clocks.advance('signal', 3)
  sim.resources.apply({ condition: -10, cred: -3 }, 'test')
  return sim
}

test('a save round-trips through storage unchanged', () => {
  const save = saveOf(spentSimulation())
  const storage = new MemoryStorage()
  assert(writeSave(save, storage), 'write succeeds')

  const loaded = readSave(storage)
  if (loaded === null) throw new Error('read did not return a save')
  assertEqual(JSON.stringify(loaded), JSON.stringify(save), 'values survive JSON')
  assertEqual(loaded.simulation.cycle.dice.length, 4, 'unspent dice are kept in order')
})

test('save parsing names an unsupported version, phase, die or colourless field', () => {
  const save = saveOf(spentSimulation())
  assertThrows(() => parseSave({ ...save, version: 2 }), 'save.version', 'future version')
  assertThrows(
    () => parseSave({ ...save, simulation: { ...save.simulation, cycle: { ...save.simulation.cycle, phase: 'noon' } } }),
    'save.simulation.cycle.phase',
    'unknown phase',
  )
  assertThrows(
    () => parseSave({ ...save, simulation: { ...save.simulation, cycle: { ...save.simulation.cycle, dice: [21] } } }),
    'save.simulation.cycle.dice[0]',
    'die above the table',
  )
  const { player: _missing, ...withoutPlayer } = save
  assertThrows(() => parseSave(withoutPlayer), 'save.player', 'missing player')
})

test('restoring reproduces resources, clocks, calendar and dice exactly', () => {
  const original = spentSimulation()
  const before = JSON.stringify(original.snapshot)

  const restored = simulation()
  restored.restore(stateOf(original))
  assertEqual(JSON.stringify(restored.snapshot), before, 'snapshot matches after restore')
  assertEqual(restored.cycle.phase, 'active', 'calendar phase')
  assertEqual(restored.pool.remaining, 4, 'dice remaining')
  assertEqual(restored.clocks.value('signal'), 3, 'clock value')
})

test('the authored shift stops at its cycle limit', () => {
  const sim = simulation()
  assertEqual(sim.maxCycles, 24, '24-cycle shift')
  sim.restore({
    ...stateOf(sim),
    cycle: { index: sim.maxCycles, phase: 'ended', poolSize: 0, dice: [] },
  })
  assertThrows(() => sim.beginCycle(), 'shift ends after 24 cycles', 'no cycle 25')
})
