// Local bark proxy: POST /api/barks → one Claude request → {barks}. Binds to 127.0.0.1 only, makes at most
// 8 upstream calls per process, and never logs credentials. `npm run proxy`; credentials come from the
// environment (ANTHROPIC_API_KEY, or an `ant auth login` profile), resolved by the SDK.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import Anthropic from '@anthropic-ai/sdk';
import { BARK_SCHEMA, MAX_BODY_BYTES, SYSTEM_PROMPT, buildPrompt, readBarks, validateRequest } from './barks.ts';

const HOST = '127.0.0.1';
const PORT = 8787;
const MODEL = 'claude-opus-5-5';
const UPSTREAM_CAP = 8;

const client = new Anthropic({ timeout: 25_000, maxRetries: 1 });
let upstreamCalls = 0;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    // Past the cap, keep draining without buffering so the 413 can still be sent on the open socket.
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size <= MAX_BODY_BYTES) chunks.push(c);
    });
    req.on('end', () => resolve(size > MAX_BODY_BYTES ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'POST' || req.url !== '/api/barks') return send(res, 404, { error: 'not found' });
  const raw = await readBody(req);
  if (raw === null) return send(res, 413, { error: `body over ${MAX_BODY_BYTES} bytes` });
  const v = validateRequest(raw);
  if (!v.ok) return send(res, 400, { error: v.error });
  if (upstreamCalls >= UPSTREAM_CAP) return send(res, 429, { error: `proxy cap of ${UPSTREAM_CAP} upstream calls reached` });
  upstreamCalls++;
  try {
    const reply = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: BARK_SCHEMA } },
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: buildPrompt(v.req) }],
    });
    const out = readBarks(reply);
    if (!out.ok) {
      console.warn(`bark-proxy: ${out.error}`);
      return send(res, 502, { error: out.error });
    }
    console.log(`bark-proxy: ${out.barks.length} barks (${v.req.mood}, ${v.req.hour}:00), call ${upstreamCalls}/${UPSTREAM_CAP}`);
    return send(res, 200, { barks: out.barks });
  } catch (e) {
    const why = e instanceof Anthropic.APIError ? `HTTP ${String(e.status)}: ${e.message}` : e instanceof Error ? e.message : String(e);
    console.warn(`bark-proxy: upstream failed: ${why}`);
    return send(res, 502, { error: 'upstream failed' });
  }
}

createServer((req, res) => {
  handle(req, res).catch((e: unknown) => {
    console.error('bark-proxy: handler crashed', e);
    if (!res.headersSent) send(res, 500, { error: 'proxy error' });
  });
}).listen(PORT, HOST, () => console.log(`bark-proxy: listening on http://${HOST}:${PORT}/api/barks (${MODEL}, cap ${UPSTREAM_CAP})`));
