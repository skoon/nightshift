import balanceJson from '../src/content/balance.json'
import slotsJson from '../src/content/district-01/slots.json'
import drivesJson from '../src/content/drives.json'
import kudoJson from '../src/content/district-01/dialogue/kudo.json'
import signalJson from '../src/content/district-01/dialogue/signal.json'
import stackJson from '../src/content/district-01/dialogue/stack.json'
import { EventBus, type GameEvents } from '../src/core/EventBus'
import { DialogueDirector } from '../src/narrative/DialogueGraph'
import { parseDialogueFile } from '../src/narrative/DialogueSchema'
import { Clocks } from '../src/sim/Clocks'
import { Drives } from '../src/sim/Drives'
import { Resources } from '../src/sim/Resources'
import { Simulation } from '../src/sim/Simulation'
import { assert, assertEqual, assertThrows, test } from './harness'

const TEST_GRAPH = {
  version: 1,
  graphs: [
    {
      id: 'test-thread',
      title: 'Test thread',
      speaker: 'Tester',
      portrait: 'kudo',
      location: 'stand',
      requires: null,
      start: 'start',
      nodes: {
        start: {
          text: 'Hello there.',
          choices: [
            { text: 'Ask a question', to: 'ask' },
            { text: 'Ask for money', to: 'secret', requires: { cred: 10 } },
          ],
        },
        ask: {
          text: 'Here is an answer.',
          once: true,
          effects: { cred: 2, clock: 'trust:+1' },
          choices: [
            { text: 'Leave', to: 'done' },
            { text: 'Ask again', to: 'more', requires: { seen: 'ask' } },
          ],
        },
        more: { text: 'More answer.', effects: { flag: 'asked-twice' }, to: 'done' },
        done: {
          text: 'Goodbye.',
          effects: { end: true },
          choices: [{ text: 'Go', to: 'done' }],
        },
        secret: {
          text: 'Unlocked.',
          effects: { end: true },
          choices: [{ text: 'Go', to: 'secret' }],
        },
      },
    },
  ],
}

function makeDirector(raw: unknown = TEST_GRAPH) {
  const bus = new EventBus<GameEvents>()
  const clocks = new Clocks(bus, [{ id: 'trust', label: 'Trust', segments: 5 }])
  const drives = new Drives(bus, clocks, [])
  const resources = new Resources(bus, { condition: 100, energy: 5, cred: 5 }, { condition: 100, energy: 5, cred: 999 })
  const graphs = parseDialogueFile(raw, 'test').graphs
  const director = new DialogueDirector(bus, resources, clocks, drives, graphs, new Set(['stand']))
  return { bus, clocks, drives, resources, director }
}

test('a thread opens on its start node and gates locked choices with a reason', () => {
  const { director } = makeDirector()
  const session = director.start('test-thread')
  assertEqual(session.currentNodeId, 'start', 'opens on start')

  const choices = session.choices()
  assertEqual(choices.length, 2, 'both choices are listed')
  assertEqual(choices[0]?.available ?? false, true, 'the free line is open')
  assertEqual(choices[1]?.available ?? true, false, 'the paid line is locked at 5 Cred')
  assertEqual(choices[1]?.reason ?? '', 'needs 10 Cred', 'the lock names the requirement')
  assertEqual(choices[1]?.cost ?? '', '10 Cred', 'and the price line is the same phrase')
  assertThrows(() => session.choose(1), 'is unavailable', 'a locked line cannot be taken')
})

test('node entry effects apply once and one-shot nodes are recorded', () => {
  const { director, resources, clocks } = makeDirector()
  const session = director.start('test-thread')
  session.choose(0)

  assertEqual(session.currentNodeId, 'ask', 'moved to the answer')
  assertEqual(resources.cred, 7, 'the entry effect paid +2')
  assertEqual(clocks.value('trust'), 1, 'the entry effect advanced the clock')
  assert(director.save().seen.includes('test-thread/ask'), 'the one-shot node is marked seen')
  assertEqual(session.choices()[1]?.available ?? false, true, 'the seen-gated follow-up is now open')
})

