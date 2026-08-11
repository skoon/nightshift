/**
 * Dialogue graph runtime. Owns conversation position, `once` consumption,
 * and effect application; emits the `dialogue:*` EventBus events. Reads run
 * state only through the injected `DialogueRunAccess` — never touches Sim
 * directly, and never imports render/ or ui/.
 */

import type { Effects, Requirement } from '../sim/types';
import type { EventBus } from '../core/EventBus';
import type { DialogueChoice, DialogueGraphDef, DialogueNode } from './DialogueSchema';

/** Narrow read/write interface onto run state. Implemented by whoever owns Sim. */
export interface DialogueRunAccess {
  test(req: Requirement): boolean;
  apply(fx: Effects): void;
}

interface GraphRuntimeState {
  readonly visitedOnceNodes: Set<string>;
  /** Keyed `${nodeId}#${choiceIndexInNode.choices}`. */
  readonly consumedOnceChoices: Set<string>;
}

interface RegisteredGraph {
  readonly def: DialogueGraphDef;
  readonly byId: ReadonlyMap<string, DialogueNode>;
}

export interface DialogueSnapshot {
  readonly openGraph: string | null;
  readonly currentNode: string | null;
  readonly graphs: Readonly<
    Record<string, { readonly visitedOnceNodes: readonly string[]; readonly consumedOnceChoices: readonly string[] }>
  >;
}

export class DialogueGraph {
  readonly #bus: EventBus;
  readonly #access: DialogueRunAccess;
  readonly #graphs = new Map<string, RegisteredGraph>();
  readonly #state = new Map<string, GraphRuntimeState>();

  #openGraph: string | null = null;
  #currentNode: string | null = null;

  constructor(bus: EventBus, access: DialogueRunAccess) {
    this.#bus = bus;
    this.#access = access;
  }

  /** Registers a (pre-validated) graph so `start()` can open it by id. */
  register(def: DialogueGraphDef): void {
    this.#graphs.set(def.id, { def, byId: new Map(def.nodes.map((n) => [n.id, n])) });
  }

  isOpen(): boolean {
    return this.#openGraph !== null;
  }

  start(graphId: string): void {
    const graph = this.#graphs.get(graphId);
    if (!graph) throw new Error(`DialogueGraph: unknown graph "${graphId}"`);
    this.#openGraph = graphId;
    this.#currentNode = graph.def.start;
    this.#enter(graph, graph.def.start);
    this.#bus.emit('dialogue:opened', { graph: graphId, node: graph.def.start });
    this.#bus.emit('dialogue:node', { graph: graphId, node: graph.def.start });
  }

  /** The node currently on display, with unavailable choices filtered out. */
  current(): DialogueNode {
    const { graph, node } = this.#requireCurrent();
    if (!node.choices) return node;
    const visible = this.#visibleChoices(graph, node);
    return { ...node, choices: visible.map((v) => v.choice) };
  }

  /** `index` refers to the filtered list returned by `current().choices`. */
  choose(index: number): void {
    const { graph, node } = this.#requireCurrent();
    if (!node.choices) throw new Error(`DialogueGraph: node "${node.id}" has no choices`);
    const visible = this.#visibleChoices(graph, node);
    const picked = visible[index];
    if (!picked) throw new Error(`DialogueGraph: choice index ${index} is not available`);

    const state = this.#stateFor(graph.def.id);
    if (picked.choice.once) {
      state.consumedOnceChoices.add(`${node.id}#${picked.originalIndex}`);
    }
    if (picked.choice.effects) this.#access.apply(picked.choice.effects);
    this.#goto(graph, picked.choice.to);
  }

  /** Auto-advance for nodes with no choices; closes the conversation on `end` nodes. */
  advance(): void {
    const { graph, node } = this.#requireCurrent();
    if (node.choices && node.choices.length > 0) {
      throw new Error(`DialogueGraph: node "${node.id}" requires a choice, not advance()`);
    }
    if (node.end) {
      this.#close(graph.def.id);
      return;
    }
    if (node.to === undefined) {
      throw new Error(`DialogueGraph: node "${node.id}" has nowhere to advance to`);
    }
    this.#goto(graph, node.to);
  }

  snapshot(): DialogueSnapshot {
    const graphs: Record<
      string,
      { visitedOnceNodes: string[]; consumedOnceChoices: string[] }
    > = {};
    for (const [id, s] of this.#state) {
      graphs[id] = {
        visitedOnceNodes: [...s.visitedOnceNodes],
        consumedOnceChoices: [...s.consumedOnceChoices],
      };
    }
    return { openGraph: this.#openGraph, currentNode: this.#currentNode, graphs };
  }

  restore(snap: DialogueSnapshot): void {
    this.#state.clear();
    for (const [id, s] of Object.entries(snap.graphs)) {
      this.#state.set(id, {
        visitedOnceNodes: new Set(s.visitedOnceNodes),
        consumedOnceChoices: new Set(s.consumedOnceChoices),
      });
    }
    this.#openGraph = snap.openGraph;
    this.#currentNode = snap.currentNode;
  }

  // --- internals -------------------------------------------------------

  #requireCurrent(): { graph: RegisteredGraph; node: DialogueNode } {
    if (this.#openGraph === null || this.#currentNode === null) {
      throw new Error('DialogueGraph: no conversation is open');
    }
    const graph = this.#graphs.get(this.#openGraph);
    if (!graph) throw new Error(`DialogueGraph: unknown graph "${this.#openGraph}"`);
    const node = graph.byId.get(this.#currentNode);
    if (!node) throw new Error(`DialogueGraph: unknown node "${this.#currentNode}"`);
    return { graph, node };
  }

  #visibleChoices(
    graph: RegisteredGraph,
    node: DialogueNode,
  ): { choice: DialogueChoice; originalIndex: number }[] {
    const state = this.#stateFor(graph.def.id);
    const out: { choice: DialogueChoice; originalIndex: number }[] = [];
    node.choices?.forEach((choice, i) => {
      if (choice.once && state.consumedOnceChoices.has(`${node.id}#${i}`)) return;
      if (choice.requires && !this.#access.test(choice.requires)) return;
      out.push({ choice, originalIndex: i });
    });
    return out;
  }

  #stateFor(graphId: string): GraphRuntimeState {
    let s = this.#state.get(graphId);
    if (!s) {
      s = { visitedOnceNodes: new Set(), consumedOnceChoices: new Set() };
      this.#state.set(graphId, s);
    }
    return s;
  }

  #goto(graph: RegisteredGraph, nodeId: string): void {
    this.#currentNode = nodeId;
    this.#enter(graph, nodeId);
    this.#bus.emit('dialogue:node', { graph: graph.def.id, node: nodeId });
  }

  /** Applies a node's entry effects exactly once per run for `once` nodes. */
  #enter(graph: RegisteredGraph, nodeId: string): void {
    const node = graph.byId.get(nodeId);
    if (!node) throw new Error(`DialogueGraph: unknown node "${nodeId}"`);
    const state = this.#stateFor(graph.def.id);
    if (node.once && state.visitedOnceNodes.has(node.id)) return;
    if (node.effects) this.#access.apply(node.effects);
    if (node.once) state.visitedOnceNodes.add(node.id);
  }

  #close(graphId: string): void {
    this.#openGraph = null;
    this.#currentNode = null;
    this.#bus.emit('dialogue:closed', { graph: graphId });
  }
}
