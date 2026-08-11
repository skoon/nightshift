/**
 * Dialogue graph content shape + a hand-rolled runtime validator.
 *
 * Content is authored as JSON matching `DialogueGraphDef` and validated with
 * `validateGraph` before being handed to `DialogueGraph` (see DialogueGraph.ts).
 * No JSON-schema dependency — the shape is small enough to check by hand.
 */

import type { Effects, Requirement } from '../sim/types';

export interface DialogueChoice {
  readonly text: string;
  /** Target node id. */
  readonly to: string;
  readonly requires?: Requirement;
  readonly effects?: Effects;
  /** Once chosen, this choice is never presented again this run. */
  readonly once?: boolean;
}

export interface DialogueNode {
  readonly id: string;
  readonly speaker: string;
  readonly portrait?: string;
  readonly text: string;
  /** Node is visitable (its effects fire) only once per run. */
  readonly once?: boolean;
  /** Applied exactly once, on entry into this node. */
  readonly effects?: Effects;
  readonly choices?: readonly DialogueChoice[];
  /** Auto-advance target, used when there are no choices. */
  readonly to?: string;
  /** Terminal node — conversation closes here. */
  readonly end?: boolean;
}

export interface DialogueGraphDef {
  readonly id: string;
  /** Id of the entry node. Must exist in `nodes`. */
  readonly start: string;
  readonly nodes: readonly DialogueNode[];
}

export type ValidateResult =
  | { ok: true; graph: DialogueGraphDef }
  | { ok: false; errors: string[] };

// --- type guards -----------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

function validateNumberRecord(v: unknown, path: string, errors: string[]): boolean {
  if (!isRecord(v)) {
    errors.push(`${path}: expected an object`);
    return false;
  }
  let ok = true;
  for (const [k, val] of Object.entries(v)) {
    if (!isNumber(val)) {
      errors.push(`${path}.${k}: expected number`);
      ok = false;
    }
  }
  return ok;
}

function validateEffects(v: unknown, path: string, errors: string[]): v is Effects {
  if (!isRecord(v)) {
    errors.push(`${path}: expected an object`);
    return false;
  }
  let ok = true;
  if (v.condition !== undefined && !isNumber(v.condition)) {
    errors.push(`${path}.condition: expected number`);
    ok = false;
  }
  if (v.energy !== undefined && !isNumber(v.energy)) {
    errors.push(`${path}.energy: expected number`);
    ok = false;
  }
  if (v.cred !== undefined && !isNumber(v.cred)) {
    errors.push(`${path}.cred: expected number`);
    ok = false;
  }
  if (v.clocks !== undefined && !validateNumberRecord(v.clocks, `${path}.clocks`, errors)) {
    ok = false;
  }
  if (v.flags !== undefined && !isStringArray(v.flags)) {
    errors.push(`${path}.flags: expected string[]`);
    ok = false;
  }
  return ok;
}

const RESOURCE_KINDS = new Set(['condition', 'energy', 'cred']);

function validateRequirement(v: unknown, path: string, errors: string[]): v is Requirement {
  if (!isRecord(v)) {
    errors.push(`${path}: expected an object`);
    return false;
  }
  let ok = true;
  if (v.clockAtLeast !== undefined && !validateNumberRecord(v.clockAtLeast, `${path}.clockAtLeast`, errors)) {
    ok = false;
  }
  if (v.clockAtMost !== undefined && !validateNumberRecord(v.clockAtMost, `${path}.clockAtMost`, errors)) {
    ok = false;
  }
  if (v.resourceAtLeast !== undefined) {
    if (!isRecord(v.resourceAtLeast)) {
      errors.push(`${path}.resourceAtLeast: expected an object`);
      ok = false;
    } else {
      for (const [k, val] of Object.entries(v.resourceAtLeast)) {
        if (!RESOURCE_KINDS.has(k)) {
          errors.push(`${path}.resourceAtLeast.${k}: unknown resource kind`);
          ok = false;
          continue;
        }
        if (!isNumber(val)) {
          errors.push(`${path}.resourceAtLeast.${k}: expected number`);
          ok = false;
        }
      }
    }
  }
  if (v.flags !== undefined && !isStringArray(v.flags)) {
    errors.push(`${path}.flags: expected string[]`);
    ok = false;
  }
  if (v.notFlags !== undefined && !isStringArray(v.notFlags)) {
    errors.push(`${path}.notFlags: expected string[]`);
    ok = false;
  }
  if (v.driveActive !== undefined && typeof v.driveActive !== 'string') {
    errors.push(`${path}.driveActive: expected string`);
    ok = false;
  }
  return ok;
}

