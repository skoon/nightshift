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

export function loadRawContent(dir: string): RawContent {
  return {
    flags: readJson(join(dir, 'flags.json')) as Record<string, string>,
    speakers: readJson(join(dir, 'speakers.json')) as Record<string, unknown>,
    clocks: readJson(join(dir, 'clocks.json')) as unknown[],
    drives: readJson(join(dir, 'drives.json')) as unknown[],
    slots: readJson(join(dir, 'slots.json')) as unknown[],
    locations: readJson(join(dir, 'locations.json')) as unknown[],
    dialogue: readDir(join(dir, 'dialogue')),
    interiors: readDir(join(dir, 'interiors')),
  };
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
