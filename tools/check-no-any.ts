// Fails the build if `any` appears in a type position in committed code (brief §2).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOTS = ['src', 'tools', 'proxy', 'tests'];
const PATTERN = /(:\s*any\b|\bas\s+any\b|<any>|\bany\[\])/;
const EXT = /\.(ts|mts|mjs)$/;

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (EXT.test(name) && !p.endsWith('check-no-any.ts')) out.push(p);
  }
}

const files: string[] = [];
for (const r of ROOTS) {
  try {
    walk(r, files);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
}

const hits: string[] = [];
for (const f of files) {
  readFileSync(f, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (PATTERN.test(line)) hits.push(`${f}:${i + 1}: ${line.trim()}`);
    });
}

if (hits.length > 0) {
  console.error(`check-no-any: ${hits.length} use(s) of \`any\`:\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`check-no-any: ${files.length} files clean`);
