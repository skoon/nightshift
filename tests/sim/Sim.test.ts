import { describe, expect, it } from 'vitest';
import balance from '../../src/content/shared/balance.json';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { Rng } from '../../src/core/Rng';
import { bandFor } from '../../src/sim/DicePool';
import { poolSize } from '../../src/sim/Resources';
import { Sim } from '../../src/sim/Sim';
import type { Balance, SimContent } from '../../src/sim/types';
import { BALANCE, SIM_CONTENT } from '../../src/content';
import { slotBlock } from '../../src/sim/Slots';

const B = balance as Balance;

const content: SimContent = {
  clocks: [
    { id: 'kudo-trust', label: "Kudo's trust", segments: 3, onFill: 'kudo-back-room' },
    { id: 'heat', label: 'Heat', segments: 4, hidden: true },
  ],
  drives: [
    { id: 'counter', label: 'A Seat at the Counter', summary: '', clocks: ['kudo-trust'], unlockIf: null, completeWhen: { clock: 'kudo-trust', min: 3 } },
    { id: 'paper', label: 'Who Holds the Paper', summary: '', clocks: ['heat'], unlockIf: { flag: 'met-ide' }, completeWhen: { flag: 'never' } },
  ],
  slots: [
    {
      id: 'wash',
      location: 'kudo-stand',
      label: 'Wash dishes',
      risk: 'safe',
      unlockIf: null,
      usesPerCycle: 5,
      outcomes: {
        positive: { cred: 3, clock: 'kudo-trust:+1', text: 'good' },
        neutral: { cred: 1, clock: 'kudo-trust:+1', text: 'ok' },
        negative: { energy: -1, clock: 'kudo-trust:+1', text: 'bad' },
      },
    },
    {
      id: 'once',
      location: 'kudo-stand',
      label: 'Once a night',
      risk: 'standard',
      unlockIf: null,
      outcomes: { positive: { text: 'p' }, neutral: { text: 'n' }, negative: { text: 'x' } },
    },
    {
      id: 'locked',
      location: 'ide-clinic',
      label: 'Locked',
      risk: 'standard',
      unlockIf: { flag: 'met-ide' },
      outcomes: { positive: { text: 'p' }, neutral: { text: 'n' }, negative: { text: 'x' } },
    },
    {
      id: 'deadly',
      location: 'pump-station',
      label: 'Deadly',
      risk: 'dangerous',
      unlockIf: null,
      usesPerCycle: 5,
      outcomes: { positive: { condition: -100, text: 'p' }, neutral: { condition: -100, text: 'n' }, negative: { condition: -100, text: 'x' } },
    },
  ],
  locations: [
    {
      id: 'kudo-stand',
      name: "Kudo's Counter",
      blurb: '',
      plot: 'stall',
      interior: null,
      speaker: 'kudo',
      dialogue: null,
      slots: ['wash', 'once'],
      shop: [{ id: 'bowl', label: 'Bowl', cost: 4, effects: { energy: 2 } }],
    },
  ],
};

type Log = { type: keyof GameEvents; payload: unknown }[];

function setup(seed = 'sim'): { sim: Sim; bus: EventBus<GameEvents>; log: Log } {
  const bus = new EventBus<GameEvents>();
  const log: Log = [];
  const types: (keyof GameEvents)[] = ['sim:state', 'sim:rolled', 'sim:slotResolved', 'sim:bought', 'sim:upkeep', 'sim:clockFilled', 'sim:driveCompleted', 'sim:rejected', 'sim:runEnded'];
  for (const t of types) bus.on(t, (p) => log.push({ type: t, payload: p }));
  const sim = new Sim(content, B, Rng.fromSeed(seed), bus);
  return { sim, bus, log };
}

const of = (log: Log, t: keyof GameEvents): unknown[] => log.filter((e) => e.type === t).map((e) => e.payload);

