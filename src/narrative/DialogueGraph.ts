/**
 * Dialogue runtime.
 *
 * A session walks one graph. The director owns what survives between
 * conversations — seen nodes, flags, finished graphs — so a save is a node id
 * and three string lists, and restoring it puts the player exactly where they
 * were without re-firing entry effects.
 */

import type { EventBus, GameEvents } from '../core/EventBus'
import type { Clocks } from '../sim/Clocks'
import type { Drives } from '../sim/Drives'
import type { Resources } from '../sim/Resources'
import { fail } from '../sim/Validation'
import type { DialogueChoice, DialogueEffect, DialogueGraph, DialogueNode, DialogueRequires } from './DialogueSchema'

export interface ChoiceView {
  readonly index: number
  readonly text: string
  readonly available: boolean
  /** Why the option is closed, empty when it is open. */
  readonly reason: string
  /** What the option asks of the player, empty when it asks nothing. */
  readonly cost: string
}

export interface DialogueSave {
  readonly graphId: string | null
  readonly nodeId: string | null
  readonly seen: readonly string[]
  readonly flags: readonly string[]
  readonly finished: readonly string[]
}

interface RequirementContext {
  readonly resources: Resources
  readonly clocks: Clocks
  readonly drives: Drives
  readonly seen: ReadonlySet<string>
}

interface Check {
  readonly ok: boolean
  readonly reason: string
}

const OK: Check = { ok: true, reason: '' }

function seenKey(graphId: string, nodeId: string): string {
  return `${graphId}/${nodeId}`
}

/**
 * A requirement read once, in both the voice that refuses it and the voice that
 * prices it. The dossier shows `asks 4 Cred` on an open row and
 * `locked · needs 4 Cred` on a shut one; those are the same sentence, so they
 * are built from the same clause.
 */
interface RequirementClause {
  /** What it asks for: `4 Cred`, `Night 3/6`, `the clinic run`. */
  readonly asks: string
  /** The refusal, used when the clause is not met. */
  readonly reason: string
  readonly met: boolean
}

function requirementClauses(
  graphId: string,
  requires: DialogueRequires | null,
  context: RequirementContext,
): RequirementClause[] {
  if (requires === null) return []
  const clauses: RequirementClause[] = []

  if (requires.cred !== undefined) {
    clauses.push({
      asks: `${requires.cred} Cred`,
      reason: `needs ${requires.cred} Cred`,
      met: context.resources.cred >= requires.cred,
    })
  }
  if (requires.condition !== undefined) {
    clauses.push({
      asks: `Condition ${requires.condition}`,
      reason: `needs ${requires.condition} Condition`,
      met: context.resources.condition >= requires.condition,
    })
  }
  if (requires.clock !== undefined) {
    const clock = context.clocks.view(requires.clock.id)
    const label = `${clock.label} ${requires.clock.min}/${clock.segments}`
    clauses.push({
      asks: label,
      reason: `needs ${label}`,
      met: context.clocks.value(requires.clock.id) >= requires.clock.min,
    })
  }
  if (requires.drive !== undefined) {
    const drive = context.drives.list().find((entry) => entry.id === requires.drive)
    if (drive === undefined) fail(`dialogue requirement names unknown drive "${requires.drive}"`)
    clauses.push({ asks: drive.title, reason: `needs ${drive.title}`, met: drive.complete })
  }
  if (requires.seen !== undefined) {
    const key = seenKey(graphId, requires.seen)
    clauses.push({ asks: 'an earlier scene', reason: 'you have not been there yet', met: context.seen.has(key) })
  }
  if (requires.notSeen !== undefined) {
    const key = seenKey(graphId, requires.notSeen)
    clauses.push({ asks: 'before that', reason: 'that moment has passed', met: !context.seen.has(key) })
  }

  return clauses
}

function verdict(clauses: readonly RequirementClause[]): Check {
  const unmet = clauses.find((clause) => !clause.met)
  return unmet === undefined ? OK : { ok: false, reason: unmet.reason }
}

export function checkRequires(graphId: string, requires: DialogueRequires | null, context: RequirementContext): Check {
  return verdict(requirementClauses(graphId, requires, context))
}

export class DialogueSession {
  private nodeId: string
  private done = false

