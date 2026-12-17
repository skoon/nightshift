// Counts the authored dialogue: every node's text and every choice's text (plan Task 6.5).
// `npm run wordcount` prints a per-graph table; the content test asserts the total.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const words = (s: string): number => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

interface RawGraph {
  id: string;
  nodes: Record<string, { text: string; choices?: { text: string }[] }>;
}

export function graphWords(g: RawGraph): number {
  let n = 0;
  for (const node of Object.values(g.nodes)) {
    n += words(node.text);
    for (const c of node.choices ?? []) n += words(c.text);
  }
  return n;
}

export function dialogueWordCounts(dir: string): { id: string; words: number }[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as RawGraph)
    .map((g) => ({ id: g.id, words: graphWords(g) }));
}

if (import.meta.main) {
  const rows = dialogueWordCounts(resolve(import.meta.dirname, '../src/content/district-01/dialogue'));
  for (const r of rows) console.log(`${r.id.padEnd(18)} ${String(r.words).padStart(5)}`);
  console.log(`${'total'.padEnd(18)} ${String(rows.reduce((a, r) => a + r.words, 0)).padStart(5)}`);
}