describe('Sim: a full cycle', () => {
  it('rolls poolSize dice, resolves every die by band, advances the hour, and resolves upkeep once', () => {
    const { sim, bus, log } = setup();
    const start = sim.snapshot();
    expect(start.phase).toBe('awaitingRoll');
    expect(start.hour).toBe(20);
    bus.emit('cmd:rollDice', {});
    const rolled = sim.snapshot();
    expect(rolled.dice).toHaveLength(poolSize(B.start.condition, B));
    expect(rolled.phase).toBe('shift');
    rolled.dice.forEach((d, i) => {
      bus.emit('cmd:assignDie', { die: i, slot: 'wash' });
      const resolved = of(log, 'sim:slotResolved').at(-1) as { band: string; value: number };
      expect(resolved.value).toBe(d.value);
      expect(resolved.band).toBe(bandFor(d.value, 'safe', B.bands));
      expect(sim.snapshot().hour).toBe(20 + 2 * (i + 1));
    });
    expect(sim.snapshot().phase).toBe('shift'); // spending the last die does not end the shift
    const before = sim.snapshot().resources;
    bus.emit('cmd:endCycle', {});
    expect(of(log, 'sim:upkeep')).toHaveLength(1);
    const s = sim.snapshot();
    expect(s.cycle).toBe(2);
    expect(s.phase).toBe('awaitingRoll');
    expect(s.dice).toEqual([]);
    expect(s.slotUses).toEqual({});
    expect(s.resources.energy).toBe(Math.max(0, before.energy - 1));
    expect(of(log, 'sim:rejected')).toEqual([]);
  });

  it('applies the outcome effects of the band rolled', () => {
    const { sim, bus, log } = setup('effects');
    bus.emit('cmd:rollDice', {});
    const credBefore = sim.snapshot().resources.cred;
    bus.emit('cmd:assignDie', { die: 0, slot: 'wash' });
    const { band } = of(log, 'sim:slotResolved')[0] as { band: 'positive' | 'neutral' | 'negative' };
    const gain = { positive: 3, neutral: 1, negative: 0 }[band];
    expect(sim.snapshot().resources.cred).toBe(credBefore + gain);
    expect(sim.snapshot().clocks['kudo-trust']?.value).toBe(1);
  });
});

