import { describe, expect, it } from 'vitest';
import type { BarkRequest } from '../../src/narrative/barks';
import { BARK_SCHEMA, MAX_BODY_BYTES, buildPrompt, readBarks, validateRequest } from '../../proxy/barks';

const OK: BarkRequest = { mood: 'tense', hour: 23, archetypes: ['vendor', 'kid'], count: 40, setting: 'a cold market under a storage tower' };
const body = (o: unknown) => JSON.stringify(o);

describe('validateRequest', () => {
  it('accepts a well-formed request', () => {
    expect(validateRequest(body(OK))).toEqual({ ok: true, req: OK });
  });

  it('rejects bodies over 2 KB before parsing them', () => {
    const big = body({ ...OK, pad: 'x'.repeat(MAX_BODY_BYTES) });
    expect(validateRequest(big)).toEqual({ ok: false, error: 'body over 2048 bytes' });
  });

  it('rejects malformed JSON and non-objects', () => {
    expect(validateRequest('{nope')).toEqual({ ok: false, error: 'body is not JSON' });
    expect(validateRequest('[1]')).toEqual({ ok: false, error: 'body must be an object' });
  });

  it('rejects a missing, empty or 301-character setting', () => {
    const err = { ok: false, error: '"setting" must be 1–300 characters' };
    const { setting: _s, ...noSetting } = OK;
    expect(validateRequest(body(noSetting))).toEqual(err);
    expect(validateRequest(body({ ...OK, setting: '' }))).toEqual(err);
    expect(validateRequest(body({ ...OK, setting: 'x'.repeat(301) }))).toEqual(err);
    expect(validateRequest(body({ ...OK, setting: 'x'.repeat(300) })).ok).toBe(true);
  });

  it('rejects unknown moods', () => {
    expect(validateRequest(body({ ...OK, mood: 'ecstatic' }))).toEqual({ ok: false, error: 'unknown mood "ecstatic"' });
  });

  it('rejects unknown or missing archetypes', () => {
    expect(validateRequest(body({ ...OK, archetypes: ['vendor', 'wizard'] }))).toEqual({ ok: false, error: 'unknown archetype "wizard"' });
    expect(validateRequest(body({ ...OK, archetypes: [] }))).toEqual({ ok: false, error: 'archetypes must be a non-empty array' });
  });

  it('rejects more than 40 barks, and counts or hours that are not small integers', () => {
    expect(validateRequest(body({ ...OK, count: 41 }))).toEqual({ ok: false, error: 'count must be an integer 1–40' });
    expect(validateRequest(body({ ...OK, count: 0 }))).toEqual({ ok: false, error: 'count must be an integer 1–40' });
    expect(validateRequest(body({ ...OK, count: 2.5 }))).toEqual({ ok: false, error: 'count must be an integer 1–40' });
    expect(validateRequest(body({ ...OK, hour: 24 }))).toEqual({ ok: false, error: 'hour must be an integer 0–23' });
  });

  it('rejects extra fields (the client sends a fixed whitelist)', () => {
    expect(validateRequest(body({ ...OK, save: {} }))).toEqual({ ok: false, error: 'unexpected field "save"' });
  });
});

describe('buildPrompt', () => {
  it('includes the mood, hour, archetypes and count, and asks for a JSON array of barks', () => {
    const p = buildPrompt(OK);
    expect(p).toContain('tense');
    expect(p).toContain('23:00');
    expect(p).toContain('vendor, kid');
    expect(p).toContain('40');
    expect(p).toMatch(/JSON/);
    expect(p).toMatch(/barks/);
  });

  it('puts the setting in the prompt', () => {
    expect(buildPrompt(OK)).toContain('Where: a cold market under a storage tower');
  });

  it('forbids game numbers and mechanics, matching the client sanitizer', () => {
    expect(buildPrompt(OK)).toMatch(/no numbers/i);
  });
});

describe('BARK_SCHEMA', () => {
  it('is a closed object holding an array of {archetype, text}', () => {
    expect(BARK_SCHEMA.required).toEqual(['barks']);
    expect(BARK_SCHEMA.additionalProperties).toBe(false);
    expect(BARK_SCHEMA.properties.barks.items.required).toEqual(['archetype', 'text']);
  });
});

describe('readBarks', () => {
  it('reads the barks array from the text block of a finished reply', () => {
    const reply = { stop_reason: 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text: '{"barks":[{"archetype":"kid","text":"Hi."}]}' }] };
    expect(readBarks(reply)).toEqual({ ok: true, barks: [{ archetype: 'kid', text: 'Hi.' }] });
  });

  it('reports a refusal, a truncated reply and unreadable text as errors', () => {
    expect(readBarks({ stop_reason: 'refusal', content: [] })).toEqual({ ok: false, error: 'model refused' });
    expect(readBarks({ stop_reason: 'max_tokens', content: [] })).toEqual({ ok: false, error: 'reply cut off at max_tokens' });
    expect(readBarks({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'not json' }] })).toEqual({ ok: false, error: 'reply is not JSON' });
    expect(readBarks({ stop_reason: 'end_turn', content: [] })).toEqual({ ok: false, error: 'reply has no text' });
  });
});
