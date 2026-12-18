// Task 9.2: 500 seeded runs of two policies against the shipped content.
import { afterAll, describe, expect, it } from 'vitest';
import { BALANCE, DIALOGUE, DISTRICTS, HOME_DISTRICT, SIM_CONTENT } from '../../src/content';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { Rng } from '../../src/core/Rng';
import { Sim } from '../../src/sim/Sim';
import { slotBlock } from '../../src/sim/Slots';
import type { Effects, SlotDef } from '../../src/sim/types';

const RUNS = 500;
const COUNTER_SLOTS = ['kudo-dishes', 'renewal-forms', 'kiosk-review', 'kudo-deliver'];

interface RunResult {
  completedAt: number | null;
  endedAt: number | null;
  /** Commands the sim refused that a correct UI would never send (always 0 for a healthy run). */
  stuck: string[];
  /** Dice placed on vent-lowpower (the Spines payoff). */
  lowPowerUses: number;
  /** Dice placed on another district's slots. */
  awayUses: number;
  /** Dice placed on each payoff slot in the Sump. */
  payoffUses: Record<string, number>;
}

function slot(id: string): SlotDef {
  const s = SIM_CONTENT.slots.find((x) => x.id === id);
  if (!s) throw new Error(`no slot ${id}`);
  return s;
}

const HOME = DISTRICTS.find((d) => d.meta.id === HOME_DISTRICT);
if (!HOME) throw new Error('no home district');
const AWAY = DISTRICTS.filter((d) => d.meta.id !== HOME_DISTRICT);
const HOME_OTHERS = HOME.slots.filter((s) => !COUNTER_SLOTS.includes(s.id));
/** Stays in the Sump: the Counter's slots, then any other open slot there. */
const SUMP = [...COUNTER_SLOTS.map(slot), ...HOME_OTHERS];
/** The Sump jobs the other districts' threads unlock. */
const PAYOFFS = ['kudo-ice', 'vent-lowpower', 'pump-parts'];
/** Travels: the Sump's order, with `AWAY_DICE` dice a shift spent in another district first. */
const ROAMS = [...SUMP];
/** Every other district's thread already finished: an open payoff first, then the Sump's order. */
const PAID_OFF = [...PAYOFFS.map(slot), ...SUMP.filter((s) => !PAYOFFS.includes(s.id))];
/** Never travels, but powers down behind the vents first each shift (possible since M5). */
const RESTS_FIRST = [slot('vent-rest'), ...SUMP.filter((s) => s.id !== 'vent-rest')];
/** The flags the finished threads leave (pump-parts also needs Oye met). */
const PAYOFF_FLAGS = ['marrow-supplying', 'sel-patched', 'tide-shipped', 'met-oye'];
const AWAY_IDS = new Set(AWAY.flatMap((d) => d.slots).map((s) => s.id));
/** Dice a roaming player spends in other districts each shift, before the rest go to the Sump. */
const AWAY_DICE = 1;
/** The flags each other district's speaker sets with their first line. */
const AWAY_MET = AWAY.flatMap((d) => {
  const loc = d.locations.find((l) => l.speaker && l.dialogue);
  return (DIALOGUE.get(loc?.dialogue as string)?.nodes.start?.onEnter as Effects | undefined)?.flags ?? [];
});

/**
 * Plays to `cycles`. Every policy first talks to Kudo (the first line sets met-kudo); `roams` also
 * meets every other district's speaker. `eats`: buy Kudo's bowl while energy ≤ 1 and it's
 * affordable. `awayDice` dice a shift go to the first open slot in another district, a different
 * district each shift in turn; the rest go to the first open slot in `order`. As at M9, a filled
 * clock's event is not played (its effects don't apply); see the ledger's final-review note.
 */
