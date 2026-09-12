import type { Graph, DialogueNode, Choice } from './DialogueSchema.ts';
import type { Cycle } from '../sim/Cycle.ts';
import type { State } from '../sim/Types.ts';
import { meets } from '../sim/Drives.ts';
export class DialogueGraph {
    readonly graphs: Graph[];
    private sim: Cycle;
    constructor(graphs: Graph[], sim: Cycle) { this.graphs = graphs; this.sim = sim; }
    available(location: string, state: State): Graph | undefined { return this.graphs.filter(g => g.location === location && meets(state, g.requires, this.sim.balance) && !state.flags.includes(`done:${g.id}`)).at(-1); }
    current(state: State): {
        graph: Graph;
        node: DialogueNode;
        choices: {
            choice: Choice;
            index: number;
        }[];
    } | null { if (!state.dialogue)
        return null; const graph = this.graphs.find(g => g.id === state.dialogue!.graph); const node = graph?.nodes[state.dialogue.node]; if (!graph || !node)
        return null; return { graph, node, choices: node.choices.map((choice, index) => ({ choice, index })).filter(({ choice }) => meets(state, choice.requires, this.sim.balance) && (!choice.to || !graph.nodes[choice.to]?.once || !state.visitedNodes.includes(`${graph.id}:${choice.to}`))) }; }
    start(location: string): void { if (this.sim.snapshot.dialogue)
        return; const g = this.available(location, this.sim.snapshot); if (g)
        this.enter(g, 'start'); }
    private enter(graph: Graph, id: string): void { const node = graph.nodes[id]; if (node)
        this.sim.commands.emit({ type: 'dialogue', position: { graph: graph.id, node: id }, entry: { key: `${graph.id}:${id}`, once: node.once ?? false, effect: node.effects ? { ...node.effects, ending: false } : undefined } }); }
    choose(index: number): void { const current = this.current(this.sim.snapshot); const c = current?.choices.find(c => c.index === index); if (!current || !c)
        return; if (c.choice.to)
        this.enter(current.graph, c.choice.to);
    else {
        this.sim.commands.emit({ type: 'dialogue', position: null });
        if (current.node.effects?.ending)
            this.sim.commands.emit({ type: 'effect', effect: { ending: true } });
    } }
}
