/**
 * One save, one slot, one version.
 *
 * The save is authored like the content: every field is parsed and named on
 * failure, so a corrupted browser entry gives up quietly instead of putting a
 * half-restored run on screen. `version` is deliberately checked before the
 * rest so a future format can be rejected with a useful message.
 */

import type { DialogueSave } from '../narrative/DialogueGraph'
import type { CyclePhase } from '../sim/Cycle'
import type { ResourceState } from '../sim/Resources'
import type { SimulationState } from '../sim/Simulation'
import { asArray, asId, asNumber, asRecord, asString, fail } from '../sim/Validation'

export const SAVE_KEY = 'nightshift.save.v1'
export const SAVE_VERSION = 1

export interface PlayerSave {
  readonly x: number
  readonly z: number
  readonly plot: string | null
}

export interface SaveData {
  readonly version: 1
  readonly seed: number
  readonly savedAt: number
  readonly simulation: SimulationState
  readonly dialogue: DialogueSave
  readonly player: PlayerSave
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

const PHASES: readonly CyclePhase[] = ['idle', 'ready', 'active', 'ended']

function parseResources(raw: unknown, path: string): ResourceState {
  const record = asRecord(raw, path)
  return {
    condition: asNumber(record.condition, `${path}.condition`, { integer: true, min: 0, max: 999 }),
    energy: asNumber(record.energy, `${path}.energy`, { integer: true, min: 0, max: 99 }),
    cred: asNumber(record.cred, `${path}.cred`, { integer: true, min: 0, max: 99999 }),
  }
}

function parseStringList(raw: unknown, path: string): string[] {
  return asArray(raw, path).map((value, index) => asString(value, `${path}[${index}]`))
}

function nullableId(raw: unknown, path: string): string | null {
  return raw === null ? null : asId(raw, path)
}

function parseDialogue(raw: unknown): DialogueSave {
  const record = asRecord(raw, 'save.dialogue')
  return {
    graphId: nullableId(record.graphId, 'save.dialogue.graphId'),
    nodeId: nullableId(record.nodeId, 'save.dialogue.nodeId'),
    seen: parseStringList(record.seen, 'save.dialogue.seen'),
    flags: parseStringList(record.flags, 'save.dialogue.flags'),
    finished: parseStringList(record.finished, 'save.dialogue.finished'),
  }
}

function parseSimulation(raw: unknown): SimulationState {
  const record = asRecord(raw, 'save.simulation')
  const clocksRaw = asRecord(record.clocks, 'save.simulation.clocks')
  const clocks: Record<string, number> = {}
  for (const [id, value] of Object.entries(clocksRaw)) {
    const clockId = asId(id, `save.simulation.clocks.${id}`)
    clocks[clockId] = asNumber(value, `save.simulation.clocks.${id}`, { integer: true, min: 0, max: 12 })
  }

  const cycleRaw = asRecord(record.cycle, 'save.simulation.cycle')
  const phaseText = asString(cycleRaw.phase, 'save.simulation.cycle.phase')
  if (!(PHASES as readonly string[]).includes(phaseText)) {
    fail(`save.simulation.cycle.phase "${phaseText}" is not idle, ready, active or ended`)
  }
  const dice = asArray(cycleRaw.dice, 'save.simulation.cycle.dice').map((value, index) =>
    asNumber(value, `save.simulation.cycle.dice[${index}]`, { integer: true, min: 1, max: 20 }),
  )

  return {
    resources: parseResources(record.resources, 'save.simulation.resources'),
    clocks,
    cycle: {
      index: asNumber(cycleRaw.index, 'save.simulation.cycle.index', { integer: true, min: 0, max: 99 }),
      phase: phaseText as CyclePhase,
      poolSize: asNumber(cycleRaw.poolSize, 'save.simulation.cycle.poolSize', { integer: true, min: 0, max: 12 }),
      dice,
    },
  }
}

export function parseSave(raw: unknown): SaveData {
  const record = asRecord(raw, 'save')
  const version = asNumber(record.version, 'save.version', { integer: true, min: 1 })
  if (version !== SAVE_VERSION) {
    fail(`save.version ${version} is not supported (expected ${SAVE_VERSION})`)
  }

  const playerRaw = asRecord(record.player, 'save.player')
  return {
    version: SAVE_VERSION,
    seed: asNumber(record.seed, 'save.seed', { integer: true, min: 0, max: 2_147_483_647 }),
    savedAt: asNumber(record.savedAt, 'save.savedAt', { integer: true, min: 0 }),
    simulation: parseSimulation(record.simulation),
    dialogue: parseDialogue(record.dialogue),
    player: {
      x: asNumber(playerRaw.x, 'save.player.x', { min: -1_000_000, max: 1_000_000 }),
      z: asNumber(playerRaw.z, 'save.player.z', { min: -1_000_000, max: 1_000_000 }),
      plot: nullableId(playerRaw.plot, 'save.player.plot'),
    },
  }
}

/** Returns null for a missing or unreadable save; it never throws at the player. */
export function readSave(storage: StorageLike = window.localStorage): SaveData | null {
  let raw: string | null
  try {
    raw = storage.getItem(SAVE_KEY)
  } catch {
    return null
  }
  if (raw === null) return null

  try {
    return parseSave(JSON.parse(raw) as unknown)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    console.warn(`[NIGHTSHIFT] ignoring unreadable save: ${detail}`)
    return null
  }
}

export function writeSave(save: SaveData, storage: StorageLike = window.localStorage): boolean {
  try {
    storage.setItem(SAVE_KEY, JSON.stringify(save))
    return true
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    console.warn(`[NIGHTSHIFT] could not save: ${detail}`)
    return false
  }
}

export function hasSave(storage: StorageLike = window.localStorage): boolean {
  try {
    return storage.getItem(SAVE_KEY) !== null
  } catch {
    return false
  }
}
