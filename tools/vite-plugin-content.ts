// Validates all district content at build start and whenever a content file changes in dev.
// Any problem fails the build with every message listed (plan Task 6.1).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { validateContent, type RawContent } from '../src/content/validate.ts';

const readJson = (path: string): unknown => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown;
  } catch (e) {
    throw new Error(`content: ${path} can't be parsed: ${(e as Error).message}`);
  }
};

const readDir = (dir: string): unknown[] =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => readJson(join(dir, f)));

const listFile = (dir: string): unknown[] => {
  const v = readJson(dir);
  if (!Array.isArray(v)) throw new Error(`content: ${dir} must be a JSON array`);
  return v;
};

const record = (path: string): Record<string, unknown> => {
  const v = readJson(path);
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(`content: ${path} must be a JSON object`);
  return v as Record<string, unknown>;
};

/** Every district-* folder under `root` plus shared/, concatenated for one cross-checked validation. */
export function loadRawContent(root: string): RawContent {
  const folders = readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name.startsWith('district-'))
    .map((e) => e.name)
    .sort();
  if (folders.length === 0) throw new Error(`content: no district-* folders in ${root}`);
  const raw: RawContent = { flags: {}, speakers: {}, clocks: [], drives: [], slots: [], locations: [], dialogue: [], interiors: [], districts: [], duplicates: [] };
  const merge = (into: Record<string, unknown>, from: Record<string, unknown>, kind: string): void => {
    for (const [k, v] of Object.entries(from)) {
      if (k in into) raw.duplicates?.push(`${kind} "${k}"`);
      into[k] = v;
    }
  };
  merge(raw.speakers, record(join(root, 'shared', 'speakers.json')), 'speaker');
  for (const name of folders) {
    const dir = join(root, name);
    merge(raw.flags, record(join(dir, 'flags.json')), 'flag');
    merge(raw.speakers, record(join(dir, 'speakers.json')), 'speaker');
    const locations = listFile(join(dir, 'locations.json'));
    raw.clocks.push(...listFile(join(dir, 'clocks.json')));
    raw.drives.push(...listFile(join(dir, 'drives.json')));
    raw.slots.push(...listFile(join(dir, 'slots.json')));
    raw.locations.push(...locations);
    raw.dialogue.push(...readDir(join(dir, 'dialogue')));
    raw.interiors.push(...readDir(join(dir, 'interiors')));
    const params = record(join(dir, 'district.json'));
    raw.districts?.push({
      folder: name,
      meta: readJson(join(dir, 'meta.json')),
      spawnPlot: params.spawnPlot,
      locations: locations.map((l) => (typeof l === 'object' && l !== null && 'id' in l ? String(l.id) : '?')),
    });
  }
  return raw;
}

export function contentErrors(dir: string): string[] {
  try {
    return validateContent(loadRawContent(dir));
  } catch (e) {
    return [(e as Error).message];
  }
}

export function contentPlugin(dir: string): Plugin {
  const report = (errs: string[]): string => `Content validation failed (${errs.length}):\n  ${errs.join('\n  ')}`;
  return {
    name: 'nightshift-content',
    buildStart() {
      const errs = contentErrors(dir);
      if (errs.length) this.error(report(errs));
    },
    handleHotUpdate(ctx) {
      if (!ctx.file.replaceAll('\\', '/').startsWith(dir.replaceAll('\\', '/'))) return;
      const errs = contentErrors(dir);
      if (errs.length) {
        ctx.server.config.logger.error(report(errs));
        ctx.server.ws.send({ type: 'error', err: { message: report(errs), stack: '' } });
        return [];
      }
    },
  };
}
