// Pure snapshot → screen-model functions. The DOM views render these and nothing else, so every rule
// about what the player sees (ordering, hidden clocks, previews, lock reasons) is unit-tested here.
import { formatHour } from '../core/Clock';
import type { Interactable } from '../game/Interaction';
import type { GameEvents } from '../core/events';
import { describe as describeCondition } from '../sim/Conditions';
import { parseClockDelta } from '../sim/Clocks';
import { bandFor } from '../sim/DicePool';
import { slotBlock } from '../sim/Slots';
import type { Balance, Band, DriveStatus, Effects, Labels, Risk, SimContent, SimSnapshot } from '../sim/types';

export interface ClockRow {
  id: string;
  label: string;
  value: number;
  segments: boolean[];
}

export interface DriveRow {
  id: string;
  label: string;
  summary: string;
  status: DriveStatus;
  clocks: ClockRow[];
}

export interface HudModel {
  resources: { condition: number; conditionMax: number; energy: number; energyMax: number; cred: number };
  timeLabel: string;
  dice: { value: number; spent: boolean }[];
  canRoll: boolean;
  canEndShift: boolean;
  endShiftEmphasis: boolean;
  drives: DriveRow[];
}

const DRIVE_ORDER: Record<DriveStatus, number> = { active: 0, complete: 1, locked: 2 };

const humanize = (id: string): string => id.replaceAll('-', ' ');

export function makeLabels(content: SimContent, flags: Readonly<Record<string, string>> = {}): Labels {
  return {
    clock: (id) => content.clocks.find((c) => c.id === id)?.label ?? humanize(id),
    drive: (id) => content.drives.find((d) => d.id === id)?.label ?? humanize(id),
    flag: (id) => flags[id] ?? humanize(id),
  };
}

export function hudModel(s: SimSnapshot, content: SimContent, b: Balance): HudModel {
  const drives = content.drives
    .map((d, i): DriveRow & { i: number } => ({
      i,
      id: d.id,
      label: d.label,
      summary: d.summary,
      status: s.drives[d.id] ?? 'locked',
      clocks: d.clocks.flatMap((id) => {
        const c = s.clocks[id];
        if (!c) throw new Error(`hudModel: drive "${d.id}" names unknown clock "${id}"`);
        if (c.hidden) return [];
        const label = content.clocks.find((x) => x.id === id)?.label ?? id;
        return [{ id, label, value: c.value, segments: Array.from({ length: c.segments }, (_, k) => k < c.value) }];
      }),
    }))
    .sort((a, b) => DRIVE_ORDER[a.status] - DRIVE_ORDER[b.status] || a.i - b.i)
    .map(({ i: _i, ...row }) => row);
  return {
    resources: { ...s.resources, conditionMax: b.limits.conditionMax, energyMax: b.limits.energyMax },
    timeLabel: `Cycle ${s.cycle} · ${formatHour(s.hour)}`,
    dice: s.dice.map((d) => ({ ...d })),
    canRoll: s.phase === 'awaitingRoll',
    canEndShift: s.phase === 'shift',
    endShiftEmphasis: s.phase === 'shift' && s.dice.length > 0 && s.dice.every((d) => d.spent),
    drives,
  };
}

const sign = (n: number): string => (n < 0 ? `−${-n}` : `+${n}`);

/** Visible deltas of an outcome or shop item, e.g. ["+3 cred", "Kudo's trust +1"]. Hidden clocks stay hidden. */
export function formatEffects(e: Effects, content: SimContent, labels: Labels): string[] {
  const out: string[] = [];
  for (const k of ['cred', 'energy', 'condition'] as const) {
    const v = e[k];
    if (v) out.push(`${sign(v)} ${k}`);
  }
  if (e.clock) {
    const { id, delta } = parseClockDelta(e.clock);
    if (!content.clocks.find((c) => c.id === id)?.hidden) out.push(`${labels.clock(id)} ${sign(delta)}`);
  }
  return out;
}

