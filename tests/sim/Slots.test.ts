import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { availableSlots, spendDie } from '../../src/sim/Slots';
import { RISK_BANDS } from '../../src/sim/types';
import type { ClockDef, DriveDef, OutcomeBand, RiskTier, RunState, SlotDef } from '../../src/sim/types';

function outcomeSet(): Record<OutcomeBand, { text: string }> {
  return {
    negative: { text: 'bad' },
    neutral: { text: 'meh' },
    positive: { text: 'good' },
  };
}

const clockDefs: ClockDef[] = [{ id: 'trust', label: 'Trust', segments: 5 }];
const driveDefs: DriveDef[] = [];

function freshState(dice: number[] = [1, 2, 3]): RunState {
  return {
    version: 1,
    cycle: 1,
    condition: 100,
    energy: 5,
    cred: 0,
    dice,
    clocks: {},
    flags: [],
    slotUses: {},
    completedDrives: [],
    dialogue: {},
    ended: null,
  };
}

describe('dice-band mapping (RISK_BANDS)', () => {
  const expected: Record<RiskTier, OutcomeBand[]> = {
    safe: ['negative', 'neutral', 'neutral', 'neutral', 'positive', 'positive'],
    standard: ['negative', 'negative', 'neutral', 'neutral', 'positive', 'positive'],
    dangerous: ['negative', 'negative', 'negative', 'neutral', 'neutral', 'positive'],
  };

  for (const tier of Object.keys(expected) as RiskTier[]) {
    for (let value = 1; value <= 6; value++) {
      it(`${tier} die=${value} -> ${expected[tier][value - 1]}`, () => {
        expect(RISK_BANDS[tier][value - 1]).toBe(expected[tier][value - 1]);
      });
    }
  }
});

describe('availableSlots', () => {
  it('filters by location, unlockIf and uses cap', () => {
    const slots: SlotDef[] = [
      {
        id: 'a',
        location: 'loc-1',
        label: 'A',
        risk: 'safe',
        unlockIf: null,
        outcomes: outcomeSet(),
      },
      {
        id: 'b',
        location: 'loc-1',
        label: 'B (locked)',
        risk: 'safe',
        unlockIf: { flags: ['has-key'] },
        outcomes: outcomeSet(),
      },
      {
        id: 'c',
        location: 'loc-2',
        label: 'C (other location)',
        risk: 'safe',
        unlockIf: null,
        outcomes: outcomeSet(),
      },
      {
        id: 'd',
        location: 'loc-1',
        label: 'D (exhausted)',
        risk: 'safe',
        unlockIf: null,
        uses: 1,
        outcomes: outcomeSet(),
      },
    ];
    const state = freshState();
    state.slotUses.d = 1;

    const ids = availableSlots(state, slots, driveDefs, 'loc-1').map((s) => s.id);
    expect(ids).toEqual(['a']);

    state.flags.push('has-key');
    const idsUnlocked = availableSlots(state, slots, driveDefs, 'loc-1').map((s) => s.id);
    expect(idsUnlocked).toEqual(['a', 'b']);
  });
});

describe('spendDie', () => {
  const slot: SlotDef = {
    id: 'noodle-dishwash',
    location: 'kudo-noodle',
    label: 'Wash dishes',
    risk: 'standard',
    unlockIf: null,
    outcomes: {
      positive: { text: 'great', cred: 3, clocks: { trust: 1 } },
      neutral: { text: 'fine', cred: 1 },
      negative: { text: 'bad', energy: -1, flags: ['exhausted'] },
    },
  };

  it('applies the band outcome, consumes the die, and emits die:spent', () => {
    const state = freshState([5]); // standard tier, die=5 -> positive
    const bus = new EventBus();
    const spent: unknown[] = [];
    bus.on('die:spent', (p) => spent.push(p));

    spendDie(state, bus, [slot], clockDefs, driveDefs, 'noodle-dishwash', 0);

    expect(state.cred).toBe(3);
    expect(state.clocks.trust).toBe(1);
    expect(state.dice).toEqual([]);
    expect(state.slotUses['noodle-dishwash']).toBe(1);
    expect(spent).toEqual([{ slot: 'noodle-dishwash', value: 5, band: 'positive' }]);
  });

  it('applies negative-band flags without duplicating them', () => {
    const state = freshState([1, 1]); // standard tier, die=1 -> negative
    const bus = new EventBus();

    spendDie(state, bus, [slot], clockDefs, driveDefs, 'noodle-dishwash', 0);
    // second die also negative; re-spend on the (now-unused-cap-free) same slot
    spendDie(state, bus, [slot], clockDefs, driveDefs, 'noodle-dishwash', 0);

    expect(state.flags).toEqual(['exhausted']);
    expect(state.energy).toBe(3); // 5 - 1 - 1
  });

  it('throws on unknown slot id', () => {
    const state = freshState([1]);
    const bus = new EventBus();
    expect(() => spendDie(state, bus, [slot], clockDefs, driveDefs, 'no-such-slot', 0)).toThrow();
  });

  it('throws on out-of-range die index', () => {
    const state = freshState([1]);
    const bus = new EventBus();
    expect(() => spendDie(state, bus, [slot], clockDefs, driveDefs, 'noodle-dishwash', 5)).toThrow(RangeError);
  });

  it('throws when the slot is locked', () => {
    const lockedSlot: SlotDef = { ...slot, id: 'locked', unlockIf: { flags: ['nope'] } };
    const state = freshState([1]);
    const bus = new EventBus();
    expect(() => spendDie(state, bus, [lockedSlot], clockDefs, driveDefs, 'locked', 0)).toThrow();
  });

  it('throws when the slot has no uses left', () => {
    const cappedSlot: SlotDef = { ...slot, id: 'capped', uses: 1 };
    const state = freshState([1]);
    state.slotUses.capped = 1;
    const bus = new EventBus();
    expect(() => spendDie(state, bus, [cappedSlot], clockDefs, driveDefs, 'capped', 0)).toThrow();
  });
});