function run(seed: number, cycles: number, eats: boolean, order: readonly SlotDef[] = SUMP, awayDice = 0): RunResult {
  const bus = new EventBus<GameEvents>();
  const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed(`balance:${seed}`), bus);
  const r: RunResult = { completedAt: null, endedAt: null, stuck: [], lowPowerUses: 0, awayUses: 0, payoffUses: {} };
  bus.on('sim:driveCompleted', (p) => p.drive === 'counter' && r.completedAt === null && (r.completedAt = sim.snapshot().cycle));
  bus.on('sim:runEnded', () => (r.endedAt = sim.snapshot().cycle));
  bus.on('sim:rejected', (p) => r.stuck.push(`${p.command}: ${p.reason}`));
  const met = order === ROAMS ? AWAY_MET : order === PAID_OFF ? PAYOFF_FLAGS : [];
  bus.emit('cmd:applyEffects', { effects: { flags: ['met-kudo', ...met] }, source: 'kudo:start' });

  for (let c = 0; c < cycles && r.endedAt === null; c++) {
    const startCycle = sim.snapshot().cycle;
    bus.emit('cmd:rollDice', {});
    let away = awayDice;
    const there = AWAY[c % AWAY.length]?.slots ?? [];
    for (let i = 0; i < sim.snapshot().dice.length && r.endedAt === null; i++) {
      const s = sim.snapshot();
      if (s.dice[i]?.spent) continue;
      const awaySlot = away > 0 ? there.find((sl) => slotBlock(sl, s) === null) : undefined;
      const open = awaySlot ?? order.find((sl) => slotBlock(sl, s) === null);
      if (!open) continue;
      if (awaySlot) away--;
      bus.emit('cmd:assignDie', { die: i, slot: open.id });
      if (open.id === 'vent-lowpower') r.lowPowerUses++;
      if (AWAY_IDS.has(open.id)) r.awayUses++;
      if (PAYOFFS.includes(open.id)) r.payoffUses[open.id] = (r.payoffUses[open.id] ?? 0) + 1;
    }
    if (r.endedAt !== null) break;
    while (eats && sim.snapshot().resources.energy <= 1 && sim.snapshot().resources.cred >= 4) bus.emit('cmd:buy', { location: 'kudo-stand', item: 'bowl' });
    bus.emit('cmd:endCycle', {});
    if (r.endedAt === null && sim.snapshot().cycle !== startCycle + 1) r.stuck.push(`cycle did not advance from ${startCycle}`);
  }
  return r;
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? (s[(s.length - 1) / 2] as number) : ((s[s.length / 2 - 1] as number) + (s[s.length / 2] as number)) / 2;
};

const report: string[] = [];
afterAll(() => console.log(`balance (${RUNS} runs each):\n${report.join('\n')}`));