  constructor(
    private readonly bus: EventBus<GameEvents>,
    readonly graph: DialogueGraph,
    private readonly resources: Resources,
    private readonly clocks: Clocks,
    private readonly drives: Drives,
    private readonly seen: Set<string>,
    private readonly flags: Set<string>,
    private readonly markEntry = true,
    startNodeId?: string,
  ) {
    this.nodeId = startNodeId ?? graph.start
    const node = this.node()
    if (this.markEntry) {
      if (node.once) this.seen.add(seenKey(graph.id, node.id))
      this.apply(node.effects)
    }
    if (!graph.nodes.has(this.nodeId)) fail(`dialogue "${graph.id}" has no node "${this.nodeId}"`)
    this.bus.emit('dialogue:node', {
      graphId: graph.id,
      nodeId: node.id,
      speaker: node.speaker,
      portrait: node.portrait,
      text: node.text,
    })
    if (this.markEntry && node.effects?.end === true) this.finish()
  }

  get isEnded(): boolean {
    return this.done
  }

  get currentNodeId(): string {
    return this.nodeId
  }

  node(): DialogueNode {
    const node = this.graph.nodes.get(this.nodeId)
    if (node === undefined) fail(`dialogue "${this.graph.id}" lost node "${this.nodeId}"`)
    return node
  }

  choices(): ChoiceView[] {
    const context = this.context()
    return this.node().choices.map((choice, index) => {
      const clauses = requirementClauses(this.graph.id, choice.requires, context)
      const check = verdict(clauses)
      return {
        index,
        text: choice.text,
        available: check.ok,
        reason: check.reason,
        cost: clauses.map((clause) => clause.asks).join(' \u00b7 '),
      }
    })
  }

  /** Picks a choice by its index in the node, not by its position among enabled rows. */
  choose(index: number): void {
    if (this.done) fail(`dialogue "${this.graph.id}" has already ended`)
    const choice: DialogueChoice | undefined = this.node().choices[index]
    if (choice === undefined) fail(`dialogue "${this.graph.id}" node "${this.nodeId}" has no choice ${index}`)
    const check = this.check(choice.requires)
    if (!check.ok) fail(`choice "${choice.text}" is unavailable (${check.reason})`)

    this.apply(choice.effects)
    this.nodeId = choice.to
    this.enterNode()
  }

  /** Continues a node with no choices. Ends the conversation when there is nowhere to go. */
  advance(): void {
    if (this.done) fail(`dialogue "${this.graph.id}" has already ended`)
    const node = this.node()
    if (node.choices.length > 0) fail(`dialogue "${this.graph.id}" node "${this.nodeId}" needs a choice`)
    if (node.to === null) {
      this.finish()
      return
    }
    this.nodeId = node.to
    this.enterNode()
  }

  private enterNode(): void {
    const node = this.node()
    if (node.once) this.seen.add(seenKey(this.graph.id, node.id))
    this.apply(node.effects)
    this.bus.emit('dialogue:node', {
      graphId: this.graph.id,
      nodeId: node.id,
      speaker: node.speaker,
      portrait: node.portrait,
      text: node.text,
    })
    if (node.effects?.end === true) this.finish()
  }

  private apply(effect: DialogueEffect | null): void {
    if (effect === null) return
    this.resources.apply(
      { cred: effect.cred, energy: effect.energy, condition: effect.condition },
      `dialogue:${this.graph.id}`,
    )
    if (effect.clock !== undefined) this.clocks.advance(effect.clock.id, effect.clock.amount)
    if (effect.flag !== undefined) this.flags.add(effect.flag)
    if (effect.end === true) this.finish()
  }

  private finish(): void {
    if (this.done) return
    this.done = true
    this.bus.emit('dialogue:end', { graphId: this.graph.id })
  }

  private context(): RequirementContext {
    return { resources: this.resources, clocks: this.clocks, drives: this.drives, seen: this.seen }
  }

  private check(requires: DialogueRequires | null): Check {
    return checkRequires(this.graph.id, requires, this.context())
  }
}

export class DialogueDirector {
  private readonly graphs = new Map<string, DialogueGraph>()
  private readonly seen = new Set<string>()
  private readonly flags = new Set<string>()
  private readonly finished = new Set<string>()
  private session: DialogueSession | null = null

