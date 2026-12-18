// Imported by the Vite config through tools/vite-plugin-content.ts, so local imports carry .ts extensions.
// Whole-content validation: slots, clocks, drives, locations, flags, speakers and every dialogue
// graph, cross-checked. Run by the Vite content plugin at build start and on content edits, and by
// the content tests. Returns every problem at once.
import { validateDialogue } from '../narrative/DialogueSchema.ts';
import { checkCondition, checkEffects, isObj, unknownFields, type ContentRefs } from './refs.ts';

export interface RawContent {
  flags: Record<string, string>;
  speakers: Record<string, unknown>;
  clocks: unknown[];
  drives: unknown[];
  slots: unknown[];
  locations: unknown[];
  dialogue: unknown[];
  interiors: unknown[];
  /** One entry per district folder (the build loader fills it; unit fixtures may leave it out). */
  districts?: RawDistrict[];
  /** Flag and speaker ids the loader saw in more than one folder, e.g. 'flag "met-x"'. */
  duplicates?: string[];
}

export interface RawDistrict {
  folder: string;
  meta: unknown;
  spawnPlot: unknown;
  /** The ids of the locations declared in this folder. */
  locations: string[];
}

const HEX = /^#[0-9a-f]{6}$/i;

function checkDistrict(d: RawDistrict, clocks: ReadonlySet<string>, locations: readonly unknown[], errs: string[]): void {
  const w = `district "${d.folder}"`;
  const m = d.meta;
  if (!isObj(m)) {
    errs.push(`${w}: meta must be an object`);
    return;
  }
  unknownFields(m, ['id', 'name', 'setting', 'moodClock', 'sky'], w, errs);
  if (m.id !== d.folder) errs.push(`${w}: meta id "${String(m.id)}" doesn't match its folder`);
  for (const k of ['name', 'setting'] as const) if (typeof m[k] !== 'string' || !m[k].trim()) errs.push(`${w}: "${k}" must be a non-empty string`);
  if (typeof m.moodClock !== 'string' || !clocks.has(m.moodClock)) errs.push(`${w}: unknown moodClock "${String(m.moodClock)}"`);
  const sky = m.sky;
  if (!isObj(sky)) errs.push(`${w}: "sky" must be an object`);
  else {
    unknownFields(sky, ['top', 'horizon', 'glow'], `${w} sky`, errs);
    for (const k of ['top', 'horizon', 'glow'] as const) if (typeof sky[k] !== 'string' || !HEX.test(sky[k])) errs.push(`${w}: sky.${k} must be a #rrggbb colour`);
  }
  if (typeof d.spawnPlot !== 'string' || !d.locations.includes(d.spawnPlot)) errs.push(`${w}: spawnPlot "${String(d.spawnPlot)}" is not one of its locations`);
  else {
    const loc = locations.find((l) => idOf(l) === d.spawnPlot);
    if (isObj(loc) && loc.interior !== null) errs.push(`${w}: spawnPlot "${d.spawnPlot}" has an interior; arrival must be on the street`);
  }
}

const idOf = (v: unknown): string => (isObj(v) && typeof v.id === 'string' ? v.id : '?');

function dupes(list: unknown[], kind: string, errs: string[]): void {
  const seen = new Set<string>();
  for (const v of list) {
    const id = idOf(v);
    if (seen.has(id)) errs.push(`duplicate ${kind} id "${id}"`);
    seen.add(id);
  }
}

