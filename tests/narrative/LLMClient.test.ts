import { describe, expect, it, vi } from 'vitest';
import { LLMClient, type BarkRequest } from '../../src/narrative/LLMClient';

const REQ: BarkRequest = { mood: 'restless', hour: 22, archetypes: ['vendor', 'kid'], count: 4, setting: 'the Sump' };
const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function client(fetchImpl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>, extra: Partial<{ timeoutMs: number; sessionCap: number }> = {}) {
  const warnings: string[] = [];
  const fetchSpy = vi.fn(fetchImpl);
  const c = new LLMClient({ endpoint: '/api/barks', fetch: fetchSpy as unknown as typeof fetch, warn: (m) => warnings.push(m), ...extra });
  return { c, warnings, fetchSpy };
}

describe('LLMClient', () => {
  it('posts the setting with the mood, hour, archetypes and count', async () => {
    const { c, fetchSpy } = client(async () => json({ barks: [] }));
    await c.requestBarks(REQ);
    const init = fetchSpy.mock.calls[0]?.[1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({ mood: 'restless', hour: 22, archetypes: ['vendor', 'kid'], count: 4, setting: 'the Sump' });
  });

  it('returns sanitized barks from a valid response', async () => {
    const { c, warnings } = client(async () =>
      json({ barks: [{ archetype: 'vendor', text: '  Fresh skewers!  ' }, { archetype: 'kid', text: 'Race you!' }] }),
    );
    expect(await c.requestBarks(REQ)).toEqual([
      { archetype: 'vendor', text: 'Fresh skewers!' },
      { archetype: 'kid', text: 'Race you!' },
    ]);
    expect(warnings).toEqual([]);
    expect(c.requestsMade).toBe(1);
  });

  it('drops barks that fail the sanitizer or name an archetype that was not asked for, and says so', async () => {
    const { c, warnings } = client(async () =>
      json({ barks: [{ archetype: 'vendor', text: 'Got 5 cred?' }, { archetype: 'pirate', text: 'Arr.' }, { archetype: 'kid', text: 'Hi.' }, 'junk'] }),
    );
    expect(await c.requestBarks(REQ)).toEqual([{ archetype: 'kid', text: 'Hi.' }]);
    expect(warnings).toEqual(['barks: dropped 3 of 4 from the model']);
  });

  it('resolves to [] and warns on malformed JSON', async () => {
    const { c, warnings } = client(async () => new Response('not json{', { status: 200 }));
    expect(await c.requestBarks(REQ)).toEqual([]);
    expect(warnings[0]).toMatch(/^barks: unreadable response/);
  });

  it('resolves to [] and warns when the body has no barks array', async () => {
    const { c, warnings } = client(async () => json({ nope: true }));
    expect(await c.requestBarks(REQ)).toEqual([]);
    expect(warnings).toEqual(['barks: response has no barks array']);
  });

  it('resolves to [] and warns on an HTTP error', async () => {
    const { c, warnings } = client(async () => json({ error: 'boom' }, 500));
    expect(await c.requestBarks(REQ)).toEqual([]);
    expect(warnings).toEqual(['barks: HTTP 500']);
  });

  it('resolves to [] and warns on a network error', async () => {
    const { c, warnings } = client(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await c.requestBarks(REQ)).toEqual([]);
    expect(warnings).toEqual(['barks: request failed: Failed to fetch']);
  });

  it('aborts and warns after the timeout', async () => {
    vi.useFakeTimers();
    const { c, warnings } = client(
      (_i, init) =>
        new Promise((_res, rej) => {
          init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
        }),
      { timeoutMs: 8000 },
    );
    const p = c.requestBarks(REQ);
    await vi.advanceTimersByTimeAsync(7999);
    expect(warnings).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await p).toEqual([]);
    expect(warnings).toEqual(['barks: timed out after 8000 ms']);
    vi.useRealTimers();
  });

  it('stops at the session cap: the 9th call makes no request, resolves to [] and warns once', async () => {
    const { c, warnings, fetchSpy } = client(async () => json({ barks: [] }));
    for (let i = 0; i < 8; i++) await c.requestBarks(REQ);
    expect(fetchSpy).toHaveBeenCalledTimes(8);
    expect(await c.requestBarks(REQ)).toEqual([]);
    expect(await c.requestBarks(REQ)).toEqual([]);
    expect(fetchSpy).toHaveBeenCalledTimes(8);
    expect(c.requestsMade).toBe(8);
    expect(warnings).toEqual(['barks: session cap of 8 requests reached; static barks only from here']);
  });

  it('sends only the whitelisted fields', async () => {
    const { c, fetchSpy } = client(async () => json({ barks: [] }));
    const sneaky = { ...REQ, save: { cred: 99 }, playerName: 'x' } as BarkRequest;
    await c.requestBarks(sneaky);
    const init = fetchSpy.mock.calls[0]?.[1];
    expect(init?.method).toBe('POST');
    expect(JSON.parse(init?.body as string)).toEqual({ mood: 'restless', hour: 22, archetypes: ['vendor', 'kid'], count: 4, setting: 'the Sump' });
  });
});
