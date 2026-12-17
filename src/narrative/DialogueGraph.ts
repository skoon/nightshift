// Runs one authored dialogue graph. It reads the sim through a snapshot getter and changes it only
// by emitting cmd:applyEffects, so it stays headless (tests/arch/boundaries.test.ts). Its whole
// position is DialogueState, which a save stores and resume() restores without replaying effects.
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { describe as describeCondition, evaluate } from '../sim/Conditions';
import type { Labels, SimSnapshot } from '../sim/types';
import { START, type Choice, type DialogueGraph, type DialogueNode } from './DialogueSchema';

export interface DialogueState {
  graph: string;
  node: string;
  visited: string[];
  taken: string[];
}

export interface DialogueMemory {
  visited: string[];
  taken: string[];
}

export interface ViewChoice {
  text: string;
  enabled: boolean;
  lockedReason: string | null;
}

export interface ViewNode {
  speaker: string;
  text: string;
  portrait: string | null;
  choices: ViewChoice[];
  /** True when the next step is a plain continue (a route, or a route fallback with no open choice). */
  continues: boolean;
  end: boolean;
}

const MAX_REDIRECTS = 32;

export class DialogueRunner {
  private current = START;
  private visited = new Set<string>();
  private taken = new Set<string>();
  private done = false;

  constructor(
    private readonly graph: DialogueGraph,
    private readonly bus: EventBus<GameEvents>,
    private readonly snapshot: () => SimSnapshot,
    private readonly labels: Labels,
    memory?: DialogueMemory,
  ) {
    if (memory) {
      this.visited = new Set(memory.visited);
      this.taken = new Set(memory.taken);
    }
  }

  /** What this graph remembers between conversations: visited once-nodes and taken once-choices. */
  memory(): DialogueMemory {
    const { visited, taken } = this.state();
    return { visited, taken };
  }

  static resume(graph: DialogueGraph, s: DialogueState, bus: EventBus<GameEvents>, snapshot: () => SimSnapshot, labels: Labels): DialogueRunner {
    if (s.graph !== graph.id) throw new Error(`DialogueRunner.resume: state is for graph "${s.graph}", not "${graph.id}"`);
    if (!graph.nodes[s.node]) throw new Error(`DialogueRunner.resume: graph "${graph.id}" has no node "${s.node}"`);
    const r = new DialogueRunner(graph, bus, snapshot, labels);
    r.current = s.node;
    r.visited = new Set(s.visited);
    r.taken = new Set(s.taken);
    return r;
  }

  get finished(): boolean {
    return this.done;
  }

  start(): void {
    this.enter(START);
  }

  state(): DialogueState {
    return { graph: this.graph.id, node: this.current, visited: [...this.visited].sort(), taken: [...this.taken].sort() };
  }

  private nodeDef(id: string): DialogueNode {
    const n = this.graph.nodes[id];
    if (!n) throw new Error(`DialogueRunner: graph "${this.graph.id}" has no node "${id}"`);
    return n;
  }

  /** Choices the player can see, paired with their index in the node's authored list. */
  private visible(): { c: Choice; i: number; enabled: boolean }[] {
    const s = this.snapshot();
    return (this.nodeDef(this.current).choices ?? []).flatMap((c, i) => {
      if (c.once && this.taken.has(`${this.current}#${i}`)) return [];
      const met = c.requires === undefined || evaluate(c.requires, s);
      if (!met && c.hiddenUntilMet) return [];
      return [{ c, i, enabled: met }];
    });
  }

  node(): ViewNode {
    const n = this.nodeDef(this.current);
    const visible = this.visible();
    const openChoice = visible.some((v) => v.enabled);
    return {
      speaker: n.speaker,
      text: n.text,
      portrait: n.portrait ?? null,
      choices: visible.map(({ c, enabled }) => ({
        text: c.text,
        enabled,
        lockedReason: enabled || !c.requires ? null : `needs ${describeCondition(c.requires, this.labels)}`,
      })),
      continues: n.route !== undefined && !openChoice,
      end: n.end === true && !openChoice && n.route === undefined,
    };
  }

  choose(index: number): void {
    const v = this.visible()[index];
    if (!v) throw new Error(`DialogueRunner: no choice ${index} at "${this.current}"`);
    if (!v.enabled) throw new Error(`DialogueRunner: choice ${index} at "${this.current}" is locked`);
    if (v.c.once) this.taken.add(`${this.current}#${v.i}`);
    this.enter(v.c.to);
  }

  /** Continue past a route node, or close an end node. */
  advance(): void {
    const view = this.node();
    if (view.end) {
      this.done = true;
      return;
    }
    if (!view.continues) throw new Error(`DialogueRunner: "${this.current}" waits for the player to choose`);
    const s = this.snapshot();
    const branch = (this.nodeDef(this.current).route ?? []).find((r) => r.if === undefined || evaluate(r.if, s));
    if (!branch) throw new Error(`DialogueRunner: no route branch passes at "${this.current}"`);
    this.enter(branch.to);
  }

  private enter(id: string): void {
    let target = id;
    for (let i = 0; ; i++) {
      if (i > MAX_REDIRECTS) throw new Error(`DialogueRunner: once/else loop at "${id}" in "${this.graph.id}"`);
      const n = this.nodeDef(target);
      if (!(n.once && this.visited.has(target))) break;
      if (n.else === undefined) throw new Error(`DialogueRunner: once node "${target}" has no else`);
      target = n.else;
    }
    this.current = target;
    this.visited.add(target);
    const n = this.nodeDef(target);
    if (n.onEnter) this.bus.emit('cmd:applyEffects', { effects: n.onEnter, source: `dialogue:${this.graph.id}:${target}` });
    this.bus.emit('ui:dialogueNode', { graph: this.graph.id, node: target });
  }
}