export function validateContent(c: RawContent): string[] {
  const errs: string[] = [];
  const refs: ContentRefs = {
    clocks: new Set(c.clocks.map(idOf)),
    drives: new Set(c.drives.map(idOf)),
    flags: new Set(Object.keys(c.flags)),
    speakers: new Set(Object.keys(c.speakers)),
  };
  const locations = new Set(c.locations.map(idOf));
  const slotLocation = new Map<string, unknown>();
  const dialogueIds = new Set(c.dialogue.map(idOf));
  const interiorIds = new Set(c.interiors.map(idOf));
  for (const [list, kind] of [[c.clocks, 'clock'], [c.drives, 'drive'], [c.slots, 'slot'], [c.locations, 'location'], [c.dialogue, 'dialogue'], [c.interiors, 'interior']] as const) dupes(list, kind, errs);

  for (const k of c.clocks) {
    const w = `clock "${idOf(k)}"`;
    if (!isObj(k)) continue;
    unknownFields(k, ['id', 'label', 'segments', 'hidden', 'onFill'], w, errs);
    if (typeof k.label !== 'string') errs.push(`${w}: "label" must be a string`);
    if (!Number.isInteger(k.segments) || (k.segments as number) < 1) errs.push(`${w}: "segments" must be a positive integer`);
  }

  for (const d of c.drives) {
    const w = `drive "${idOf(d)}"`;
    if (!isObj(d)) continue;
    unknownFields(d, ['id', 'label', 'summary', 'clocks', 'unlockIf', 'completeWhen'], w, errs);
    if (!Array.isArray(d.clocks)) errs.push(`${w}: "clocks" must be an array`);
    else for (const id of d.clocks) if (!refs.clocks.has(id as string)) errs.push(`${w}: unknown clock "${String(id)}"`);
    if (d.unlockIf !== null) checkCondition(d.unlockIf, refs, `${w} unlockIf`, errs);
    checkCondition(d.completeWhen, refs, `${w} completeWhen`, errs);
  }

  for (const s of c.slots) {
    const w = `slot "${idOf(s)}"`;
    if (!isObj(s)) continue;
    unknownFields(s, ['id', 'location', 'label', 'risk', 'unlockIf', 'usesPerCycle', 'outcomes'], w, errs);
    slotLocation.set(idOf(s), s.location);
    if (!locations.has(s.location as string)) errs.push(`${w}: unknown location "${String(s.location)}"`);
    if (!['safe', 'standard', 'dangerous'].includes(s.risk as string)) errs.push(`${w}: risk must be safe, standard or dangerous`);
    if (s.unlockIf !== null) checkCondition(s.unlockIf, refs, `${w} unlockIf`, errs);
    if (s.usesPerCycle !== undefined && (!Number.isInteger(s.usesPerCycle) || (s.usesPerCycle as number) < 1)) errs.push(`${w}: "usesPerCycle" must be a positive integer`);
    const o = isObj(s.outcomes) ? s.outcomes : {};
    for (const band of ['positive', 'neutral', 'negative']) {
      const out = o[band];
      if (!isObj(out)) errs.push(`${w}: missing ${band} outcome`);
      else {
        checkEffects(out, refs, `${w} ${band}`, errs, ['text']);
        if (typeof out.text !== 'string' || !out.text.trim()) errs.push(`${w} ${band}: "text" must be a non-empty string`);
      }
    }
  }

  for (const l of c.locations) {
    const w = `location "${idOf(l)}"`;
    if (!isObj(l)) continue;
    unknownFields(l, ['id', 'name', 'blurb', 'plot', 'interior', 'speaker', 'dialogue', 'slots', 'shop'], w, errs);
    if (l.speaker !== null && !refs.speakers.has(l.speaker as string)) errs.push(`${w}: unknown speaker "${String(l.speaker)}"`);
    if (l.dialogue !== null && !dialogueIds.has(l.dialogue as string)) errs.push(`${w}: unknown dialogue "${String(l.dialogue)}"`);
    if (l.interior !== null && c.interiors.length && !interiorIds.has(l.interior as string)) errs.push(`${w}: unknown interior "${String(l.interior)}"`);
    for (const sid of Array.isArray(l.slots) ? l.slots : []) {
      if (!slotLocation.has(sid as string)) errs.push(`${w}: unknown slot "${String(sid)}"`);
      else if (slotLocation.get(sid as string) !== l.id) errs.push(`${w} lists slot "${String(sid)}" but the slot belongs to "${String(slotLocation.get(sid as string))}"`);
    }
    for (const item of Array.isArray(l.shop) ? l.shop : []) {
      const iw = `${w} shop item "${idOf(item)}"`;
      if (!isObj(item)) continue;
      if (typeof item.cost !== 'number' || item.cost < 0) errs.push(`${iw}: "cost" must be a non-negative number`);
      checkEffects(item.effects, refs, `${iw} effects`, errs);
    }
  }

  for (const g of c.dialogue) {
    const r = validateDialogue(g, refs);
    if (!r.ok) errs.push(...r.errors);
  }
  for (const d of c.districts ?? []) checkDistrict(d, refs.clocks, c.locations, errs);
  for (const dup of c.duplicates ?? []) errs.push(`duplicate ${dup} across districts`);
  return errs;
}
