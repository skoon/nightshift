/**
 * Dialogue content schema.
 *
 * Story lives in `content/district-01/dialogue/*.json` and is discovered with a
 * glob, so adding or rewriting a thread never touches TypeScript. Everything is
 * validated here with the failing path in the message; the graph runtime only
 * ever sees data that already tiles correctly (every `to` resolves, every node
 * has a way out, ids are unique).
 */

import { isPortraitId, type PortraitId } from '../content/art/portraits'
import { asArray, asId, asNumber, asRecord, asString, fail } from '../sim/Validation'

export interface DialogueRequires {
  readonly clock?: { readonly id: string; readonly min: number }
  readonly cred?: number
  readonly condition?: number
  readonly drive?: string
  readonly seen?: string
  readonly notSeen?: string
}

export interface DialogueEffect {
  readonly cred?: number
  readonly energy?: number
  readonly condition?: number
  readonly clock?: { readonly id: string; readonly amount: number }
  readonly flag?: string
  readonly end?: boolean
}

export interface DialogueChoice {
  readonly text: string
  readonly to: string
  readonly requires: DialogueRequires | null
  readonly effects: DialogueEffect | null
}

export interface DialogueNode {
  readonly id: string
  readonly speaker: string
  /** Validated on parse, so the view never has to guess who is speaking. */
  readonly portrait: PortraitId
  readonly text: string
  /** Marks this node seen on entry so later choices can check `seen` / `notSeen`. */
  readonly once: boolean
  readonly effects: DialogueEffect | null
  readonly to: string | null
  readonly choices: readonly DialogueChoice[]
}

export interface DialogueGraph {
  readonly id: string
  readonly title: string
  readonly speaker: string
  readonly portrait: PortraitId
  readonly location: string
  readonly requires: DialogueRequires | null
  readonly start: string
  readonly nodes: ReadonlyMap<string, DialogueNode>
}

export interface DialogueFile {
  readonly version: number
  readonly graphs: readonly DialogueGraph[]
}

function parseRequires(raw: unknown, path: string): DialogueRequires | null {
  if (raw === null || raw === undefined) return null
  const record = asRecord(raw, path)
  const clockRaw = record.clock === undefined ? undefined : asRecord(record.clock, `${path}.clock`)
  const clock =
    clockRaw === undefined
      ? undefined
      : {
          id: asId(clockRaw.id, `${path}.clock.id`),
          min: asNumber(clockRaw.min, `${path}.clock.min`, { integer: true, min: 1, max: 12 }),
        }
  return {
    clock,
    cred: record.cred === undefined ? undefined : asNumber(record.cred, `${path}.cred`, { integer: true, min: 0, max: 999 }),
    condition:
      record.condition === undefined
        ? undefined
        : asNumber(record.condition, `${path}.condition`, { integer: true, min: 0, max: 100 }),
    drive: record.drive === undefined ? undefined : asId(record.drive, `${path}.drive`),
    seen: record.seen === undefined ? undefined : asId(record.seen, `${path}.seen`),
    notSeen: record.notSeen === undefined ? undefined : asId(record.notSeen, `${path}.notSeen`),
  }
}

function parseEffect(raw: unknown, path: string): DialogueEffect | null {
  if (raw === null || raw === undefined) return null
  const record = asRecord(raw, path)
  let clock: { id: string; amount: number } | undefined
  if (record.clock !== undefined) {
    const text = asString(record.clock, `${path}.clock`, /^[a-z0-9]+(?:-[a-z0-9]+)*:[+-][0-9]+$/)
    const [id, amount] = text.split(':')
    if (id === undefined || amount === undefined) fail(`${path}.clock must look like "clock-id:+1"`)
    const value = Number.parseInt(amount, 10)
    if (!Number.isInteger(value) || value === 0) fail(`${path}.clock must move a clock by a non-zero amount`)
    clock = { id, amount: value }
  }
  return {
    cred: record.cred === undefined ? undefined : asNumber(record.cred, `${path}.cred`, { integer: true, min: -50, max: 50 }),
    energy:
      record.energy === undefined ? undefined : asNumber(record.energy, `${path}.energy`, { integer: true, min: -10, max: 10 }),
    condition:
      record.condition === undefined
        ? undefined
        : asNumber(record.condition, `${path}.condition`, { integer: true, min: -20, max: 20 }),
    clock,
    flag: record.flag === undefined ? undefined : asId(record.flag, `${path}.flag`),
    end: record.end === undefined ? undefined : record.end === true,
  }
}

