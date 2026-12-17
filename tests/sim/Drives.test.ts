import { describe, expect, it } from 'vitest';
import { driveStatus } from '../../src/sim/Drives';
import type { DriveDef, SimSnapshot } from '../../src/sim/types';

const def: DriveDef = {
  id: 'counter',
  label: 'A Seat at the Counter',
  summary: '',
  clocks: ['kudo-trust'],
  unlockIf: { flag: 'met-kudo' },
  completeWhen: { clock: 'kudo-trust', min: 6 },
};

const snap = (trust: number, flags: string[], counter: SimSnapshot['drives'][string] = 'locked'): SimSnapshot => ({
  cycle: 1,
  hour: 20,
  phase: 'shift',
  resources: { condition: 60, energy: 2, cred: 5 },
  dice: [],
  clocks: { 'kudo-trust': { value: trust, segments: 6, filled: trust >= 6, hidden: false } },
  drives: { counter },
  flags,
  slotUses: {},
  runEnded: null,
});

describe('driveStatus', () => {
  it('stays locked while unlockIf fails, even if completeWhen holds', () => {
    expect(driveStatus(def, snap(0, []))).toBe('locked');
    expect(driveStatus(def, snap(6, []))).toBe('locked');
  });

  it('is active once unlocked and complete when completeWhen holds', () => {
    expect(driveStatus(def, snap(3, ['met-kudo']))).toBe('active');
    expect(driveStatus(def, snap(6, ['met-kudo']))).toBe('complete');
  });

  it('treats a null unlockIf as unlocked', () => {
    expect(driveStatus({ ...def, unlockIf: null }, snap(0, []))).toBe('active');
  });

  it('keeps a completed drive complete', () => {
    expect(driveStatus(def, snap(0, [], 'complete'))).toBe('complete');
  });
});
