// Content conditions (slot unlocks, drive gates, dialogue routes) evaluated against a snapshot.
import type { Condition, Labels, SimSnapshot } from './types';

const inRange = (v: number, min?: number, max?: number): boolean => (min === undefined || v >= min) && (max === undefined || v <= max);

export function evaluate(c: Condition, s: SimSnapshot): boolean {
  if ('all' in c) return c.all.every((x) => evaluate(x, s));
  if ('any' in c) return c.any.some((x) => evaluate(x, s));
  if ('not' in c) return !evaluate(c.not, s);
  if ('clock' in c) {
    const clock = s.clocks[c.clock];
    if (!clock) throw new Error(`Conditions: unknown clock "${c.clock}"`);
    return inRange(clock.value, c.min, c.max);
  }
  if ('resource' in c) return inRange(s.resources[c.resource], c.min, c.max);
  if ('flag' in c) return s.flags.includes(c.flag) === (c.set ?? true);
  const status = s.drives[c.drive];
  if (!status) throw new Error(`Conditions: unknown drive "${c.drive}"`);
  return status === c.status;
}

function range(label: string, min?: number, max?: number, unit = ''): string {
  if (min !== undefined && max !== undefined) return `${label} ${min}–${max}${unit}`;
  if (min !== undefined) return `${label} ${min}+${unit}`;
  if (max !== undefined) return `${label} ${max} or less${unit}`;
  return label;
}

function part(c: Condition, labels: Labels): string {
  const s = describe(c, labels);
  return 'all' in c || 'any' in c ? `(${s})` : s;
}

/** Player-facing text for a requirement, e.g. "Kudo's trust 4+". */
export function describe(c: Condition, labels: Labels): string {
  if ('all' in c) return c.all.map((x) => part(x, labels)).join(' and ');
  if ('any' in c) return c.any.map((x) => part(x, labels)).join(' or ');
  if ('not' in c) return `not (${describe(c.not, labels)})`;
  if ('clock' in c) return range(labels.clock(c.clock), c.min, c.max);
  if ('resource' in c) {
    if (c.min !== undefined && c.max === undefined) return `${c.min}+ ${c.resource}`;
    return range(c.resource, c.min, c.max);
  }
  if ('flag' in c) return (c.set ?? true) ? labels.flag(c.flag) : `not ${labels.flag(c.flag)}`;
  return `${labels.drive(c.drive)} ${c.status}`;
}
