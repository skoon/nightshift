import { describe, expect, it } from 'vitest';
import malformed from '../fixtures/malformed-dialogue.json';
import { validateDialogue, type ContentRefs } from '../../src/narrative/DialogueSchema';

const refs: ContentRefs = {
  clocks: new Set(['kudo-trust', 'heat']),
  drives: new Set(['counter']),
  flags: new Set(['met-kudo']),
  speakers: new Set(['kudo', 'you', 'narrator']),
};

const valid = {
  id: 'kudo-first',
  nodes: {
    start: {
      speaker: 'kudo',
      text: "You're the one been sleeping behind the vents.",
      onEnter: { flags: ['met-kudo'] },
      choices: [
        { text: "I'll be gone by morning.", to: 'deflect' },
        { text: 'I need work.', to: 'work', requires: { clock: 'kudo-trust', min: 2 } },
        { text: '(Show the cred.)', to: 'work', requires: { resource: 'cred', min: 5 }, hiddenUntilMet: true },
      ],
    },
    deflect: { speaker: 'kudo', text: 'Sure.', once: true, else: 'again', route: [{ if: { flag: 'met-kudo' }, to: 'work' }, { to: 'again' }] },
    again: { speaker: 'narrator', text: 'He has already turned back to the pot.', end: true },
    work: { speaker: 'kudo', text: 'Dishes, then.', onEnter: { clock: 'kudo-trust:+1', cred: 1 }, end: true },
  },
};

const errorsOf = (json: unknown): string[] => {
  const r = validateDialogue(json, refs);
  return r.ok ? [] : r.errors;
};

describe('validateDialogue', () => {
  it('accepts a well-formed graph and returns it typed', () => {
    const r = validateDialogue(valid, refs);
    expect(r.ok ? [] : r.errors).toEqual([]);
    expect(r.ok && r.graph.nodes.start?.choices?.length).toBe(3);
  });

  describe('rejects the malformed fixture', () => {
    const errs = errorsOf(malformed);
    const has = (re: RegExp): void => expect(errs.some((e) => re.test(e)), `no error matching ${re} in:\n${errs.join('\n')}`).toBe(true);
    it('missing start node', () => has(/no "start" node/));
    it('a "to" naming an unknown node', () => has(/"opening".*unknown node "nowhere"/));
    it('an unknown clock in requires', () => has(/unknown clock "no-such-clock"/));
    it('a node with no choices, route or end', () => has(/"dead-end".*needs choices, a route or end/));
    it('every choice gated with no fallback (softlock)', () => has(/"gated".*every choice is gated/));
    it('once without else', () => has(/"repeat".*once.*else/));
    it('an undeclared flag', () => has(/undeclared flag "undeclared-flag"/));
    it('a node unreachable from start', () => has(/"island".*unreachable/));
  });

  it('rejects non-objects, unknown fields and bad types', () => {
    expect(errorsOf(null)).toContainEqual(expect.stringMatching(/object/));
    expect(errorsOf({ ...valid, nodes: { ...valid.nodes, again: { ...valid.nodes.again, txet: 'typo' } } })).toContainEqual(expect.stringMatching(/unknown field "txet"/));
    expect(errorsOf({ ...valid, nodes: { ...valid.nodes, again: { speaker: 'narrator', text: 5, end: true } } })).toContainEqual(expect.stringMatching(/"again".*text/));
    expect(errorsOf({ ...valid, nodes: { ...valid.nodes, again: { speaker: 'ghost', text: 'x', end: true } } })).toContainEqual(expect.stringMatching(/unknown speaker "ghost"/));
  });

  it('checks onEnter effects and route fallbacks', () => {
    const badEffect = { ...valid, nodes: { ...valid.nodes, work: { ...valid.nodes.work, onEnter: { clock: 'kudo-trust:+x' } } } };
    expect(errorsOf(badEffect)).toContainEqual(expect.stringMatching(/clock delta/));
    const gatedRoute = { ...valid, nodes: { ...valid.nodes, deflect: { speaker: 'kudo', text: 'x', route: [{ if: { flag: 'met-kudo' }, to: 'work' }] } } };
    expect(errorsOf(gatedRoute)).toContainEqual(expect.stringMatching(/"deflect".*route.*unconditional/));
  });

  it('treats once-choices as gated for the softlock guard', () => {
    const onceOnly = { ...valid, nodes: { ...valid.nodes, start: { ...valid.nodes.start, choices: [{ text: 'a', to: 'work', once: true }] } } };
    expect(errorsOf(onceOnly)).toContainEqual(expect.stringMatching(/every choice is gated/));
  });
});
