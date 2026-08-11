import { describe, expect, it } from 'vitest';
import { validateGraph } from '../../src/narrative/DialogueSchema';

function validGraph(): unknown {
  return {
    id: 'kudo-first-meeting',
    start: 'start',
    nodes: [
      {
        id: 'start',
        speaker: 'Kudo',
        text: "You're the one been sleeping behind the vents.",
        choices: [
          { text: "I'll be gone by morning.", to: 'deflect' },
          {
            text: 'I need work.',
            to: 'work',
            requires: { resourceAtLeast: { cred: 2 } },
          },
        ],
      },
      { id: 'deflect', speaker: 'Kudo', text: 'Sure you will.', end: true },
      { id: 'work', speaker: 'Kudo', text: 'Everyone needs work.', end: true },
    ],
  };
}

describe('validateGraph', () => {
  it('accepts a well-formed graph', () => {
    const result = validateGraph(validGraph());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.graph.id).toBe('kudo-first-meeting');
      expect(result.graph.nodes).toHaveLength(3);
    }
  });

  it('rejects a non-object', () => {
    const result = validateGraph('not a graph');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0);
  });

  it('rejects a dangling edge from a choice.to', () => {
    const raw = validGraph() as { nodes: Array<{ choices?: Array<{ to: string }> }> };
    raw.nodes[0].choices![0].to = 'nowhere';
    const result = validateGraph(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('nowhere'))).toBe(true);
    }
  });

  it('rejects a dangling edge from a node-level `to`', () => {
    const raw = validGraph() as { nodes: Array<Record<string, unknown>> };
    raw.nodes.push({ id: 'orphan-edge', speaker: 'X', text: 'hi', to: 'ghost' });
    // make orphan-edge reachable so it isn't also flagged unreachable
    (raw.nodes[1] as Record<string, unknown>) = {
      ...raw.nodes[1],
      to: undefined,
      choices: [{ text: 'go', to: 'orphan-edge' }],
    };
    const result = validateGraph(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('"ghost"'))).toBe(true);
    }
  });

  it('rejects a missing start node reference', () => {
    const raw = validGraph() as { start: string };
    raw.start = 'nope';
    const result = validateGraph(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('graph.start'))).toBe(true);
    }
  });

  it('rejects duplicate node ids', () => {
    const raw = validGraph() as { nodes: Array<{ id: string }> };
    raw.nodes[2].id = 'deflect';
    const result = validateGraph(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('duplicate node id'))).toBe(true);
    }
  });

  it('rejects a dead-end node (no end, no choices, no to)', () => {
    const raw = validGraph() as { nodes: Array<Record<string, unknown>> };
    raw.nodes[0].choices = [{ text: 'only path', to: 'stuck' }];
    raw.nodes.push({ id: 'stuck', speaker: 'Kudo', text: 'stuck' });
    const result = validateGraph(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('dead end'))).toBe(true);
    }
  });

  it('rejects a node unreachable from start', () => {
    const raw = validGraph() as { nodes: Array<Record<string, unknown>> };
    raw.nodes.push({ id: 'island', speaker: 'Kudo', text: 'alone', end: true });
    const result = validateGraph(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('unreachable'))).toBe(true);
    }
  });

  it('rejects wrong field types', () => {
    const raw = validGraph() as { nodes: Array<Record<string, unknown>> };
    raw.nodes[0].text = 42;
    const result = validateGraph(raw);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.some((e) => e.includes('.text'))).toBe(true);
    }
  });
});