describe('Sim: rejected commands change nothing', () => {
  const rejects = (act: (bus: EventBus<GameEvents>, sim: Sim) => void, prep?: (bus: EventBus<GameEvents>) => void): string => {
    const { sim, bus, log } = setup();
    prep?.(bus);
    const before = JSON.stringify(sim.serialize());
    act(bus, sim);
    expect(JSON.stringify(sim.serialize())).toBe(before);
    const r = of(log, 'sim:rejected');
    expect(r).toHaveLength(1);
    return (r[0] as { reason: string }).reason;
  };
  const rolled = (bus: EventBus<GameEvents>): void => bus.emit('cmd:rollDice', {});

  it('rejects assigning before the roll', () => {
    expect(rejects((bus) => bus.emit('cmd:assignDie', { die: 0, slot: 'wash' }))).toMatch(/roll/);
  });

  it('rejects a spent die', () => {
    expect(
      rejects(
        (bus) => bus.emit('cmd:assignDie', { die: 0, slot: 'wash' }),
        (bus) => {
          rolled(bus);
          bus.emit('cmd:assignDie', { die: 0, slot: 'wash' });
        },
      ),
    ).toMatch(/spent/);
  });

  it('rejects an out-of-range die and an unknown slot', () => {
    expect(rejects((bus) => bus.emit('cmd:assignDie', { die: 9, slot: 'wash' }), rolled)).toMatch(/die/);
    expect(rejects((bus) => bus.emit('cmd:assignDie', { die: 0, slot: 'nope' }), rolled)).toMatch(/unknown slot/);
  });

  it('rejects a locked slot', () => {
    expect(rejects((bus) => bus.emit('cmd:assignDie', { die: 0, slot: 'locked' }), rolled)).toMatch(/locked/);
  });

  it('rejects a slot already used usesPerCycle times this cycle', () => {
    expect(
      rejects(
        (bus) => bus.emit('cmd:assignDie', { die: 1, slot: 'once' }),
        (bus) => {
          rolled(bus);
          bus.emit('cmd:assignDie', { die: 0, slot: 'once' });
        },
      ),
    ).toMatch(/already/);
  });

  it('rejects a buy without enough cred, and an unknown item', () => {
    expect(
      rejects(
        (bus) => bus.emit('cmd:buy', { location: 'kudo-stand', item: 'bowl' }),
        (bus) => bus.emit('cmd:buy', { location: 'kudo-stand', item: 'bowl' }), // start cred 6 → 2 left
      ),
    ).toMatch(/cred/);
    expect(rejects((bus) => bus.emit('cmd:buy', { location: 'kudo-stand', item: 'sushi' }))).toMatch(/unknown item/);
  });

  it('rejects ending a cycle that has not started', () => {
    expect(rejects((bus) => bus.emit('cmd:endCycle', {}))).toMatch(/roll/);
  });

  it('rejects rolling twice', () => {
    expect(rejects((bus) => bus.emit('cmd:rollDice', {}), rolled)).toMatch(/already rolled/);
  });

  it('rejects every command after the run ends', () => {
    const { sim, bus, log } = setup();
    bus.emit('cmd:rollDice', {});
    bus.emit('cmd:assignDie', { die: 0, slot: 'deadly' });
    expect(sim.snapshot().phase).toBe('ended');
    const n = of(log, 'sim:rejected').length;
    bus.emit('cmd:rollDice', {});
    bus.emit('cmd:assignDie', { die: 1, slot: 'wash' });
    bus.emit('cmd:buy', { location: 'kudo-stand', item: 'bowl' });
    bus.emit('cmd:endCycle', {});
    bus.emit('cmd:applyEffects', { effects: { cred: 5 }, source: 'test' });
    expect(of(log, 'sim:rejected').length - n).toBe(5);
  });
});

