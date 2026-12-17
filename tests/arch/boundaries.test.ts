import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

// The sim (and, from M6, the dialogue graph) must run headless: no renderer, UI, world, three or howler,
// directly or through anything they import, and no DOM globals.
const ROOT = resolve(__dirname, '../..');
const FORBIDDEN_DIRS = ['src/render/', 'src/ui/', 'src/world/', 'src/game/', 'src/audio/'];
const FORBIDDEN_PACKAGES = ['three', 'howler'];

const IMPORT = /^\s*(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm;
const DOM = /\b(document|window)\s*[.[]/;

export function scanSource(path: string, src: string): { imports: string[]; problems: string[] } {
  const imports: string[] = [];
  const problems: string[] = [];
  const code = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const m of code.matchAll(IMPORT)) {
    const spec = m[1] ?? m[2];
    if (!spec) continue;
    const typeOnly = /^\s*(?:import|export)\s+type\s/.test(m[0]);
    if (FORBIDDEN_PACKAGES.some((p) => spec === p || spec.startsWith(`${p}/`))) problems.push(`${path} imports "${spec}"`);
    else if (spec.startsWith('.') && !typeOnly) imports.push(spec);
  }
  if (DOM.test(code)) problems.push(`${path} touches document/window`);
  return { imports, problems };
}

function resolveImport(from: string, spec: string): string | null {
  const base = resolve(dirname(from), spec);
  for (const p of [`${base}.ts`, join(base, 'index.ts'), base]) if (existsSync(p) && statSync(p).isFile()) return p;
  return null;
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });
}

function closure(entries: string[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop() as string;
    if (seen.has(file)) continue;
    seen.add(file);
    const rel = relative(ROOT, file).replaceAll('\\', '/');
    if (FORBIDDEN_DIRS.some((d) => rel.startsWith(d))) problems.push(`reaches ${rel}`);
    if (!file.endsWith('.ts')) continue;
    const scan = scanSource(rel, readFileSync(file, 'utf8'));
    problems.push(...scan.problems);
    for (const spec of scan.imports) {
      const target = resolveImport(file, spec);
      if (!target) problems.push(`${rel}: cannot resolve "${spec}"`);
      else queue.push(target);
    }
  }
  return problems;
}

describe('scanSource', () => {
  it('flags forbidden packages and DOM globals, and ignores comments and type-only imports', () => {
    expect(scanSource('x.ts', "import * as THREE from 'three';").problems).toHaveLength(1);
    expect(scanSource('x.ts', "import { Howl } from 'howler';").problems).toHaveLength(1);
    expect(scanSource('x.ts', 'const w = window.innerWidth;').problems).toHaveLength(1);
    expect(scanSource('x.ts', "const d = document['body'];").problems).toHaveLength(1);
    expect(scanSource('x.ts', '// window.foo is not used here').problems).toEqual([]);
    expect(scanSource('x.ts', "import type { A } from '../world/Player';").imports).toEqual([]);
    expect(scanSource('x.ts', "import { A } from '../world/Player';").imports).toEqual(['../world/Player']);
  });
});

describe('headless boundary', () => {
  it('keeps src/sim and the dialogue graph clear of render, UI, world, three, howler and the DOM', () => {
    const entries = walk(join(ROOT, 'src/sim'));
    const dialogue = join(ROOT, 'src/narrative/DialogueGraph.ts');
    if (existsSync(dialogue)) entries.push(dialogue);
    expect(entries.length).toBeGreaterThan(5);
    expect(closure(entries)).toEqual([]);
  });

  it('catches a forbidden module reached through an import chain', () => {
    expect(closure([join(ROOT, 'src/game/Game.ts')]).length).toBeGreaterThan(0);
  });
});