function parseChoice(raw: unknown, path: string, errors: string[]): DialogueChoice | undefined {
  if (!isRecord(raw)) {
    errors.push(`${path}: expected an object`);
    return undefined;
  }
  let ok = true;
  if (typeof raw.text !== 'string') {
    errors.push(`${path}.text: expected string`);
    ok = false;
  }
  if (!isNonEmptyString(raw.to)) {
    errors.push(`${path}.to: expected a non-empty string`);
    ok = false;
  }
  let requires: Requirement | undefined;
  if (raw.requires !== undefined) {
    if (validateRequirement(raw.requires, `${path}.requires`, errors)) requires = raw.requires;
    else ok = false;
  }
  let effects: Effects | undefined;
  if (raw.effects !== undefined) {
    if (validateEffects(raw.effects, `${path}.effects`, errors)) effects = raw.effects;
    else ok = false;
  }
  let once: boolean | undefined;
  if (raw.once !== undefined) {
    if (typeof raw.once === 'boolean') once = raw.once;
    else {
      errors.push(`${path}.once: expected boolean`);
      ok = false;
    }
  }
  if (!ok) return undefined;
  return {
    text: raw.text as string,
    to: raw.to as string,
    ...(requires !== undefined ? { requires } : {}),
    ...(effects !== undefined ? { effects } : {}),
    ...(once !== undefined ? { once } : {}),
  };
}

function parseNode(raw: unknown, path: string, errors: string[]): DialogueNode | undefined {
  if (!isRecord(raw)) {
    errors.push(`${path}: expected an object`);
    return undefined;
  }
  let ok = true;
  if (!isNonEmptyString(raw.id)) {
    errors.push(`${path}.id: expected a non-empty string`);
    ok = false;
  }
  if (typeof raw.speaker !== 'string') {
    errors.push(`${path}.speaker: expected string`);
    ok = false;
  }
  if (typeof raw.text !== 'string') {
    errors.push(`${path}.text: expected string`);
    ok = false;
  }
  let portrait: string | undefined;
  if (raw.portrait !== undefined) {
    if (typeof raw.portrait === 'string') portrait = raw.portrait;
    else {
      errors.push(`${path}.portrait: expected string`);
      ok = false;
    }
  }
  let once: boolean | undefined;
  if (raw.once !== undefined) {
    if (typeof raw.once === 'boolean') once = raw.once;
    else {
      errors.push(`${path}.once: expected boolean`);
      ok = false;
    }
  }
  let effects: Effects | undefined;
  if (raw.effects !== undefined) {
    if (validateEffects(raw.effects, `${path}.effects`, errors)) effects = raw.effects;
    else ok = false;
  }
  let choices: DialogueChoice[] | undefined;
  if (raw.choices !== undefined) {
    if (!Array.isArray(raw.choices)) {
      errors.push(`${path}.choices: expected an array`);
      ok = false;
    } else {
      const parsed: DialogueChoice[] = [];
      raw.choices.forEach((c, j) => {
        const choice = parseChoice(c, `${path}.choices[${j}]`, errors);
        if (choice) parsed.push(choice);
        else ok = false;
      });
      choices = parsed;
    }
  }
  let to: string | undefined;
  if (raw.to !== undefined) {
    if (isNonEmptyString(raw.to)) to = raw.to;
    else {
      errors.push(`${path}.to: expected a non-empty string`);
      ok = false;
    }
  }
  let end: boolean | undefined;
  if (raw.end !== undefined) {
    if (typeof raw.end === 'boolean') end = raw.end;
    else {
      errors.push(`${path}.end: expected boolean`);
      ok = false;
    }
  }

  if (end !== true && (!choices || choices.length === 0) && to === undefined) {
    errors.push(`${path}: dead end — must be end:true, have choices, or have "to"`);
    ok = false;
  }

  if (!ok) return undefined;
  return {
    id: raw.id as string,
    speaker: raw.speaker as string,
    text: raw.text as string,
    ...(portrait !== undefined ? { portrait } : {}),
    ...(once !== undefined ? { once } : {}),
    ...(effects !== undefined ? { effects } : {}),
    ...(choices !== undefined ? { choices } : {}),
    ...(to !== undefined ? { to } : {}),
    ...(end !== undefined ? { end } : {}),
  };
}