function parseChoice(raw: unknown, path: string, nodeIds: ReadonlySet<string>): DialogueChoice {
  const record = asRecord(raw, path)
  const to = asId(record.to, `${path}.to`)
  if (!nodeIds.has(to)) fail(`${path}.to "${to}" is not a node in this graph`)
  return {
    text: asString(record.text, `${path}.text`),
    to,
    requires: parseRequires(record.requires, `${path}.requires`),
    effects: parseEffect(record.effects, `${path}.effects`),
  }
}

export function parseDialogueFile(raw: unknown, path: string): DialogueFile {
  const root = asRecord(raw, path)
  const version = asNumber(root.version, `${path}.version`, { integer: true, min: 1 })
  if (version !== 1) fail(`${path}.version ${version} is not supported (expected 1)`)

  const graphs = asArray(root.graphs, `${path}.graphs`).map((entry, index): DialogueGraph => {
    const graphPath = `${path}.graphs[${index}]`
    const graph = asRecord(entry, graphPath)
    const nodesRaw = asRecord(graph.nodes, `${graphPath}.nodes`)
    const nodeIds = new Set(Object.keys(nodesRaw))
    if (nodeIds.size === 0) fail(`${graphPath}.nodes is empty`)

    const start = asId(graph.start, `${graphPath}.start`)
    if (!nodeIds.has(start)) fail(`${graphPath}.start "${start}" is not a node`)

    const speaker = asString(graph.speaker, `${graphPath}.speaker`)
    const portrait = graph.portrait === undefined ? speaker : asString(graph.portrait, `${graphPath}.portrait`)
    // A portrait that does not exist is a content bug, not a reason to draw
    // whoever spoke last: reject it here, where the path names the mistake.
    if (!isPortraitId(portrait)) {
      fail(`${graphPath}.portrait "${portrait}" is not a portrait id (see content/art/portraits.ts)`)
    }

    const nodes = new Map<string, DialogueNode>()
    for (const [nodeId, nodeRaw] of Object.entries(nodesRaw)) {
      const nodePath = `${graphPath}.nodes.${nodeId}`
      asId(nodeId, nodePath)
      const node = asRecord(nodeRaw, nodePath)
      const choicesRaw = node.choices === undefined ? [] : asArray(node.choices, `${nodePath}.choices`)
      const choices = choicesRaw.map((choice, choiceIndex) =>
        parseChoice(choice, `${nodePath}.choices[${choiceIndex}]`, nodeIds),
      )

      const to = node.to === undefined ? null : asId(node.to, `${nodePath}.to`)
      if (to !== null && !nodeIds.has(to)) fail(`${nodePath}.to "${to}" is not a node in this graph`)
      if (choices.length === 0 && to === null && node.effects === undefined) {
        // A dead-end with no effect is almost always a forgotten `to`.
        fail(`${nodePath} has no choices, no "to" and no effects, so it can never continue`)
      }
      if (choices.length > 0 && !choices.some((choice) => choice.requires === null)) {
        fail(`${nodePath} has no unconditional choice; a player could be left with nothing to pick`)
      }

      const nodePortrait =
        node.portrait === undefined ? portrait : asString(node.portrait, `${nodePath}.portrait`)
      if (!isPortraitId(nodePortrait)) {
        fail(`${nodePath}.portrait "${nodePortrait}" is not a portrait id (see content/art/portraits.ts)`)
      }

      nodes.set(nodeId, {
        id: nodeId,
        speaker: node.speaker === undefined ? speaker : asString(node.speaker, `${nodePath}.speaker`),
        portrait: nodePortrait,
        text: asString(node.text, `${nodePath}.text`),
        once: node.once === true,
        effects: parseEffect(node.effects, `${nodePath}.effects`),
        to,
        choices,
      })
    }

    return {
      id: asId(graph.id, `${graphPath}.id`),
      title: asString(graph.title, `${graphPath}.title`),
      speaker,
      portrait,
      location: asId(graph.location, `${graphPath}.location`),
      requires: parseRequires(graph.requires, `${graphPath}.requires`),
      start,
      nodes,
    }
  })

  const ids = new Set<string>()
  for (const graph of graphs) {
    if (ids.has(graph.id)) fail(`${path} defines graph "${graph.id}" twice`)
    ids.add(graph.id)
  }

  return { version, graphs }
}