export interface SlotRow {
  id: string;
  label: string;
  risk: Risk;
  locked: string | null;
  used: boolean;
  enabled: boolean;
  preview: Band | null;
}

export interface ShopRow {
  id: string;
  label: string;
  cost: number;
  affordable: boolean;
  effects: string[];
}

export interface SlotViewModel {
  id: string;
  name: string;
  blurb: string;
  rows: SlotRow[];
  shop: ShopRow[];
  dice: { value: number; spent: boolean }[];
  selectedDie: number | null;
  hint: string | null;
  talk: { speaker: string } | null;
}

export function slotViewModel(
  s: SimSnapshot,
  locationId: string,
  selectedDie: number | null,
  content: SimContent,
  b: Balance,
  labels: Labels,
): SlotViewModel {
  const loc = content.locations.find((l) => l.id === locationId);
  if (!loc) throw new Error(`slotViewModel: unknown location "${locationId}"`);
  const die = selectedDie === null ? undefined : s.dice[selectedDie];
  const live = die && !die.spent ? die : undefined;
  const inShift = s.phase === 'shift';
  const rows = loc.slots.map((id): SlotRow => {
    const slot = content.slots.find((x) => x.id === id);
    if (!slot) throw new Error(`slotViewModel: location "${loc.id}" lists unknown slot "${id}"`);
    const locked = slot.unlockIf && slotBlock({ ...slot, usesPerCycle: Infinity }, s) ? `needs ${describeCondition(slot.unlockIf, labels)}` : null;
    const used = !locked && slotBlock(slot, s) !== null;
    const open = !locked && !used;
    return {
      id,
      label: slot.label,
      risk: slot.risk,
      locked,
      used,
      enabled: open && inShift,
      preview: open && live ? bandFor(live.value, slot.risk, b.bands) : null,
    };
  });
  const shop = loc.shop.map((i) => ({ id: i.id, label: i.label, cost: i.cost, affordable: s.resources.cred >= i.cost, effects: formatEffects(i.effects, content, labels) }));
  let hint: string | null = null;
  if (s.phase === 'awaitingRoll' && rows.length) hint = 'Roll the dice to start your shift.';
  else if (s.phase === 'ended') hint = 'The run is over.';
  else if (inShift && rows.length && s.dice.every((d) => d.spent)) hint = 'No dice left this shift.';
  const talk = loc.speaker && loc.dialogue ? { speaker: loc.speaker } : null;
  return { id: loc.id, name: loc.name, blurb: loc.blurb, rows, shop, dice: s.dice.map((d) => ({ ...d })), selectedDie, hint, talk };
}

export interface UpkeepModel {
  title: string;
  rows: { label: string; before: number; after: number }[];
  starving: boolean;
  warning: string | null;
}

export function upkeepModel(e: GameEvents['sim:upkeep']): UpkeepModel {
  const starving = e.conditionLost > 0;
  return {
    title: `Shift ${e.cycle} ends`,
    rows: [
      { label: 'energy', before: e.before.energy, after: e.after.energy },
      { label: 'condition', before: e.before.condition, after: e.after.condition },
    ],
    starving,
    warning: starving ? `Running on empty: condition −${e.conditionLost}. Eat before the next shift ends.` : null,
  };
}

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The bottom-center prompt for what E will do. */
export function promptText(i: Interactable, content: SimContent, interiorNames: ReadonlyMap<string, string>): string {
  if (i.kind === 'npc') return `Talk to ${capitalize(i.speaker)}`;
  if (i.kind === 'location') {
    const loc = content.locations.find((l) => l.id === i.location);
    if (!loc) throw new Error(`promptText: unknown location "${i.location}"`);
    return loc.name;
  }
  if (i.target === 'exterior') return 'Leave';
  const name = interiorNames.get(i.target);
  if (!name) throw new Error(`promptText: unknown interior "${i.target}"`);
  return `Enter ${name}`;
}
