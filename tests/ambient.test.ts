/**
 * M7 acceptance: ambient barks must survive a dead endpoint without the game
 * noticing. No test here touches the real network — a fake fetch stands in —
 * and every failure path is asserted to come back as a value, not a throw.
 */

import barksJson from '../src/content/district-01/barks.json'
import { Ambient, parseBarkContent, type BarkProvider } from '../src/narrative/Ambient'
import {
  LLMClient,
  sanitizeBarkText,
  type BarkLine,
  type BarkOutcome,
  type BarkRequest,
  type FetchLike,
  type LLMStats,
} from '../src/narrative/LLMClient'
import { Random } from '../src/sim/Random'
import { assert, assertEqual, assertThrows, test } from './harness'

const REQUEST: BarkRequest = {
  mood: 'cold rain on hot vents',
  timeOfDay: 'deep night',
  archetypes: ['courier', 'medic'],
  count: 40,
}

function barks(): ReturnType<typeof parseBarkContent> {
  return parseBarkContent(barksJson)
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

class StubProvider implements BarkProvider {
  readonly calls: { kind: 'load' | 'refill'; request: BarkRequest; cycle: number }[] = []
  readonly stats: LLMStats = {
    requests: 0,
    failures: 0,
    cacheHits: 0,
    delivered: 0,
    inFlight: false,
    lastError: null,
  }

  constructor(private readonly lines: readonly BarkLine[]) {}

  async request(kind: 'load' | 'refill', request: BarkRequest, cycle: number): Promise<BarkOutcome> {
    this.calls.push({ kind, request, cycle })
    return { ok: true, barks: this.lines, source: 'llm' }
  }
}

test('the authored bark table is large, unique and flavour-only', () => {
  const content = barks()
  assert(content.fallbacks.length >= 30, `at least thirty fallbacks (got ${content.fallbacks.length})`)
  assertEqual(content.times.length, 4, 'four time-of-day labels')
  assertEqual(new Set(content.fallbacks.map((bark) => bark.text)).size, content.fallbacks.length, 'no repeats')

  for (const bark of content.fallbacks) {
    assert(content.archetypes.includes(bark.archetype), `"${bark.archetype}" is a declared speaker`)
    assertEqual(sanitizeBarkText(bark.text), bark.text, `"${bark.text}" survives the flavour filter`)
  }
})

test('a bark that names mechanics, a digit or a bad length is rejected', () => {
  assertEqual(sanitizeBarkText('  "The rain   gets in."  '), 'The rain gets in.', 'quotes and runs collapse')
  assertEqual(sanitizeBarkText('Pay three cred and hold still.'), null, 'mechanics are not flavour')
  assertEqual(sanitizeBarkText('Wait 3 seconds by the vent.'), null, 'digits are not flavour')
  assertEqual(sanitizeBarkText('short'), null, 'too short')
  assertEqual(sanitizeBarkText('a'.repeat(181)), null, 'too long')
})

test('barks.json rejects an unknown speaker with a path-named error', () => {
  assertThrows(
    () =>
      parseBarkContent({
        version: 1,
        archetypes: ['courier'],
        times: ['night'],
        moods: ['rain'],
        fallbacks: [{ archetype: 'medic', text: 'A line long enough to pass.' }],
      }),
    'barks.fallbacks[0].archetype',
    'unknown speaker',
  )
})

test('a batched reply is cleaned, de-duplicated and capped', async () => {
  let calls = 0
  const client = new LLMClient({
    endpoint: '/barks',
    fetchImpl: async () => {
      calls += 1
      return jsonResponse({
        barks: [
          { archetype: 'courier', text: '  The   rain   gets   in.  ' },
          { archetype: 'medic', text: 'Pay three cred and hold still.' },
          { archetype: 'bouncer', text: 'Not on the list tonight.' },
          { archetype: 'courier', text: 'The rain gets in.' },
          { archetype: 'medic', text: 'Sit forward and breathe out.' },
          { archetype: 'medic', text: 'Sit forward and breathe out.' },
        ],
      })
    },
  })

  const outcome = await client.request('load', REQUEST, 0)
  assert(outcome.ok, 'the reply should parse')
  if (!outcome.ok) return

  assertEqual(outcome.barks.length, 2, 'two usable lines survive')
  assertEqual(outcome.barks[0]?.text, 'The rain gets in.', 'whitespace collapsed')
  assertEqual(outcome.barks[1]?.archetype, 'medic', 'speaker kept')
  assertEqual(calls, 1, 'one batched request, not one per bark')
  assertEqual(client.stats.delivered, 2, 'delivered counter')
})

test('a slow, broken or offline endpoint never throws', async () => {
  const status = new LLMClient({
    endpoint: '/b',
    fetchImpl: async () => new Response('nope', { status: 500 }),
  })
  const refused = await status.request('load', REQUEST, 0)
  assert(!refused.ok, 'status failure is a value')
  if (!refused.ok) assertEqual(refused.reason, 'status', 'status reason')
  assertEqual(status.stats.failures, 1, 'failure counted')

  const parse = new LLMClient({
    endpoint: '/b',
    fetchImpl: async () => new Response('<html>', { status: 200 }),
  })
  const unparseable = await parse.request('load', REQUEST, 0)
  assert(!unparseable.ok, 'non-JSON is a value')
  if (!unparseable.ok) assertEqual(unparseable.reason, 'parse', 'parse reason')

  const offline = new LLMClient({
    endpoint: '/b',
    fetchImpl: async () => {
      throw new Error('connection refused')
    },
  })
  const dead = await offline.request('load', REQUEST, 0)
  assert(!dead.ok, 'a dead socket is a value')
  if (!dead.ok) assertEqual(dead.reason, 'network', 'network reason')

  const disabled = new LLMClient({ endpoint: '' })
  const off = await disabled.request('load', REQUEST, 0)
  assert(!off.ok, 'disabled is a value')
  if (!off.ok) assertEqual(off.reason, 'disabled', 'disabled reason')
  assertEqual(disabled.stats.requests, 0, 'a disabled client never counts a request')
})

test('a hanging endpoint times out without holding the game', async () => {
  const fetchImpl: FetchLike = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')))
    })
  const client = new LLMClient({ endpoint: '/b', fetchImpl, timeoutMs: 5 })
  const outcome = await client.request('load', REQUEST, 0)
  assert(!outcome.ok, 'timeout is a value')
  if (!outcome.ok) assertEqual(outcome.reason, 'timeout', 'timeout reason')
})

