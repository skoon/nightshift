import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { DialogueGraph, type DialogueRunAccess } from '../../src/narrative/DialogueGraph';
import type { DialogueGraphDef } from '../../src/narrative/DialogueSchema';
import type { Effects, Requirement } from '../../src/sim/types';

/**
 * Fixture graph:
 *   start --Hi--------------> hub
 *   start --Need work(cred>=5)-> work --------> hub
 *   start --Secret(once)-----> secret (once, +1 cred) -> hub
 *   hub   --Ask again--------> secret   (non-once route into the same once node)
 *   hub   --Back-------------> start
 *   hub   --Bye---------------> end (terminal)
 */
function fixtureGraph(): DialogueGraphDef {
  return {
    id: 'test-graph',
    start: 'start',
    nodes: [
      {
        id: 'start',
        speaker: 'Kudo',
        text: 'Hey.',
        effects: { flags: ['met-kudo'] },
        choices: [
          { text: 'Hi', to: 'hub' },
          { text: 'Need work', to: 'work', requires: { resourceAtLeast: { cred: 5 } } },
          { text: 'Secret', to: 'secret', once: true },
        ],
      },
      {
        id: 'hub',
        speaker: 'Kudo',
        text: 'What now.',
        choices: [
          { text: 'Ask again', to: 'secret' },
          { text: 'Back', to: 'start' },
          { text: 'Bye', to: 'end' },
        ],
      },
      { id: 'work', speaker: 'Kudo', text: 'Got a job.', to: 'hub' },
      { id: 'secret', speaker: 'Kudo', text: 'Shh.', once: true, effects: { cred: 1 }, to: 'hub' },
      { id: 'end', speaker: 'Kudo', text: 'Later.', end: true },
    ],
  };
}

/** Minimal DialogueRunAccess backed by an in-memory cred counter + a spy on apply. */
function makeAccess() {
  const cred = { value: 0 };
  const apply = vi.fn((fx: Effects) => {
    if (fx.cred) cred.value += fx.cred;
  });
  const test = vi.fn(
    (req: Requirement): boolean => req.resourceAtLeast?.cred === undefined || cred.value >= req.resourceAtLeast.cred,
  );
  const access: DialogueRunAccess = { test, apply };
  return { access, apply, test, cred };
}

function findIndexByText(choices: readonly { text: string }[], text: string): number {
  const i = choices.findIndex((c) => c.text === text);
  if (i < 0) throw new Error(`choice "${text}" not present: [${choices.map((c) => c.text).join(', ')}]`);
  return i;
}

