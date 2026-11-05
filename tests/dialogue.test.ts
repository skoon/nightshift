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

function makeDirector() {
  const bus = new EventBus<GameEvents>()
  const clocks = new Clocks(bus, [{ id: 'trust', label: 'Trust', segments: 5 }])
  const drives = new Drives(bus, clocks, [])
  const resources = new Resources(bus, { condition: 100, energy: 5, cred: 5 }, { condition: 100, energy: 5, cred: 999 })
  const graphs = parseDialogueFile(TEST_GRAPH, 'test').graphs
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
