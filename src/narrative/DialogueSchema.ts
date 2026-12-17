// The authored dialogue graph (brief §6) and its build-time validator. Every rule here exists to turn
// a content mistake into a build error instead of a stuck or broken conversation in play.
import { checkCondition, checkEffects, isObj, unknownFields, type ContentRefs } from '../content/refs.ts';
import type { Condition, Effects } from '../sim/types';

export type { ContentRefs } from '../content/refs';

export interface Choice {
  text: string;
  to: string;
  requires?: Condition;
  hiddenUntilMet?: boolean;
  once?: boolean;
}

export interface DialogueNode {
  speaker: string;
  text: string;
  portrait?: string;
  once?: boolean;
  else?: string;
  onEnter?: Effects;
  choices?: Choice[];
  route?: { if?: Condition; to: string }[];
  end?: boolean;
}

export interface DialogueGraph {
  id: string;
  nodes: Record<string, DialogueNode>;
}

export const START = 'start';

const NODE_FIELDS = ['speaker', 'text', 'portrait', 'once', 'else', 'onEnter', 'choices', 'route', 'end'];
const CHOICE_FIELDS = ['text', 'to', 'requires', 'hiddenUntilMet', 'once'];

export function validateDialogue(json: unknown, refs: ContentRefs): { ok: true; graph: DialogueGraph } | { ok: false; errors: string[] } {
  const errs: string[] = [];
  if (!isObj(json)) return { ok: false, errors: ['dialogue: must be an object with "id" and "nodes"'] };
  const gid = typeof json.id === 'string' ? json.id : '?';
  const g = `dialogue "${gid}"`;
  unknownFields(json, ['id', 'nodes'], g, errs);
  if (typeof json.id !== 'string' || !json.id) errs.push(`${g}: "id" must be a non-empty string`);
  if (!isObj(json.nodes)) return { ok: false, errors: [...errs, `${g}: "nodes" must be an object`] };
  const nodes = json.nodes;
  const ids = new Set(Object.keys(nodes));
  if (!ids.has(START)) errs.push(`${g}: no "${START}" node`);
  const edges = new Map<string, string[]>();

  for (const [id, raw] of Object.entries(nodes)) {
    const w = `${g} node "${id}"`;
    const out: string[] = [];
    edges.set(id, out);
    if (!isObj(raw)) {
      errs.push(`${w}: must be an object`);
      continue;
    }
    unknownFields(raw, NODE_FIELDS, w, errs);
    if (typeof raw.speaker !== 'string') errs.push(`${w}: "speaker" must be a string`);
    else if (!refs.speakers.has(raw.speaker)) errs.push(`${w}: unknown speaker "${raw.speaker}"`);
    if (typeof raw.text !== 'string' || !raw.text.trim()) errs.push(`${w}: "text" must be a non-empty string`);
    if (raw.portrait !== undefined && typeof raw.portrait !== 'string') errs.push(`${w}: "portrait" must be a string`);
    for (const b of ['once', 'end'] as const) if (raw[b] !== undefined && typeof raw[b] !== 'boolean') errs.push(`${w}: "${b}" must be a boolean`);
    if (raw.onEnter !== undefined) checkEffects(raw.onEnter, refs, `${w} onEnter`, errs);

    const link = (to: unknown, what: string): void => {
      if (typeof to !== 'string') errs.push(`${w}: ${what} "to" must be a string`);
      else if (!ids.has(to)) errs.push(`${w}: ${what} points at unknown node "${to}"`);
      else out.push(to);
    };

    if (raw.once === true) {
      if (raw.else === undefined) errs.push(`${w}: a once node needs an "else" node for repeat visits`);
    }
    if (raw.else !== undefined) link(raw.else, '"else"');

    let ungated = false;
    const choices = raw.choices;
    if (choices !== undefined) {
      if (!Array.isArray(choices) || choices.length === 0) errs.push(`${w}: "choices" must be a non-empty array`);
      else
        choices.forEach((c, i) => {
          const cw = `${w} choice ${i + 1}`;
          if (!isObj(c)) return void errs.push(`${cw}: must be an object`);
          unknownFields(c, CHOICE_FIELDS, cw, errs);
          if (typeof c.text !== 'string' || !c.text.trim()) errs.push(`${cw}: "text" must be a non-empty string`);
          link(c.to, `choice ${i + 1}`);
          if (c.requires !== undefined) checkCondition(c.requires, refs, `${cw} requires`, errs);
          for (const b of ['hiddenUntilMet', 'once'] as const) if (c[b] !== undefined && typeof c[b] !== 'boolean') errs.push(`${cw}: "${b}" must be a boolean`);
          if (c.hiddenUntilMet && c.requires === undefined) errs.push(`${cw}: "hiddenUntilMet" needs "requires"`);
          if (c.requires === undefined && c.once !== true) ungated = true;
        });
    }

    let fallback = false;
    const route = raw.route;
    if (route !== undefined) {
      if (!Array.isArray(route) || route.length === 0) errs.push(`${w}: "route" must be a non-empty array`);
      else {
        route.forEach((r, i) => {
          if (!isObj(r)) return void errs.push(`${w} route ${i + 1}: must be an object`);
          unknownFields(r, ['if', 'to'], `${w} route ${i + 1}`, errs);
          if (r.if !== undefined) checkCondition(r.if, refs, `${w} route ${i + 1} if`, errs);
          link(r.to, `route ${i + 1}`);
        });
        const last = route.at(-1);
        fallback = isObj(last) && last.if === undefined;
        if (!fallback) errs.push(`${w}: route needs an unconditional last branch`);
      }
    }

    const hasChoices = Array.isArray(choices) && choices.length > 0;
    if (!hasChoices && route === undefined && raw.end !== true) errs.push(`${w}: needs choices, a route or end: true`);
    if (hasChoices && !ungated && !fallback && raw.end !== true) errs.push(`${w}: every choice is gated and there is no route fallback (softlock)`);
  }

  // Without a start node, reachability is measured from the first node so the rest still gets checked.
  const entry = ids.has(START) ? START : [...ids][0];
  if (entry !== undefined) {
    const seen = new Set<string>([entry]);
    const queue = [entry];
    while (queue.length) for (const n of edges.get(queue.pop() as string) ?? []) if (!seen.has(n)) (seen.add(n), queue.push(n));
    for (const id of ids) if (!seen.has(id)) errs.push(`${g} node "${id}": unreachable from "${entry}"`);
  }

  return errs.length ? { ok: false, errors: errs } : { ok: true, graph: json as unknown as DialogueGraph };
}
