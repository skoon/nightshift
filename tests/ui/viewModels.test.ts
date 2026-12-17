import { describe, expect, it } from 'vitest';
import balance from '../../src/content/district-01/balance.json';
import type { Balance, SimContent, SimSnapshot } from '../../src/sim/types';
import { formatEffects, hudModel, makeLabels, promptText, slotViewModel, upkeepModel } from '../../src/ui/viewModels';

const B = balance as Balance;

const content: SimContent = {
  clocks: [
    { id: 'kudo-trust', label: "Kudo's trust", segments: 6 },
    { id: 'renewal', label: 'Stall renewal', segments: 4 },
    { id: 'heat', label: 'Heat', segments: 4, hidden: true },
    { id: 'intakes', label: 'Intakes cleared', segments: 6 },
  ],
  drives: [
    { id: 'locked-one', label: 'High Water', summary: 's3', clocks: ['intakes'], unlockIf: { flag: 'met-oye' }, completeWhen: { clock: 'intakes', min: 6 } },
    { id: 'done', label: 'Done', summary: 's2', clocks: ['renewal'], unlockIf: null, completeWhen: { clock: 'renewal', min: 4 } },
    { id: 'counter', label: 'A Seat at the Counter', summary: 's1', clocks: ['kudo-trust', 'heat'], unlockIf: null, completeWhen: { clock: 'kudo-trust', min: 6 } },
  ],
  slots: [
    {
      id: 'dishes',
      location: 'kudo-stand',
      label: 'Wash dishes',
      risk: 'safe',
      unlockIf: null,
      outcomes: { positive: { cred: 3, clock: 'kudo-trust:+1', text: 'p' }, neutral: { cred: 1, text: 'n' }, negative: { energy: -1, text: 'x' } },
    },
    {
      id: 'deliver',
      location: 'kudo-stand',
      label: 'Run deliveries',
      risk: 'standard',
      unlockIf: null,
      outcomes: { positive: { text: 'p' }, neutral: { text: 'n' }, negative: { text: 'x' } },
    },
    {
      id: 'back',
      location: 'kudo-stand',
      label: 'Back room',
      risk: 'dangerous',
      unlockIf: { clock: 'kudo-trust', min: 4 },
      outcomes: { positive: { text: 'p' }, neutral: { text: 'n' }, negative: { text: 'x' } },
    },
    {
      id: 'elsewhere',
      location: 'pump-station',
      label: 'Elsewhere',
      risk: 'safe',
      unlockIf: null,
      outcomes: { positive: { text: 'p' }, neutral: { text: 'n' }, negative: { text: 'x' } },
    },
  ],
  locations: [
    {
      id: 'kudo-stand',
      name: "Kudo's Counter",
      blurb: 'Six stools.',
      plot: 'stall',
      interior: null,
      speaker: 'kudo',
      dialogue: null,
      slots: ['dishes', 'deliver', 'back'],
      shop: [{ id: 'bowl', label: 'Bowl of noodles', cost: 4, effects: { energy: 2 } }],
    },
  ],
};

const snap = (over: Partial<SimSnapshot> = {}): SimSnapshot => ({
  cycle: 3,
  hour: 26,
  phase: 'shift',
  resources: { condition: 60, energy: 2, cred: 3 },
  dice: [
    { value: 2, spent: false },
    { value: 5, spent: true },
  ],
  clocks: {
    'kudo-trust': { value: 2, segments: 6, filled: false, hidden: false },
    renewal: { value: 4, segments: 4, filled: true, hidden: false },
    heat: { value: 1, segments: 4, filled: false, hidden: true },
    intakes: { value: 0, segments: 6, filled: false, hidden: false },
  },
  drives: { 'locked-one': 'locked', done: 'complete', counter: 'active' },
  flags: [],
  slotUses: {},
  runEnded: null,
  ...over,
});

const labels = makeLabels(content);

describe('hudModel', () => {
  it('formats the cycle and hour, wrapping past midnight', () => {
    expect(hudModel(snap(), content, B).timeLabel).toBe('Cycle 3 · 02:00');
    expect(hudModel(snap({ hour: 20, cycle: 1 }), content, B).timeLabel).toBe('Cycle 1 · 20:00');
  });

  it('orders drives active, complete, locked and leaves hidden clocks out', () => {
    const m = hudModel(snap(), content, B);
    expect(m.drives.map((d) => d.id)).toEqual(['counter', 'done', 'locked-one']);
    expect(m.drives[0]?.clocks.map((c) => c.id)).toEqual(['kudo-trust']);
    expect(m.drives[0]?.clocks[0]?.segments).toEqual([true, true, false, false, false, false]);
  });

  it('emphasises End shift only when every die is spent during a shift', () => {
    expect(hudModel(snap(), content, B).endShiftEmphasis).toBe(false);
    const allSpent = snap({ dice: [{ value: 2, spent: true }] });
    expect(hudModel(allSpent, content, B).endShiftEmphasis).toBe(true);
    expect(hudModel(snap({ phase: 'awaitingRoll', dice: [] }), content, B).endShiftEmphasis).toBe(false);
  });

  it('offers the roll only while awaiting it, and carries resources with their limits', () => {
    expect(hudModel(snap({ phase: 'awaitingRoll', dice: [] }), content, B).canRoll).toBe(true);
    const m = hudModel(snap(), content, B);
    expect(m.canRoll).toBe(false);
    expect(m.canEndShift).toBe(true);
    expect(m.resources).toEqual({ condition: 60, conditionMax: 100, energy: 2, energyMax: 5, cred: 3 });
  });
});