test('finishing a thread announces it once and makes it unavailable', () => {
  const { director, bus } = makeDirector()
  const ends: string[] = []
  bus.on('dialogue:end', ({ graphId }) => ends.push(graphId))

  const session = director.start('test-thread')
  session.choose(0)
  session.choose(0)

  assertEqual(session.isEnded, true, 'the end effect closed the session')
  assertEqual(ends.length, 1, 'exactly one end event')
  assertEqual(director.availableAt('stand'), null, 'a finished thread is no longer offered')
})

test('save and restore keep the exact node without re-paying entry effects', () => {
  const { director, resources } = makeDirector()
  const session = director.start('test-thread')
  session.choose(0)

  const cred = resources.cred
  const saved = director.save()
  assertEqual(saved.nodeId ?? '', 'ask', 'the save records the node')

  director.restore(saved)
  const restored = director.active
  assert(restored !== null, 'restoring an in-progress save reopens it')
  assertEqual(restored?.currentNodeId ?? '', 'ask', 'the node is preserved exactly')
  assertEqual(resources.cred, cred, 'entry effects are not paid twice')
  assertEqual(restored?.node().text ?? '', 'Here is an answer.', 'the text is the same line')
})

test('restoring with no active conversation leaves the director idle', () => {
  const { director } = makeDirector()
  director.restore({ graphId: null, nodeId: null, seen: ['test-thread/start'], flags: [], finished: [] })
  assertEqual(director.active, null, 'no session is invented')
  assert(director.save().seen.includes('test-thread/start'), 'seen state survives a null save')
})

test('malformed story files are rejected with the broken path', () => {
  const dangling = {
    version: 1,
    graphs: [
      {
        id: 'bad',
        title: 'Bad',
        speaker: 'X',
        portrait: 'kudo',
        location: 'stand',
        requires: null,
        start: 'start',
        nodes: { start: { text: 'Hi.', choices: [{ text: 'Go', to: 'nowhere' }] } },
      },
    ],
  }
  assertThrows(
    () => parseDialogueFile(dangling, 'bad.json'),
    'is not a node in this graph',
    'a dangling link is rejected',
  )

  const deadEnd = {
    version: 1,
    graphs: [
      {
        id: 'dead',
        title: 'Dead',
        speaker: 'X',
        portrait: 'kudo',
        location: 'stand',
        requires: null,
        start: 'start',
        nodes: {
          start: { text: 'Hi.', choices: [{ text: 'Only', to: 'start', requires: { cred: 5 } }] },
        },
      },
    ],
  }
  assertThrows(
    () => parseDialogueFile(deadEnd, 'dead.json'),
    'no unconditional choice',
    'a node that can dead-end is rejected',
  )
})

test('the three shipped threads parse, gate correctly and carry real prose', () => {
  const bus = new EventBus<GameEvents>()
  const sim = Simulation.fromContent(bus, balanceJson, drivesJson, slotsJson, 7)
  const graphs = [
    parseDialogueFile(kudoJson, 'kudo.json'),
    parseDialogueFile(stackJson, 'stack.json'),
    parseDialogueFile(signalJson, 'signal.json'),
  ].flatMap((file) => file.graphs)

  assertEqual(graphs.length, 3, 'three threads ship')
  const director = new DialogueDirector(
    bus,
    sim.resources,
    sim.clocks,
    sim.drives,
    graphs,
    new Set(sim.locations.map((location) => location.id)),
  )

  assertEqual(director.availableAt('kudo-noodle')?.id ?? '', 'kudo-late-shift', "Kudo's thread is open")
  assertEqual(director.availableAt('sleep-stack')?.id ?? '', 'stack-debt', 'the Stack thread is open')
  assertEqual(director.availableAt('relay-box'), null, 'the signal thread needs a signal first')
  sim.clocks.advance('signal', 1)
  assertEqual(director.availableAt('relay-box')?.id ?? '', 'signal-dead-band', 'and then it opens')

  const words = graphs.reduce((total, graph) => {
    const nodeWords = [...graph.nodes.values()].reduce((sum, node) => {
      const choiceWords = node.choices.reduce((n, choice) => n + choice.text.split(/\s+/).length, 0)
      return sum + node.text.split(/\s+/).length + choiceWords
    }, 0)
    return total + nodeWords
  }, 0)
  assert(words >= 4000, `the three threads carry real prose (got ${words} words)`)
})