test('the cache, refill gate and session ceiling hold', async () => {
  let calls = 0
  const fetchImpl: FetchLike = async () => {
    calls += 1
    return jsonResponse({ barks: [{ archetype: 'courier', text: 'A line long enough to survive.' }] })
  }

  const cached = new LLMClient({ endpoint: '/b', fetchImpl })
  const first = await cached.request('load', REQUEST, 0)
  assert(first.ok, 'first request lands')
  const again = await cached.request('load', REQUEST, 0)
  assert(again.ok && again.source === 'cache', 'the same prompt is served from cache')
  assertEqual(calls, 1, 'cache hit costs no request')

  const gated = new LLMClient({ endpoint: '/b', fetchImpl })
  const loaded = await gated.request('load', REQUEST, 0)
  assert(loaded.ok, 'load lands')
  const early = await gated.request('refill', { ...REQUEST, timeOfDay: 'later' }, 2)
  assert(!early.ok, 'a refill inside the gate is refused')
  if (!early.ok) assertEqual(early.reason, 'refill-gate', 'refill gate reason')
  const onTime = await gated.request('refill', { ...REQUEST, timeOfDay: 'later' }, 5)
  assert(onTime.ok, 'a refill after five cycles is allowed')

  const capped = new LLMClient({ endpoint: '/b', fetchImpl, maxRequests: 2 })
  await capped.request('load', REQUEST, 0)
  await capped.request('refill', { ...REQUEST, timeOfDay: 'a' }, 5)
  const over = await capped.request('refill', { ...REQUEST, timeOfDay: 'b' }, 10)
  assert(!over.ok, 'the ceiling refuses the third request')
  if (!over.ok) assertEqual(over.reason, 'budget', 'budget reason')
})