/**
 * Validates an unknown value as a `DialogueGraphDef`. Returns every error
 * found (not just the first) so content authors can fix a graph in one pass.
 */
export function validateGraph(raw: unknown): ValidateResult {
  const errors: string[] = [];

  if (!isRecord(raw)) {
    return { ok: false, errors: ['graph: expected an object'] };
  }

  const id = isNonEmptyString(raw.id) ? raw.id : undefined;
  if (id === undefined) errors.push('graph.id: expected a non-empty string');

  const start = isNonEmptyString(raw.start) ? raw.start : undefined;
  if (start === undefined) errors.push('graph.start: expected a non-empty string');

  // Two authoring shapes are accepted. The canonical one is an array of nodes
  // that each carry their own `id`, because that is the only form in which a
  // duplicate id can survive JSON.parse and therefore be reported. The build
  // prompt's §6 example instead keys nodes by id, and the authored content in
  // src/content/district-01/dialogue/ is written that way — so an id-keyed
  // object is normalised into the array form here, taking each key as the id.
  // Duplicates are structurally impossible in that shape, which is exactly why
  // the array form remains canonical.
  let rawNodes: unknown[];
  if (Array.isArray(raw.nodes)) {
    rawNodes = raw.nodes;
  } else if (isRecord(raw.nodes)) {
    rawNodes = Object.entries(raw.nodes).map(([key, value]) =>
      isRecord(value) && value.id === undefined ? { ...value, id: key } : value,
    );
  } else {
    errors.push('graph.nodes: expected an array of nodes, or an object keyed by node id');
    return { ok: false, errors };
  }

  const nodes: DialogueNode[] = [];
  const seenIds = new Set<string>();
  rawNodes.forEach((rawNode, i) => {
    const node = parseNode(rawNode, `graph.nodes[${i}]`, errors);
    if (!node) return;
    if (seenIds.has(node.id)) {
      errors.push(`graph.nodes[${i}].id: duplicate node id "${node.id}"`);
      return;
    }
    seenIds.add(node.id);
    nodes.push(node);
  });

  // Dangling edges: any `to` (node-level or choice-level) that names a
  // nonexistent node id. This is the most important check per the spec.
  for (const node of nodes) {
    if (node.to !== undefined && !seenIds.has(node.to)) {
      errors.push(`graph.nodes["${node.id}"].to: points to nonexistent node "${node.to}"`);
    }
    node.choices?.forEach((choice, j) => {
      if (!seenIds.has(choice.to)) {
        errors.push(
          `graph.nodes["${node.id}"].choices[${j}].to: points to nonexistent node "${choice.to}"`,
        );
      }
    });
  }

  if (start !== undefined && !seenIds.has(start)) {
    errors.push(`graph.start: node "${start}" does not exist`);
  }

  // Reachability from start — only meaningful once start resolves to a real node.
  if (start !== undefined && seenIds.has(start)) {
    const byId = new Map(nodes.map((n) => [n.id, n] as const));
    const visited = new Set<string>();
    const queue: string[] = [start];
    while (queue.length > 0) {
      const nid = queue.shift() as string;
      if (visited.has(nid)) continue;
      visited.add(nid);
      const n = byId.get(nid);
      if (!n) continue;
      if (n.to !== undefined) queue.push(n.to);
      n.choices?.forEach((c) => queue.push(c.to));
    }
    for (const node of nodes) {
      if (!visited.has(node.id)) {
        errors.push(`graph.nodes["${node.id}"]: unreachable from start`);
      }
    }
  }

  if (errors.length > 0 || id === undefined || start === undefined) {
    return { ok: false, errors };
  }

  return { ok: true, graph: { id, start, nodes } };
}
