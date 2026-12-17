import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { DialogueRunner } from '../../src/narrative/DialogueGraph';
import type { DialogueGraph } from '../../src/narrative/DialogueSchema';
import type { Labels, SimSnapshot } from '../../src/sim/types';

const graph: DialogueGraph = {
  id: 'kudo',
  nodes: {
    start: {
      speaker: 'kudo',
      text: "You're the one been sleeping behind the vents.",
      onEnter: { flags: ['met-kudo'] },
      choices: [
        { text: 'I need work.', to: 'work' },
        { text: 'Trust me.', to: 'trusted', requires: { clock: 'kudo-trust', min: 2 } },
        { text: '(Slide the cred over.)', to: 'paid', requires: { resource: 'cred', min: 50 }, hiddenUntilMet: true },
        { text: 'Ask about the pylon.', to: 'pylon', once: true },
      ],
    },
    work: { speaker: 'kudo', text: 'Dishes.', once: true, else: 'work-again', onEnter: { cred: 1 }, route: [{ if: { flag: 'met-ide' }, to: 'ide-aside' }, { to: 'start' }] },
    'work-again': { speaker: 'kudo', text: 'Still dishes.', end: true },
    'ide-aside': { speaker: 'kudo', text: 'Ide sent you?', end: true },
    trusted: { speaker: 'kudo', text: 'Fine.', end: true },
    paid: { speaker: 'kudo', text: 'Huh.', end: true },
    pylon: { speaker: 'narrator', text: 'The pylon hums.', route: [{ to: 'start' }] },
  },
};

const labels: Labels = { clock: () => "Kudo's trust", drive: (d) => d, flag: (f) => f };

function setup(over: Partial<SimSnapshot> = {}): { bus: EventBus<GameEvents>; applied: GameEvents['cmd:applyEffects'][]; snap: SimSnapshot; nodes: string[] } {
  const bus = new EventBus<GameEvents>();
  const applied: GameEvents['cmd:applyEffects'][] = [];
  const nodes: string[] = [];
  const snap: SimSnapshot = {
    cycle: 1,
    hour: 20,
    phase: 'shift',
    resources: { condition: 60, energy: 2, cred: 5 },
    dice: [],
    clocks: { 'kudo-trust': { value: 0, segments: 6, filled: false, hidden: false } },
    drives: {},
    flags: [],
    slotUses: {},
    runEnded: null,
    ...over,
  };
  bus.on('cmd:applyEffects', (p) => {
    applied.push(p);
    snap.flags = [...new Set([...snap.flags, ...(p.effects.flags ?? [])])];
  });
  bus.on('ui:dialogueNode', (p) => nodes.push(p.node));
  return { bus, applied, snap, nodes };
}

describe('DialogueRunner', () => {
  it('applies onEnter once per entry and announces each node', () => {
    const { bus, applied, snap, nodes } = setup();
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    expect(applied).toEqual([{ effects: { flags: ['met-kudo'] }, source: 'dialogue:kudo:start' }]);
    expect(nodes).toEqual(['start']);
    expect(r.node().text).toBe("You're the one been sleeping behind the vents.");
  });

  it('lists locked choices with a reason and omits hiddenUntilMet ones', () => {
    const { bus, snap } = setup();
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    expect(r.node().choices).toEqual([
      { text: 'I need work.', enabled: true, lockedReason: null },
      { text: 'Trust me.', enabled: false, lockedReason: "needs Kudo's trust 2+" },
      { text: 'Ask about the pylon.', enabled: true, lockedReason: null },
    ]);
  });

  it('shows a hiddenUntilMet choice once its condition holds', () => {
    const { bus, snap } = setup({ resources: { condition: 60, energy: 2, cred: 50 } });
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    expect(r.node().choices.map((c) => c.text)).toContain('(Slide the cred over.)');
  });

  it('throws when choosing a locked or missing choice', () => {
    const { bus, snap } = setup();
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    expect(() => r.choose(1)).toThrow(/locked/);
    expect(() => r.choose(7)).toThrow(/no choice/);
  });

  it('follows the first passing route branch on continue', () => {
    const { bus, snap } = setup();
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    r.choose(0);
    expect(r.state().node).toBe('work');
    expect(r.node().continues).toBe(true);
    snap.flags.push('met-ide');
    r.advance();
    expect(r.state().node).toBe('ide-aside');
    expect(r.node().end).toBe(true);
  });

  it('redirects a visited once node to its else node', () => {
    const { bus, snap, applied } = setup();
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    r.choose(0);
    r.advance(); // back to start (no met-ide)
    expect(r.state().node).toBe('start');
    r.choose(0);
    expect(r.state().node).toBe('work-again');
    expect(applied.filter((a) => a.source === 'dialogue:kudo:work')).toHaveLength(1);
  });

  it('hides a once choice after it is taken', () => {
    const { bus, snap } = setup();
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    r.choose(2); // pylon
    r.advance();
    expect(r.node().choices.map((c) => c.text)).not.toContain('Ask about the pylon.');
  });

  it('resume lands on the exact node without re-applying onEnter', () => {
    const { bus, snap, applied } = setup();
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    r.choose(2);
    const saved = JSON.parse(JSON.stringify(r.state()));
    const n = applied.length;
    const back = DialogueRunner.resume(graph, saved, bus, () => snap, labels);
    expect(back.state()).toEqual(r.state());
    expect(back.node()).toEqual(r.node());
    expect(applied).toHaveLength(n);
  });

  it('rejects resuming into a graph that lacks the node', () => {
    const { bus, snap } = setup();
    expect(() => DialogueRunner.resume(graph, { graph: 'kudo', node: 'gone', visited: [], taken: [] }, bus, () => snap, labels)).toThrow(/gone/);
    expect(() => DialogueRunner.resume(graph, { graph: 'other', node: 'start', visited: [], taken: [] }, bus, () => snap, labels)).toThrow(/other/);
  });

  it('advance on an end node finishes the conversation, and advance on a choice node throws', () => {
    const { bus, snap } = setup();
    const r = new DialogueRunner(graph, bus, () => snap, labels);
    r.start();
    expect(() => r.advance()).toThrow(/choose/);
    r.choose(0);
    r.advance();
    r.choose(0);
    expect(r.node().end).toBe(true);
    r.advance();
    expect(r.finished).toBe(true);
  });

  it('falls back to the route when a node has choices but none are enabled', () => {
    const g: DialogueGraph = {
      id: 'g',
      nodes: {
        start: { speaker: 'kudo', text: 'x', choices: [{ text: 'locked', to: 'b', requires: { flag: 'nope' } }], route: [{ to: 'b' }] },
        b: { speaker: 'kudo', text: 'y', end: true },
      },
    };
    const { bus, snap } = setup();
    const r = new DialogueRunner(g, bus, () => snap, labels);
    r.start();
    expect(r.node().continues).toBe(true);
    r.advance();
    expect(r.state().node).toBe('b');
  });

  it('remembers once nodes and once choices across conversations through memory()', () => {
    const { bus, snap, applied } = setup();
    const first = new DialogueRunner(graph, bus, () => snap, labels);
    first.start();
    first.choose(0); // work (once)
    const mem = first.memory();
    const second = new DialogueRunner(graph, bus, () => snap, labels, mem);
    second.start();
    second.choose(0);
    expect(second.state().node).toBe('work-again');
    expect(applied.filter((a) => a.source === 'dialogue:kudo:work')).toHaveLength(1);
  });
});
