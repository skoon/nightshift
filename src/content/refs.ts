// Structural checks shared by every content validator: conditions and effects must only name
// clocks, drives and flags the content declares. Pure, so build tooling and tests can run it.
import { parseClockDelta } from '../sim/Clocks.ts';

export interface ContentRefs {
  clocks: ReadonlySet<string>;
  drives: ReadonlySet<string>;
  flags: ReadonlySet<string>;
  speakers: ReadonlySet<string>;
}

export const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function unknownFields(o: Record<string, unknown>, allowed: readonly string[], where: string, errs: string[]): void {
  for (const k of Object.keys(o)) if (!allowed.includes(k)) errs.push(`${where}: unknown field "${k}"`);
}

const RESOURCES = ['condition', 'energy', 'cred'];

function optNumber(o: Record<string, unknown>, k: string, where: string, errs: string[]): void {
  if (o[k] !== undefined && typeof o[k] !== 'number') errs.push(`${where}: "${k}" must be a number`);
}

export function checkCondition(c: unknown, refs: ContentRefs, where: string, errs: string[]): void {
  if (!isObj(c)) {
    errs.push(`${where}: condition must be an object`);
    return;
  }
  if ('all' in c || 'any' in c) {
    const key = 'all' in c ? 'all' : 'any';
    unknownFields(c, [key], where, errs);
    const list = c[key];
    if (!Array.isArray(list)) errs.push(`${where}: "${key}" must be an array`);
    else list.forEach((x, i) => checkCondition(x, refs, `${where}.${key}[${i}]`, errs));
  } else if ('not' in c) {
    unknownFields(c, ['not'], where, errs);
    checkCondition(c.not, refs, `${where}.not`, errs);
  } else if ('clock' in c) {
    unknownFields(c, ['clock', 'min', 'max'], where, errs);
    if (typeof c.clock !== 'string' || !refs.clocks.has(c.clock)) errs.push(`${where}: unknown clock "${String(c.clock)}"`);
    optNumber(c, 'min', where, errs);
    optNumber(c, 'max', where, errs);
  } else if ('resource' in c) {
    unknownFields(c, ['resource', 'min', 'max'], where, errs);
    if (typeof c.resource !== 'string' || !RESOURCES.includes(c.resource)) errs.push(`${where}: unknown resource "${String(c.resource)}"`);
    optNumber(c, 'min', where, errs);
    optNumber(c, 'max', where, errs);
  } else if ('flag' in c) {
    unknownFields(c, ['flag', 'set'], where, errs);
    if (typeof c.flag !== 'string' || !refs.flags.has(c.flag)) errs.push(`${where}: undeclared flag "${String(c.flag)}"`);
    if (c.set !== undefined && typeof c.set !== 'boolean') errs.push(`${where}: "set" must be a boolean`);
  } else if ('drive' in c) {
    unknownFields(c, ['drive', 'status'], where, errs);
    if (typeof c.drive !== 'string' || !refs.drives.has(c.drive)) errs.push(`${where}: unknown drive "${String(c.drive)}"`);
    if (c.status !== 'active' && c.status !== 'complete') errs.push(`${where}: drive status must be "active" or "complete"`);
  } else errs.push(`${where}: condition has no recognised key`);
}

export function checkEffects(e: unknown, refs: ContentRefs, where: string, errs: string[], extra: readonly string[] = []): void {
  if (!isObj(e)) {
    errs.push(`${where}: effects must be an object`);
    return;
  }
  unknownFields(e, ['cred', 'energy', 'condition', 'clock', 'flags', 'clearFlags', ...extra], where, errs);
  for (const k of RESOURCES) optNumber(e, k, where, errs);
  if (e.clock !== undefined) {
    if (typeof e.clock !== 'string') errs.push(`${where}: "clock" must be a string`);
    else {
      try {
        const { id } = parseClockDelta(e.clock);
        if (!refs.clocks.has(id)) errs.push(`${where}: unknown clock "${id}"`);
      } catch (err) {
        errs.push(`${where}: ${(err as Error).message}`);
      }
    }
  }
  for (const k of ['flags', 'clearFlags'] as const) {
    const v = e[k];
    if (v === undefined) continue;
    if (!Array.isArray(v)) errs.push(`${where}: "${k}" must be an array`);
    else for (const f of v) if (typeof f !== 'string' || !refs.flags.has(f)) errs.push(`${where}: undeclared flag "${String(f)}"`);
  }
}
