import { describe, expect, it } from 'vitest';
import { canSpendDieOnSlot, formatEffects, slotGateReason } from '../../src/ui/SlotView';
import type { ClockDef, DriveDef, RunState, SlotDef } from '../../src/sim/types';

function freshState(overrides: Partial<RunState> = {}): RunState {
  return {
    version: 1,
    cycle: 1,
    condition: 100,
    energy: 5,
    cred: 0,
    dice: [3, 5],
    clocks: {},
    flags: [],
    slotUses: {},
    completedDrives: [],
    dialogue: {},
    ended: null,
    ...overrides,
  };
}

const CLOCKS: readonly ClockDef[] = [{ id: 'kudo-trust', label: 'Trust with Kudo', segments: 8 }];
const DRIVES: readonly DriveDef[] = [];

const safeSlot: SlotDef = {
  id: 'safe-slot',
  location: 'kudo-noodle',
  label: 'Wash dishes',
  risk: 'safe',
  unlockIf: null,
  outcomes: {
    positive: { cred: 3, text: 'good' },
    neutral: { cred: 1, text: 'fine' },
    negative: { energy: -1, text: 'bad' },
  },
};

describe('slotGateReason', () => {
  it('is unlocked (null) when unlockIf is null', () => {
    expect(slotGateReason(freshState(), safeSlot, DRIVES, CLOCKS)).toBeNull();
  });

  it('names the missing flag when gated on a flag', () => {
    const gated: SlotDef = { ...safeSlot, unlockIf: { flags: ['met-kudo'] } };
    const reason = slotGateReason(freshState(), gated, DRIVES, CLOCKS);
    expect(reason).not.toBeNull();
    expect(reason).toMatch(/talk to someone/i);

    const unlocked = slotGateReason(freshState({ flags: ['met-kudo'] }), gated, DRIVES, CLOCKS);
    expect(unlocked).toBeNull();
  });

  it('reports the specific clock and target when gated on clockAtLeast', () => {
    const gated: SlotDef = { ...safeSlot, unlockIf: { clockAtLeast: { 'kudo-trust': 3 } } };
    const reason = slotGateReason(freshState({ clocks: { 'kudo-trust': 1 } }), gated, DRIVES, CLOCKS);
    expect(reason).toBe('Needs Trust with Kudo 1/3');

    const unlocked = slotGateReason(freshState({ clocks: { 'kudo-trust': 3 } }), gated, DRIVES, CLOCKS);
    expect(unlocked).toBeNull();
  });

  it('reports resource shortfall when gated on resourceAtLeast', () => {
    const gated: SlotDef = { ...safeSlot, unlockIf: { resourceAtLeast: { cred: 10 } } };
    const reason = slotGateReason(freshState({ cred: 4 }), gated, DRIVES, CLOCKS);
    expect(reason).toBe('Needs cred 4/10');
  });

  it('reports used-up once the uses cap is hit, before checking unlockIf', () => {
    const capped: SlotDef = { ...safeSlot, uses: 1, unlockIf: null };
    const reason = slotGateReason(freshState({ slotUses: { 'safe-slot': 1 } }), capped, DRIVES, CLOCKS);
    expect(reason).toMatch(/used up/i);
    expect(slotGateReason(freshState({ slotUses: { 'safe-slot': 0 } }), capped, DRIVES, CLOCKS)).toBeNull();
  });
});

describe('canSpendDieOnSlot', () => {
  it('is legal for an unlocked slot and a die index within range', () => {
    const state = freshState({ dice: [2, 4, 6] });
    expect(canSpendDieOnSlot(state, safeSlot, DRIVES, 0)).toBe(true);
    expect(canSpendDieOnSlot(state, safeSlot, DRIVES, 2)).toBe(true);
  });

  it('is illegal for an out-of-range die index', () => {
    const state = freshState({ dice: [2] });
    expect(canSpendDieOnSlot(state, safeSlot, DRIVES, 1)).toBe(false);
    expect(canSpendDieOnSlot(state, safeSlot, DRIVES, -1)).toBe(false);
  });

  it('is illegal on a locked slot even with a valid die index', () => {
    const gated: SlotDef = { ...safeSlot, unlockIf: { flags: ['met-kudo'] } };
    const state = freshState({ dice: [3] });
    expect(canSpendDieOnSlot(state, gated, DRIVES, 0)).toBe(false);
  });

  it('is illegal once uses are exhausted', () => {
    const capped: SlotDef = { ...safeSlot, uses: 1 };
    const state = freshState({ dice: [3], slotUses: { 'safe-slot': 1 } });
    expect(canSpendDieOnSlot(state, capped, DRIVES, 0)).toBe(false);
  });
});

describe('formatEffects', () => {
  it('summarizes resource and clock deltas with signs', () => {
    expect(formatEffects({ cred: 3, energy: -1 }, CLOCKS)).toBe('-1 energy · +3 cred');
    expect(formatEffects({ clocks: { 'kudo-trust': 1 } }, CLOCKS)).toBe('+1 Trust with Kudo');
  });

  it('falls back to a placeholder for an empty effects bag', () => {
    expect(formatEffects({}, CLOCKS)).toBe('nothing');
  });
});