test('one clause prices a choice and words its refusal', () => {
  const { director } = makeDirector()
  const choices = director.start('test-thread').choices()

  assertEqual(choices[0]?.cost ?? 'x', '', 'an unconditional line asks for nothing')
  assertEqual(choices[1]?.cost ?? '', '10 Cred', 'the price line is the bare requirement')
  assertEqual(choices[1]?.reason ?? '', 'needs 10 Cred', 'the refusal is that phrase with a verb')
  const cost = choices[1]?.cost ?? 'x'
  const reason = choices[1]?.reason ?? ''
  assert(reason.endsWith(cost), 'the two sentences are built from the same clause, not kept in step by hand')
})

test('a requirement is still priced once the player can meet it', () => {
  const { director, resources } = makeDirector()
  resources.apply({ cred: 6, energy: 0, condition: 0 }, 'test')

  const paid = director.start('test-thread').choices()[1]
  assertEqual(paid?.available ?? false, true, '11 Cred covers a 10 Cred line')
  assertEqual(paid?.reason ?? 'x', '', 'an open line has nothing to refuse')
  assertEqual(paid?.cost ?? '', '10 Cred', 'and still says what it costs')
})

test('the seen gate words its ask and its refusal from one clause', () => {
  const { director } = makeDirector({
    version: 1,
    graphs: [
      {
        id: 'seen-thread',
        title: 'Seen',
        speaker: 'Tester',
        portrait: 'batten',
        location: 'stand',
        requires: null,
        start: 'open',
        nodes: {
          open: {
            text: 'Before.',
            choices: [
              { text: 'Go on', to: 'after' },
              { text: 'Ask again', to: 'after', requires: { seen: 'after' } },
            ],
          },
          after: { text: 'After.', choices: [{ text: 'Leave', to: 'after' }] },
        },
      },
    ],
  })

  const locked = director.start('seen-thread').choices()[1]
  assertEqual(locked?.available ?? true, false, 'the node has not been entered yet')
  assertEqual(locked?.cost ?? '', 'an earlier scene', 'the ask is a scene, not a node id')
  assertEqual(locked?.reason ?? '', 'you have not been there yet', 'the refusal is its own sentence')
})

test('an unknown portrait is rejected at load with the broken path', () => {
  const fixture = (portrait: string, nodePortrait?: string) => ({
    version: 1,
    graphs: [
      {
        id: 'face-thread',
        title: 'Face',
        speaker: 'Tester',
        portrait,
        location: 'stand',
        requires: null,
        start: 'start',
        nodes: {
          start: {
            text: 'Hi.',
            ...(nodePortrait === undefined ? {} : { portrait: nodePortrait }),
            choices: [{ text: 'Go', to: 'start' }],
          },
        },
      },
    ],
  })

  assertThrows(
    () => parseDialogueFile(fixture('kudo-harding'), 'faces.json'),
    'is not a portrait id',
    'a misspelled graph portrait fails at load instead of drawing the player',
  )
  assertThrows(
    () => parseDialogueFile(fixture('kudo', 'batten-hart'), 'faces.json'),
    'is not a portrait id',
    'a misspelled node override fails too',
  )
  assertThrows(
    () => parseDialogueFile(fixture('Kudo'), 'faces.json'),
    'is not a portrait id',
    'a speaker name is not a portrait id',
  )

  const valid = parseDialogueFile(fixture('kudo-hard', 'stack-soft'), 'faces.json')
  assertEqual(valid.graphs[0]?.nodes.get('start')?.portrait ?? '', 'stack-soft', 'valid expressions parse')
})

test('the shipped threads use the expression patches', () => {
  const portraits = (raw: unknown): Set<string> => {
    const graphs = parseDialogueFile(raw, 'shipped.json').graphs
    return new Set(graphs.flatMap((graph) => [...graph.nodes.values()].map((node) => String(node.portrait))))
  }

  const kudo = portraits(kudoJson)
  assert(kudo.has('kudo'), "Kudo still has lines in his calm face")
  assert(kudo.has('kudo-hard'), "Kudo's thread shows the hard face")
  assert(kudo.has('kudo-soft'), "Kudo's thread shows the soft face")

  const stack = portraits(stackJson)
  assert(stack.has('stack'), 'the clerk still has lines in her calm face')
  assert(stack.has('stack-hard'), 'her thread shows the hard face')
  assert(stack.has('stack-soft'), 'her thread shows the soft face')
})