describe('slotViewModel', () => {
  it('lists the location slots with a describe() reason when locked', () => {
    const m = slotViewModel(snap(), 'kudo-stand', null, content, B, labels);
    expect(m.name).toBe("Kudo's Counter");
    expect(m.rows.map((r) => r.id)).toEqual(['dishes', 'deliver', 'back']);
    expect(m.rows[2]?.locked).toBe("needs Kudo's trust 4+");
    expect(m.rows[0]?.locked).toBeNull();
  });

  it('previews the band for the selected die per slot risk', () => {
    const m = slotViewModel(snap(), 'kudo-stand', 0, content, B, labels);
    expect(m.rows[0]?.preview).toBe('neutral');
    expect(m.rows[1]?.preview).toBe('negative');
    expect(m.rows[2]?.preview).toBeNull();
  });

  it('previews nothing without a selected unspent die', () => {
    expect(slotViewModel(snap(), 'kudo-stand', null, content, B, labels).rows[0]?.preview).toBeNull();
    expect(slotViewModel(snap(), 'kudo-stand', 1, content, B, labels).rows[0]?.preview).toBeNull();
  });

  it('disables a slot used up this shift and every slot outside a shift', () => {
    const used = slotViewModel(snap({ slotUses: { dishes: 1 } }), 'kudo-stand', 0, content, B, labels);
    expect(used.rows[0]?.used).toBe(true);
    expect(used.rows[0]?.preview).toBeNull();
    expect(used.rows[0]?.enabled).toBe(false);
    expect(used.rows[1]?.enabled).toBe(true);
    const before = slotViewModel(snap({ phase: 'awaitingRoll', dice: [] }), 'kudo-stand', null, content, B, labels);
    expect(before.rows.every((r) => !r.enabled)).toBe(true);
    expect(before.hint).toMatch(/roll/i);
  });

  it('marks shop items affordable or not, with their effects', () => {
    const m = slotViewModel(snap(), 'kudo-stand', null, content, B, labels);
    expect(m.shop).toEqual([{ id: 'bowl', label: 'Bowl of noodles', cost: 4, affordable: false, effects: ['+2 energy'] }]);
    expect(slotViewModel(snap({ resources: { condition: 60, energy: 2, cred: 4 } }), 'kudo-stand', null, content, B, labels).shop[0]?.affordable).toBe(true);
  });

  it('offers a talk entry when the location has a speaker with a dialogue', () => {
    expect(slotViewModel(snap(), 'kudo-stand', null, content, B, labels).talk).toBeNull();
    const talky = { ...content, locations: [{ ...content.locations[0]!, dialogue: 'kudo' }] };
    expect(slotViewModel(snap(), 'kudo-stand', null, talky, B, labels).talk).toEqual({ speaker: 'kudo' });
  });

  it('throws for an unknown location or a slot id the content lacks', () => {
    expect(() => slotViewModel(snap(), 'nope', null, content, B, labels)).toThrow(/nope/);
    const broken = { ...content, locations: [{ ...content.locations[0]!, slots: ['ghost'] }] };
    expect(() => slotViewModel(snap(), 'kudo-stand', null, broken, B, labels)).toThrow(/ghost/);
  });
});

describe('formatEffects', () => {
  it('signs resource and clock deltas and hides hidden clocks', () => {
    expect(formatEffects({ cred: 3, energy: -1, condition: 5 }, content, labels)).toEqual(['+3 cred', '−1 energy', '+5 condition']);
    expect(formatEffects({ clock: 'kudo-trust:+1' }, content, labels)).toEqual(["Kudo's trust +1"]);
    expect(formatEffects({ clock: 'heat:+1' }, content, labels)).toEqual([]);
    expect(formatEffects({ text: 'x' } as never, content, labels)).toEqual([]);
  });
});

describe('upkeepModel', () => {
  it('shows before and after and warns when starving', () => {
    const fed = upkeepModel({ cycle: 2, energyLost: 1, conditionLost: 0, before: { condition: 60, energy: 3, cred: 5 }, after: { condition: 60, energy: 2, cred: 5 } });
    expect(fed.title).toBe('Shift 2 ends');
    expect(fed.rows).toEqual([
      { label: 'energy', before: 3, after: 2 },
      { label: 'condition', before: 60, after: 60 },
    ]);
    expect(fed.starving).toBe(false);
    const hungry = upkeepModel({ cycle: 3, energyLost: 1, conditionLost: 10, before: { condition: 60, energy: 1, cred: 5 }, after: { condition: 50, energy: 0, cred: 5 } });
    expect(hungry.starving).toBe(true);
    expect(hungry.warning).toMatch(/condition/i);
  });
});

describe('promptText', () => {
  const interiors = new Map([['clinic', "Doc Ide's Clinic"]]);
  it('names what E will do', () => {
    expect(promptText({ kind: 'npc', speaker: 'kudo', location: 'kudo-stand', x: 0, z: 0 }, content, interiors)).toBe('Talk to Kudo');
    expect(promptText({ kind: 'location', location: 'kudo-stand', x: 0, z: 0 }, content, interiors)).toBe("Kudo's Counter");
    expect(promptText({ kind: 'door', target: 'clinic', x: 0, z: 0, plot: null }, content, interiors)).toBe("Enter Doc Ide's Clinic");
    expect(promptText({ kind: 'door', target: 'exterior', x: 0, z: 0, plot: null }, content, interiors)).toBe('Leave');
  });

  it('throws for names the content lacks', () => {
    expect(() => promptText({ kind: 'location', location: 'nope', x: 0, z: 0 }, content, interiors)).toThrow(/nope/);
    expect(() => promptText({ kind: 'door', target: 'nope', x: 0, z: 0, plot: null }, content, interiors)).toThrow(/nope/);
  });
});