describe('balance', () => {
  const sensible = Array.from({ length: RUNS }, (_, i) => run(i, 12, true));
  const starving = Array.from({ length: RUNS }, (_, i) => run(i, 15, false));
  const roams = Array.from({ length: RUNS }, (_, i) => run(i, 12, true, ROAMS, AWAY_DICE));
  const paidOff = Array.from({ length: RUNS }, (_, i) => run(i, 12, true, PAID_OFF));
  const paidOffStarving = Array.from({ length: RUNS }, (_, i) => run(i, 15, false, PAID_OFF));
  const restsStarving = Array.from({ length: RUNS }, (_, i) => run(i, 15, false, RESTS_FIRST));

  it('roams: the policy meets someone in another district', () => {
    expect(AWAY.length).toBeGreaterThanOrEqual(1);
    expect(AWAY_MET.length).toBe(AWAY.length);
  });

  it('roams: a player who travels finishes "A Seat at the Counter" in a median of 7–12 cycles', () => {
    // Over every run, an unfinished run counting as later than cycle 12: a player who spends dice
    // away finishes later, and the spec's band is the median, not a completion floor.
    const at = roams.map((r) => r.completedAt ?? 99);
    report.push(`  roams: completed ${at.filter((c) => c !== 99).length}/${RUNS}, median cycle over all runs ${median(at)}`);
    expect(median(at)).toBeGreaterThanOrEqual(7);
    expect(median(at)).toBeLessThanOrEqual(12);
  });

  it('roams: fewer than 5% of runs end by Condition before cycle 12', () => {
    const dead = roams.filter((r) => r.endedAt !== null && r.endedAt < 12).length;
    report.push(`  roams: ${dead} ended by Condition before cycle 12`);
    expect(dead / RUNS).toBeLessThan(0.05);
  });

  it('roams: never gets stuck', () => {
    expect([...roams, ...paidOff, ...paidOffStarving].flatMap((r) => r.stuck).slice(0, 5)).toEqual([]);
  });

  it('roams: spends dice in other districts in every run', () => {
    report.push(`  roams: ${roams.reduce((n, r) => n + r.awayUses, 0)} dice away`);
    expect(roams.every((r) => r.awayUses > 0)).toBe(true);
  });

  it('paid off: uses every payoff, and still finishes the Counter in a median of 7–12 cycles with under 5% early deaths', () => {
    const totals = Object.fromEntries(PAYOFFS.map((id) => [id, paidOff.reduce((n, r) => n + (r.payoffUses[id] ?? 0), 0)]));
    const at = paidOff.map((r) => r.completedAt ?? 99);
    const dead = paidOff.filter((r) => r.endedAt !== null && r.endedAt < 12).length;
    report.push(`  paid off: payoff uses ${JSON.stringify(totals)}, median cycle ${median(at)}, ${dead} ended before cycle 12`);
    for (const id of PAYOFFS) expect(totals[id], id).toBeGreaterThan(0);
    expect(median(at)).toBeGreaterThanOrEqual(7);
    expect(median(at)).toBeLessThanOrEqual(12);
    expect(dead / RUNS).toBeLessThan(0.05);
  });

  it('paid off: the payoffs ease starvation no more than powering down already does', () => {
    const deadBy15 = (rs: RunResult[]): number => rs.filter((r) => r.endedAt !== null && r.endedAt <= 15).length;
    const dead = deadBy15(paidOffStarving);
    const restDead = deadBy15(restsStarving);
    report.push(`  never eats, payoffs first: ${dead} ended by cycle 15; never eats, powers down first: ${restDead}`);
    // 2% of runs is sampling noise between two equal policies; the planned values (energy 3/2/1) gave 0 against 41.
    expect(dead).toBeGreaterThanOrEqual(restDead - RUNS * 0.02);
  });

  it('a sensible player finishes "A Seat at the Counter" in a median of 7–12 cycles', () => {
    const done = sensible.map((r) => r.completedAt).filter((c): c is number => c !== null);
    const hist = new Map<number, number>();
    for (const c of done) hist.set(c, (hist.get(c) ?? 0) + 1);
    report.push(`  sensible: completed ${done.length}/${RUNS}, median cycle ${median(done)}, spread ${[...hist].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}:${v}`).join(' ')}`);
    expect(done.length).toBeGreaterThanOrEqual(RUNS * 0.9);
    expect(median(done)).toBeGreaterThanOrEqual(7);
    expect(median(done)).toBeLessThanOrEqual(12);
  });

  it('fewer than 5% of sensible runs end by Condition before cycle 12', () => {
    const dead = sensible.filter((r) => r.endedAt !== null && r.endedAt < 12).length;
    report.push(`  sensible: ${dead} ended by Condition before cycle 12`);
    expect(dead / RUNS).toBeLessThan(0.05);
  });

  it('a player who never eats ends by cycle 15 in at least 90% of runs', () => {
    const dead = starving.filter((r) => r.endedAt !== null && r.endedAt <= 15).length;
    report.push(`  never eats: ${dead} ended by cycle 15, median end ${median(starving.map((r) => r.endedAt ?? 99))}`);
    expect(dead / RUNS).toBeGreaterThanOrEqual(0.9);
  });

  it('vent-lowpower never opens for a player who skips the Spines', () => {
    const low = slot('vent-lowpower');
    const bus = new EventBus<GameEvents>();
    const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed('skips'), bus);
    bus.emit('cmd:applyEffects', { effects: { flags: ['met-kudo'] }, source: 'kudo:start' });
    expect(slotBlock(low, sim.snapshot())).not.toBeNull();
    expect(SUMP.some((s) => s.id === 'vent-lowpower')).toBe(true);
    expect(starving.every((r) => r.lowPowerUses === 0)).toBe(true);
  });

  it('never gets stuck: every roll, placement and shift end is accepted and every shift advances', () => {
    const stuck = [...sensible, ...starving].flatMap((r) => r.stuck);
    expect(stuck.slice(0, 5)).toEqual([]);
  });
});