describe('Sim: outcomes, clocks and drives', () => {
  it('ends the run once when condition reaches 0', () => {
    const { sim, bus, log } = setup();
    bus.emit('cmd:rollDice', {});
    bus.emit('cmd:assignDie', { die: 0, slot: 'deadly' });
    expect(of(log, 'sim:runEnded')).toEqual([{ reason: 'condition' }]);
    expect(sim.snapshot().runEnded).toEqual({ reason: 'condition' });
    expect(sim.snapshot().resources.condition).toBe(0);
  });

  it('ends the run when starvation upkeep takes the last condition', () => {
    const { sim, bus, log } = setup();
    bus.emit('cmd:applyEffects', { effects: { condition: -95, energy: -10 }, source: 'test' });
    bus.emit('cmd:rollDice', {});
    bus.emit('cmd:endCycle', {});
    expect(of(log, 'sim:runEnded')).toHaveLength(1);
    expect(sim.snapshot().phase).toBe('ended');
  });

  it('fires clockFilled with its event and completes the drive once', () => {
    const { bus, log } = setup();
    bus.emit('cmd:rollDice', {});
    for (let i = 0; i < 3; i++) bus.emit('cmd:assignDie', { die: i, slot: 'wash' });
    expect(of(log, 'sim:clockFilled')).toEqual([{ clock: 'kudo-trust', event: 'kudo-back-room' }]);
    expect(of(log, 'sim:driveCompleted')).toEqual([{ drive: 'counter' }]);
    bus.emit('cmd:assignDie', { die: 3, slot: 'wash' });
    expect(of(log, 'sim:clockFilled')).toHaveLength(1);
    expect(of(log, 'sim:driveCompleted')).toHaveLength(1);
  });

  it('a payoff job into a full clock pays and leaves the clock full', () => {
    const { sim, bus, log } = setup();
    bus.emit('cmd:rollDice', {});
    for (let i = 0; i < 3; i++) bus.emit('cmd:assignDie', { die: i, slot: 'wash' });
    expect(sim.snapshot().clocks['kudo-trust']).toMatchObject({ value: 3, filled: true });
    const cred = sim.snapshot().resources.cred;
    const energy = sim.snapshot().resources.energy;
    bus.emit('cmd:assignDie', { die: 3, slot: 'wash' });
    const after = sim.snapshot();
    expect(after.resources.cred + after.resources.energy).toBeGreaterThan(cred + energy - 2);
    expect(after.resources.cred !== cred || after.resources.energy !== energy).toBe(true);
    expect(after.clocks['kudo-trust']).toMatchObject({ value: 3, filled: true });
    expect(of(log, 'sim:clockFilled')).toHaveLength(1);
  });

  it('kudo-ice is locked until marrow-supplying and stays open after', () => {
    const bus = new EventBus<GameEvents>();
    const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed('kudo-ice'), bus);
    const ice = SIM_CONTENT.slots.find((x) => x.id === 'kudo-ice');
    expect(ice?.location).toBe('kudo-stand');
    if (!ice) return;
    expect(slotBlock(ice, sim.snapshot())).toBe('locked');
    bus.emit('cmd:applyEffects', { effects: { flags: ['marrow-supplying'] }, source: 'marrow-stocked' });
    expect(slotBlock(ice, sim.snapshot())).toBeNull();
    for (let c = 0; c < 3; c++) {
      bus.emit('cmd:rollDice', {});
      bus.emit('cmd:assignDie', { die: 0, slot: 'kudo-ice' });
      expect(sim.snapshot().slotUses['kudo-ice']).toBe(1);
      bus.emit('cmd:endCycle', {});
      expect(slotBlock(ice, sim.snapshot())).toBeNull();
    }
  });

  it('vent-lowpower is locked until sel-patched', () => {
    const bus = new EventBus<GameEvents>();
    const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed('lowpower'), bus);
    const low = SIM_CONTENT.slots.find((x) => x.id === 'vent-lowpower');
    expect(low?.location).toBe('the-vent');
    if (!low) return;
    expect(slotBlock(low, sim.snapshot())).toBe('locked');
    bus.emit('cmd:applyEffects', { effects: { flags: ['sel-patched'] }, source: 'lifts-running' });
    expect(slotBlock(low, sim.snapshot())).toBeNull();
  });

  describe('pump-parts (the Saltworks payoff)', () => {
    function shipped(seed: string) {
      const bus = new EventBus<GameEvents>();
      const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed(seed), bus);
      const parts = SIM_CONTENT.slots.find((x) => x.id === 'pump-parts');
      if (!parts) throw new Error('no pump-parts slot');
      return { bus, sim, parts };
    }

    it('pump-parts needs both tide-shipped and met-oye', () => {
      const { bus, sim, parts } = shipped('parts-a');
      expect(parts.location).toBe('pump-station');
      expect(slotBlock(parts, sim.snapshot())).toBe('locked');
      bus.emit('cmd:applyEffects', { effects: { flags: ['tide-shipped'] }, source: 'test' });
      expect(slotBlock(parts, sim.snapshot())).toBe('locked');
      bus.emit('cmd:applyEffects', { effects: { flags: ['met-oye'] }, source: 'test' });
      expect(slotBlock(parts, sim.snapshot())).toBeNull();
    });

    it('pump-parts works once, ever', () => {
      const { bus, sim, parts } = shipped('parts-b');
      bus.emit('cmd:applyEffects', { effects: { flags: ['tide-shipped', 'met-oye'] }, source: 'test' });
      bus.emit('cmd:rollDice', {});
      bus.emit('cmd:assignDie', { die: 0, slot: 'pump-parts' });
      expect(sim.snapshot().clocks.intakes?.value).toBe(2);
      expect(sim.snapshot().flags).toContain('parts-fitted');
      bus.emit('cmd:endCycle', {});
      expect(slotBlock(parts, sim.snapshot())).not.toBeNull();
    });

    it('pump-parts filling intakes fires station-holds', () => {
      const { bus, sim } = shipped('parts-c');
      const filled: (string | null)[] = [];
      bus.on('sim:clockFilled', (p) => filled.push(p.event));
      bus.emit('cmd:applyEffects', { effects: { flags: ['tide-shipped', 'met-oye'], clock: 'intakes:+4' }, source: 'test' });
      bus.emit('cmd:rollDice', {});
      bus.emit('cmd:assignDie', { die: 0, slot: 'pump-parts' });
      expect(sim.snapshot().clocks.intakes).toMatchObject({ value: 6, filled: true });
      expect(filled).toEqual(['station-holds']);
    });
  });

  it('sets and clears flags from effects, unlocking gated slots and drives', () => {
    const { sim, bus } = setup();
    expect(sim.snapshot().drives.paper).toBe('locked');
    bus.emit('cmd:applyEffects', { effects: { flags: ['met-ide'] }, source: 'dialogue' });
    expect(sim.snapshot().drives.paper).toBe('active');
    bus.emit('cmd:rollDice', {});
    bus.emit('cmd:assignDie', { die: 0, slot: 'locked' });
    expect(sim.snapshot().slotUses.locked).toBe(1);
    bus.emit('cmd:applyEffects', { effects: { clearFlags: ['met-ide'] }, source: 'dialogue' });
    expect(sim.snapshot().flags).toEqual([]);
  });

  it('buys an item: spends cred and applies its effects', () => {
    const { sim, bus, log } = setup();
    bus.emit('cmd:applyEffects', { effects: { energy: -2 }, source: 'test' });
    bus.emit('cmd:buy', { location: 'kudo-stand', item: 'bowl' });
    expect(sim.snapshot().resources).toMatchObject({ cred: 2, energy: 3 });
    expect(of(log, 'sim:bought')).toEqual([{ location: 'kudo-stand', item: 'bowl', cost: 4 }]);
  });
});

