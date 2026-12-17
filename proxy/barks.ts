// Pure request/response handling for the bark proxy, kept apart from the HTTP server so it can be tested
// without a network or a key. Run by Node directly, so local imports carry .ts extensions.
import { ARCHETYPES, MAX_BARKS_PER_REQUEST, MOODS, type BarkRequest, type Mood } from '../src/narrative/barks.ts';

export const MAX_BODY_BYTES = 2048;
const FIELDS = ['mood', 'hour', 'archetypes', 'count'];

export type Validated = { ok: true; req: BarkRequest } | { ok: false; error: string };
export type Read = { ok: true; barks: unknown[] } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;

export function validateRequest(raw: string): Validated {
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return { ok: false, error: `body over ${MAX_BODY_BYTES} bytes` };
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'body is not JSON' };
  }
  if (!isObj(v)) return { ok: false, error: 'body must be an object' };
  const extra = Object.keys(v).find((k) => !FIELDS.includes(k));
  if (extra !== undefined) return { ok: false, error: `unexpected field "${extra}"` };
  if (!(MOODS as readonly unknown[]).includes(v.mood)) return { ok: false, error: `unknown mood "${String(v.mood)}"` };
  if (!isInt(v.hour, 0, 23)) return { ok: false, error: 'hour must be an integer 0–23' };
  if (!isInt(v.count, 1, MAX_BARKS_PER_REQUEST)) return { ok: false, error: `count must be an integer 1–${MAX_BARKS_PER_REQUEST}` };
  if (!Array.isArray(v.archetypes) || v.archetypes.length === 0) return { ok: false, error: 'archetypes must be a non-empty array' };
  const bad = v.archetypes.find((a) => !(ARCHETYPES as readonly unknown[]).includes(a));
  if (bad !== undefined) return { ok: false, error: `unknown archetype "${String(bad)}"` };
  return { ok: true, req: { mood: v.mood as Mood, hour: v.hour, archetypes: v.archetypes as string[], count: v.count } };
}

export const SYSTEM_PROMPT =
  'You write ambient street barks for NIGHTSHIFT, a game set in Lantern Sump: a rain-soaked neighborhood built in a drained dry dock below the tide line, ' +
  'kept dry by pumps a private utility bills by the liter. Barks are one-line things passers-by say or mutter: dry, wry, specific, grounded in the rain, ' +
  'the pumps, ratings, leases, noodles, the monorail and the sea on the other side of the wall. They are flavor only.';

export function buildPrompt(req: BarkRequest): string {
  return [
    `Write ${req.count} barks. Mood on the street: ${req.mood}. Time: ${String(req.hour).padStart(2, '0')}:00.`,
    `Spread them evenly across these speaker archetypes: ${req.archetypes.join(', ')}.`,
    'Each bark is one line, at most 90 characters, no line breaks.',
    'Use no numbers and never mention cred, dice, clocks or drives: barks must not hint at game mechanics, quests or anything the player needs.',
    'Return JSON: an object with a "barks" array of {"archetype", "text"} entries.',
  ].join('\n');
}

export const BARK_SCHEMA = {
  type: 'object',
  properties: {
    barks: {
      type: 'array',
      items: {
        type: 'object',
        properties: { archetype: { type: 'string' }, text: { type: 'string' } },
        required: ['archetype', 'text'],
        additionalProperties: false,
      },
    },
  },
  required: ['barks'],
  additionalProperties: false,
} as const;

interface ReplyLike {
  stop_reason: string | null;
  content: readonly { type: string; text?: string }[];
}

export function readBarks(reply: ReplyLike): Read {
  if (reply.stop_reason === 'refusal') return { ok: false, error: 'model refused' };
  if (reply.stop_reason === 'max_tokens') return { ok: false, error: 'reply cut off at max_tokens' };
  const text = reply.content.find((b) => b.type === 'text')?.text;
  if (text === undefined) return { ok: false, error: 'reply has no text' };
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { ok: false, error: 'reply is not JSON' };
  }
  if (!isObj(v) || !Array.isArray(v.barks)) return { ok: false, error: 'reply has no barks array' };
  return { ok: true, barks: v.barks };
}
