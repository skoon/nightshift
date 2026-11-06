/**
 * Optional dev proxy for ambient barks.
 *
 * The browser never holds an API key. In development this process fronts the
 * Anthropic Messages API on loopback; the game's default endpoint is
 * http://127.0.0.1:5190/barks (set in .env). A static deployment has no proxy,
 * which is fine: barks.json carries every line the game needs.
 *
 *   npm run bark-proxy
 *   BARK_FAKE=1 npm run bark-proxy     # canned replies, no key, for UI checks
 *
 * Environment: ANTHROPIC_API_KEY, BARK_MODEL, BARK_FAKE, BARK_PROXY_PORT,
 * BARK_PROXY_ORIGIN. Nothing here is shipped to the client.
 */

import { createServer } from 'node:http'

const PORT = Number(process.env.BARK_PROXY_PORT ?? 5190)
const ORIGIN = process.env.BARK_PROXY_ORIGIN ?? 'http://127.0.0.1:5180'
const FAKE = process.env.BARK_FAKE === '1'
const API_KEY = process.env.ANTHROPIC_API_KEY ?? ''
const MODEL = process.env.BARK_MODEL ?? 'claude-haiku-5-5'
const API_VERSION = '2023-06-01'
const MAX_BODY_BYTES = 8 * 1024
const UPSTREAM_TIMEOUT_MS = 9000
const MAX_BARKS = 40

const ALLOWED_ORIGINS = new Set([ORIGIN, 'http://localhost:5180'])

const SYSTEM_PROMPT = [
  'You write ambient street chatter for NIGHTSHIFT, a cyberpunk night-shift survival game.',
  'Return ONLY a JSON array, with no markdown fence and no commentary, of objects with keys',
  '"archetype" and "text". Each line is an overheard fragment of 8 to 22 words, concrete and',
  'specific to the district. Flavour only: never mention game mechanics, money, health, energy,',
  'clocks, quests, slots or dice, and never use digits or named characters.',
].join(' ')

const FAKE_LINES = [
  'A lift arrives and nobody gets out of it.',
  'The rain has a logo in it tonight.',
  'Somewhere behind the wall a machine keeps counting.',
  'The sign says the future is open. The door says otherwise.',
  'Steam rolls off the grate and takes the shape of a queue.',
]

function corsHeaders(origin) {
  const allowed = typeof origin === 'string' && ALLOWED_ORIGINS.has(origin) ? origin : ORIGIN
  return {
    'access-control-allow-origin': allowed,
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    vary: 'origin',
  }
}

function send(res, status, payload, origin) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    ...corsHeaders(origin),
  })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('request body is too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** Validates the browser's request; returns null when it is unusable. */
function normaliseRequest(raw) {
  if (typeof raw !== 'object' || raw === null) return null
  const { mood, timeOfDay, archetypes, count } = raw
  if (typeof mood !== 'string' || mood.length === 0 || mood.length > 80) return null
  if (typeof timeOfDay !== 'string' || timeOfDay.length === 0 || timeOfDay.length > 80) return null
  if (!Array.isArray(archetypes) || archetypes.length === 0 || archetypes.length > 8) return null
  if (!archetypes.every((entry) => typeof entry === 'string' && entry.length > 0 && entry.length <= 40)) {
    return null
  }
  const wanted = typeof count === 'number' && Number.isFinite(count) ? Math.floor(count) : MAX_BARKS
  return { mood, timeOfDay, archetypes, count: Math.max(1, Math.min(MAX_BARKS, wanted)) }
}

function fakeBarks(request) {
  return FAKE_LINES.map((text, index) => ({
    archetype: request.archetypes[index % request.archetypes.length] ?? 'courier',
    text,
  }))
}

/** The model is asked for bare JSON, but a fence is cheap to survive. */
function extractArray(text) {
  try {
    const parsed = JSON.parse(text)
    if (Array.isArray(parsed)) return parsed
  } catch {
    // fall through to the bracket slice
  }
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(text.slice(start, end + 1))
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

async function askAnthropic(request) {
  const user = [
    `District mood: ${request.mood}.`,
    `Time of day: ${request.timeOfDay}.`,
    `Speakers: ${request.archetypes.join(', ')}.`,
    `Write ${request.count} distinct lines, each assigned to one of those speakers.`,
  ].join(' ')

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': API_KEY,
      'anthropic-version': API_VERSION,
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 2048,
      temperature: 1,
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: user }],
    }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 200)
    throw new Error(`anthropic returned ${response.status}: ${detail}`)
  }

  const data = await response.json()
  const blocks = Array.isArray(data.content) ? data.content : []
  const text = blocks
    .filter((block) => block !== null && typeof block === 'object' && block.type === 'text')
    .map((block) => (typeof block.text === 'string' ? block.text : ''))
    .join('\n')

  const parsed = extractArray(text)
  if (parsed === null) throw new Error('the model did not return a JSON array')

  const allowed = new Set(request.archetypes)
  const barks = parsed
    .filter(
      (entry) =>
        entry !== null &&
        typeof entry === 'object' &&
        typeof entry.archetype === 'string' &&
        allowed.has(entry.archetype) &&
        typeof entry.text === 'string',
    )
    .map((entry) => ({ archetype: entry.archetype, text: entry.text.trim() }))
    .filter((entry) => entry.text.length > 0)
    .slice(0, request.count)

  if (barks.length === 0) throw new Error('the model returned no usable barks')
  return barks
}

const server = createServer((req, res) => {
  const origin = req.headers.origin

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(origin))
    res.end()
    return
  }
  if (req.method !== 'POST' || req.url !== '/barks') {
    send(res, 404, { error: 'POST /barks only' }, origin)
    return
  }

  void (async () => {
    let request = null
    try {
      request = normaliseRequest(JSON.parse(await readBody(req)))
    } catch {
      request = null
    }
    if (request === null) {
      send(res, 400, { error: 'bad bark request' }, origin)
      return
    }

    if (FAKE) {
      console.log(`[bark-proxy] fake batch of ${FAKE_LINES.length} (requested ${request.count})`)
      send(res, 200, { barks: fakeBarks(request) }, origin)
      return
    }
    if (API_KEY === '') {
      send(res, 503, { error: 'ANTHROPIC_API_KEY is not set; the game will use barks.json' }, origin)
      return
    }

    try {
      const barks = await askAnthropic(request)
      console.log(`[bark-proxy] ${barks.length} barks from ${MODEL}`)
      send(res, 200, { barks }, origin)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.log(`[bark-proxy] upstream failed: ${message}`)
      send(res, 502, { error: 'bark upstream failed' }, origin)
    }
  })()
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(
    `[bark-proxy] listening on http://127.0.0.1:${PORT}/barks ` +
      (FAKE ? '(fake replies, no key needed)' : API_KEY === '' ? '(no ANTHROPIC_API_KEY: will 503)' : `(model ${MODEL})`),
  )
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0))
  })
}