describe('DialogueGraph', () => {
  let bus: EventBus;

  beforeEach(() => {
    bus = new EventBus();
  });

  it('start() opens the graph at its start node and emits events', () => {
    const { access } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    dg.register(fixtureGraph());

    const opened: { graph: string; node: string }[] = [];
    const nodeEvents: { graph: string; node: string }[] = [];
    bus.on('dialogue:opened', (p) => opened.push(p));
    bus.on('dialogue:node', (p) => nodeEvents.push(p));

    dg.start('test-graph');

    expect(dg.isOpen()).toBe(true);
    expect(dg.current().id).toBe('start');
    expect(opened).toEqual([{ graph: 'test-graph', node: 'start' }]);
    expect(nodeEvents).toEqual([{ graph: 'test-graph', node: 'start' }]);
  });

  it('filters choices whose requires fails, and includes them once satisfied', () => {
    const { access, cred } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    dg.register(fixtureGraph());
    dg.start('test-graph');

    let choices = dg.current().choices ?? [];
    expect(choices.map((c) => c.text)).toEqual(['Hi', 'Secret']); // 'Need work' filtered out

    cred.value = 5;
    choices = dg.current().choices ?? [];
    expect(choices.map((c) => c.text)).toEqual(['Hi', 'Need work', 'Secret']);
  });

  it('applies node entry effects exactly once on entry, not on repeated current() calls', () => {
    const { access, apply } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    dg.register(fixtureGraph());

    dg.start('test-graph');
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith({ flags: ['met-kudo'] });

    dg.current();
    dg.current();
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it('consumes once-choices and once-nodes so they are never offered/replayed again', () => {
    const { access, apply } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    dg.register(fixtureGraph());
    dg.start('test-graph');

    // Take the once choice "Secret" from start.
    let choices = dg.current().choices ?? [];
    dg.choose(findIndexByText(choices, 'Secret'));
    expect(dg.current().id).toBe('secret');
    expect(apply).toHaveBeenCalledWith({ cred: 1 }); // secret's entry effect fired

    dg.advance(); // secret -> hub

    // Loop back to start: 'Secret' choice must be gone.
    choices = dg.current().choices ?? [];
    dg.choose(findIndexByText(choices, 'Back'));
    expect(dg.current().id).toBe('start');
    choices = dg.current().choices ?? [];
    expect(choices.map((c) => c.text)).toEqual(['Hi']); // Secret choice consumed, Need work still gated

    // Re-enter the once *node* via a different, non-once route (hub -> "Ask again" -> secret).
    dg.choose(findIndexByText(choices, 'Hi')); // start -> hub (re-entering 'start' above replayed its own, non-once, effect)
    expect(dg.current().id).toBe('hub');
    choices = dg.current().choices ?? [];
    const applyCallsBeforeSecondSecretVisit = apply.mock.calls.length;
    dg.choose(findIndexByText(choices, 'Ask again')); // hub -> secret again
    expect(dg.current().id).toBe('secret'); // node text still shown
    expect(apply.mock.calls.length).toBe(applyCallsBeforeSecondSecretVisit); // but effects did NOT reapply
  });

  it('advance() closes the conversation at an end node', () => {
    const { access } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    dg.register(fixtureGraph());
    dg.start('test-graph');

    const closed: { graph: string }[] = [];
    bus.on('dialogue:closed', (p) => closed.push(p));

    dg.choose(findIndexByText(dg.current().choices ?? [], 'Hi')); // -> hub
    dg.choose(findIndexByText(dg.current().choices ?? [], 'Bye')); // -> end
    expect(dg.current().end).toBe(true);
    dg.advance();

    expect(dg.isOpen()).toBe(false);
    expect(closed).toEqual([{ graph: 'test-graph' }]);
  });

  it('snapshot()/restore() preserve graph position and once-consumption exactly', () => {
    const { access } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    dg.register(fixtureGraph());
    dg.start('test-graph');

    dg.choose(findIndexByText(dg.current().choices ?? [], 'Secret')); // start -> secret (once)
    const snap = dg.snapshot();

    // Fresh instance, same graph registered, restored from snapshot.
    const { access: access2 } = makeAccess();
    const dg2 = new DialogueGraph(new EventBus(), access2);
    dg2.register(fixtureGraph());
    dg2.restore(snap);

    expect(dg2.isOpen()).toBe(true);
    expect(dg2.current().id).toBe(dg.current().id);
    expect(dg2.snapshot()).toEqual(snap);

    // Once-consumption survived: looping back to start must still hide 'Secret'.
    dg2.advance(); // secret -> hub
    dg2.choose(findIndexByText(dg2.current().choices ?? [], 'Back')); // hub -> start
    const choices = dg2.current().choices ?? [];
    expect(choices.map((c) => c.text)).toEqual(['Hi']);
  });

  it('throws on choose() with an out-of-range index', () => {
    const { access } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    dg.register(fixtureGraph());
    dg.start('test-graph');
    expect(() => dg.choose(99)).toThrow();
  });

  it('throws on advance() when the current node requires a choice', () => {
    const { access } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    dg.register(fixtureGraph());
    dg.start('test-graph');
    expect(() => dg.advance()).toThrow();
  });

  it('throws starting an unregistered graph', () => {
    const { access } = makeAccess();
    const dg = new DialogueGraph(bus, access);
    expect(() => dg.start('nope')).toThrow();
  });
});