  constructor(
    private readonly bus: EventBus<GameEvents>,
    private readonly resources: Resources,
    private readonly clocks: Clocks,
    private readonly drives: Drives,
    graphs: readonly DialogueGraph[],
    locationIds: ReadonlySet<string>,
  ) {
    for (const graph of graphs) {
      if (this.graphs.has(graph.id)) fail(`dialogue "${graph.id}" is defined twice`)
      if (!locationIds.has(graph.location)) fail(`dialogue "${graph.id}" plays at unknown location "${graph.location}"`)
      for (const node of graph.nodes.values()) {
        for (const effect of [node.effects, ...node.choices.map((choice) => choice.effects)]) {
          if (effect?.clock !== undefined && !this.clocks.has(effect.clock.id)) {
            fail(`dialogue "${graph.id}" node "${node.id}" pays into unknown clock "${effect.clock.id}"`)
          }
        }
        for (const choice of node.choices) {
          if (choice.requires?.clock !== undefined && !this.clocks.has(choice.requires.clock.id)) {
            fail(`dialogue "${graph.id}" choice "${choice.text}" needs unknown clock "${choice.requires.clock.id}"`)
          }
          const driveId = choice.requires?.drive
          if (driveId !== undefined && !this.drives.list().some((drive) => drive.id === driveId)) {
            fail(`dialogue "${graph.id}" choice "${choice.text}" needs unknown drive "${driveId}"`)
          }
        }
      }
      this.graphs.set(graph.id, graph)
    }
    this.bus.on('dialogue:end', ({ graphId }) => {
      this.finished.add(graphId)
    })
  }

  /** The first graph at this location whose requirements are met and which has not finished. */
  availableAt(locationId: string): DialogueGraph | null {
    for (const graph of this.graphs.values()) {
      if (graph.location !== locationId) continue
      if (this.finished.has(graph.id)) continue
      if (!checkRequires(graph.id, graph.requires, this.context()).ok) continue
      return graph
    }
    return null
  }

  get active(): DialogueSession | null {
    return this.session
  }

  start(graphId: string): DialogueSession {
    if (this.session !== null) fail('a dialogue is already open')
    const graph = this.graphs.get(graphId)
    if (graph === undefined) fail(`unknown dialogue "${graphId}"`)
    const check = checkRequires(graph.id, graph.requires, this.context())
    if (!check.ok) fail(`dialogue "${graphId}" is unavailable (${check.reason})`)

    this.bus.emit('dialogue:start', { graphId: graph.id, title: graph.title })
    this.session = new DialogueSession(
      this.bus,
      graph,
      this.resources,
      this.clocks,
      this.drives,
      this.seen,
      this.flags,
    )
    return this.session
  }

  close(): void {
    this.session = null
  }

  hasFlag(flag: string): boolean {
    return this.flags.has(flag)
  }

  save(): DialogueSave {
    return {
      graphId: this.session === null ? null : this.session.graph.id,
      nodeId: this.session === null ? null : this.session.currentNodeId,
      seen: [...this.seen],
      flags: [...this.flags],
      finished: [...this.finished],
    }
  }

  /**
   * Restores exactly where the player was. Entry effects are *not* re-applied:
   * the save happened after they were paid.
   */
  restore(save: DialogueSave): void {
    this.seen.clear()
    for (const key of save.seen) this.seen.add(key)
    this.flags.clear()
    for (const flag of save.flags) this.flags.add(flag)
    this.finished.clear()
    for (const id of save.finished) this.finished.add(id)
    this.session = null
    if (save.graphId === null || save.nodeId === null) return

    const graph = this.graphs.get(save.graphId)
    if (graph === undefined) fail(`cannot restore unknown dialogue "${save.graphId}"`)
    if (!graph.nodes.has(save.nodeId)) fail(`cannot restore "${save.graphId}": no node "${save.nodeId}"`)
    this.session = new DialogueSession(
      this.bus,
      graph,
      this.resources,
      this.clocks,
      this.drives,
      this.seen,
      this.flags,
      false,
      save.nodeId,
    )
  }

  private context(): RequirementContext {
    return { resources: this.resources, clocks: this.clocks, drives: this.drives, seen: this.seen }
  }
}