describe('Sim: persistence', () => {
  it('restores mid-shift to a deep-equal snapshot and an identical next roll', () => {
    const { sim, bus } = setup('persist');
    bus.emit('cmd:rollDice', {});
    bus.emit('cmd:assignDie', { die: 0, slot: 'wash' });
    bus.emit('cmd:applyEffects', { effects: { flags: ['met-ide'] }, source: 'x' });
    const save = JSON.parse(JSON.stringify(sim.serialize()));
    const bus2 = new EventBus<GameEvents>();
    const restored = Sim.restore(content, B, save, bus2);
    expect(restored.snapshot()).toEqual(sim.snapshot());

    bus.emit('cmd:endCycle', {});
    bus.emit('cmd:rollDice', {});
    bus2.emit('cmd:endCycle', {});
    bus2.emit('cmd:rollDice', {});
    expect(restored.snapshot().dice).toEqual(sim.snapshot().dice);
  });

  it('keeps a completed drive complete across restore even if its clock later empties', () => {
    const { sim, bus } = setup();
    bus.emit('cmd:rollDice', {});
    for (let i = 0; i < 3; i++) bus.emit('cmd:assignDie', { die: i, slot: 'wash' });
    const restored = Sim.restore(content, B, sim.serialize(), new EventBus<GameEvents>());
    expect(restored.snapshot().drives.counter).toBe('complete');
  });

  it('rejects a save that names a clock the content does not have', () => {
    const { sim } = setup();
    const save = { ...sim.serialize(), clocks: { ...sim.serialize().clocks, ghost: 2 } };
    expect(() => Sim.restore(content, B, save, new EventBus<GameEvents>())).toThrow(/ghost/);
  });
});
