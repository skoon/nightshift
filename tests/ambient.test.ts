import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LLMClient } from '../src/narrative/LLMClient.ts';
import { Ambient } from '../src/narrative/Ambient.ts';
test('ambient never waits for network and malformed/error batches fall back', async () => { const client = new LLMClient('/api', async () => new Response('broken')); const ambient = new Ambient(client, ['fallback']); ambient.load(1); assert.equal(ambient.next(1), 'fallback'); await new Promise(r => setTimeout(r, 0)); assert.equal(ambient.next(2), 'fallback'); assert.equal(client.requests, 1); ambient.next(6); await new Promise(r => setTimeout(r, 0)); assert.equal(client.requests, 2); });
test('strict session ceiling and cached batches', async () => { let calls = 0; const client = new LLMClient('/api', async () => { calls++; return Response.json(Array.from({ length: 40 }, (_, i) => `Rain ${i}`)); }); const context = { mood: 'a', timeOfDay: 'b', archetype: 'c' }; assert.equal((await client.batch(context)).length, 40); await client.batch(context); assert.equal(calls, 1); for (let i = 0; i < 20; i++)
    await client.batch({ ...context, mood: String(i) }); assert.equal(calls, 8); assert.equal(client.requests, 8); });