test('only one request is in flight at a time', async () => {
  const control: { release: (() => void) | null } = { release: null }
  const gate = new Promise<void>((resolve) => {
    control.release = resolve
  })
  let calls = 0
  const fetchImpl: FetchLike = async () => {
    calls += 1
    await gate
    return jsonResponse({ barks: [{ archetype: 'courier', text: 'A line long enough to survive.' }] })
  }
  const client = new LLMClient({ endpoint: '/b', fetchImpl })
  const first = client.request('load', REQUEST, 0)
  const second = await client.request('load', { ...REQUEST, timeOfDay: 'later' }, 0)
  assert(!second.ok, 'the second request is refused')
  if (!second.ok) assertEqual(second.reason, 'in-flight', 'in-flight reason')
  control.release?.()
  const landed = await first
  assert(landed.ok, 'the first request still lands')
  assertEqual(calls, 1, 'only one fetch left the client')
})

test('the pool starts full of authored barks and never runs dry', async () => {
  const content = barks()
  const heard: BarkLine[] = []
  const ambient = new Ambient({
    client: new LLMClient({ endpoint: '' }),
    content,
    random: new Random(3),
    onBark: (bark) => heard.push(bark),
  })

  await ambient.onDistrictLoad(7)
  assertEqual(ambient.stats.pool, content.fallbacks.length, 'load fills the pool from barks.json')
  assertEqual(ambient.stats.client.requests, 0, 'disabled endpoint made no request')

  const first = ambient.forceBark()
  assert(
    content.fallbacks.some((bark) => bark.text === first.text),
    'the first bark came from the table',
  )
  for (let index = 0; index < content.fallbacks.length - 1; index += 1) ambient.forceBark()
  const unique = new Set(heard.map((bark) => bark.text))
  assertEqual(unique.size, content.fallbacks.length, 'one pass through the table repeats nothing')

  for (let index = 0; index < 12; index += 1) ambient.forceBark()
  assertEqual(heard.length, content.fallbacks.length + 12, 'the pool recycles instead of going silent')
})

test('network lines are heard first and a low pool refills on cycle advance', async () => {
  const lines: BarkLine[] = [
    { archetype: 'courier', text: 'A lift arrives and nobody gets out.' },
    { archetype: 'medic', text: 'The clinic light is cheaper than a sign.' },
  ]
  const provider = new StubProvider(lines)
  const content = barks()
  const ambient = new Ambient({
    client: provider,
    content,
    random: new Random(9),
    onBark: () => undefined,
  })

  await ambient.onDistrictLoad(7, 0)
  assertEqual(provider.calls.length, 1, 'one load request per district')
  const call = provider.calls[0]
  assert(call !== undefined, 'the load request was recorded')
  if (call === undefined) return
  assertEqual(call.kind, 'load', 'load kind')
  assertEqual(call.request.count, 40, 'asks for a batch of forty')
  assert(content.moods.includes(call.request.mood), 'mood comes from the authored list')
  assert(content.times.includes(call.request.timeOfDay), 'time comes from the authored list')
  assertEqual(call.request.archetypes.length, 6, 'six speakers sampled')
  for (const archetype of call.request.archetypes) {
    assert(content.archetypes.includes(archetype), `"${archetype}" is authored`)
  }

  await ambient.onCycleAdvanced(5)
  assertEqual(provider.calls.length, 1, 'a full pool does not refill')

  const first = ambient.forceBark()
  assertEqual(first.text, 'A lift arrives and nobody gets out.', 'network lines lead the pool')
  assertEqual(ambient.stats.llmServed, 1, 'llm served counter')

  while (ambient.stats.pool >= 10) ambient.forceBark()
  await ambient.onCycleAdvanced(6)
  assertEqual(provider.calls.length, 2, 'a low pool asks for a refill')
  assertEqual(provider.calls[1]?.kind, 'refill', 'refill kind')
  assert(ambient.stats.pool >= 10, 'the refill lifted the pool back over the low mark')
})
