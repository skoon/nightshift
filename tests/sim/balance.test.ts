// Task 9.2: 500 seeded runs of two policies against the shipped content.
import { afterAll, describe, expect, it } from 'vitest';
import { BALANCE, SIM_CONTENT } from '../../src/content/district-01';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { Rng } from '../../src/core/Rng';
import { Sim } from '../../src/sim/Sim';
import { slotBlock } from '../../src/sim/Slots';
import type { SlotDef } from '../../src/sim/types';

const RUNS = 500;
const COUNTER_SLOTS = ['kudo-dishes', 'renewal-forms', 'kiosk-review', 'kudo-deliver'];

interface RunResult {
  completedAt: number | null;
  endedAt: number | null;
  /** Commands the sim refused that a correct UI would never send (always 0 for a healthy run). */
  stuck: string[];
}

function slot(id: string): SlotDef {
  const s = SIM_CONTENT.slots.find((x) => x.id === id);
  if (!s) throw new Error(`no slot ${id}`);
  return s;
}

/**
 * Plays to `cycles`. Every policy first talks to Kudo (the first line sets met-kudo). `eats`: buy
 * Kudo's bowl while energy ≤ 1 and it's affordable. Dice go to the Counter's slots first, then to
 * any other open slot.
 */
function run(seed: number, cycles: number, eats: boolean): RunResult {
  const bus = new EventBus<GameEvents>();
  const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed(`balance:${seed}`), bus);
  const r: RunResult = { completedAt: null, endedAt: null, stuck: [] };
  bus.on('sim:driveCompleted', (p) => p.drive === 'counter' && r.completedAt === null && (r.completedAt = sim.snapshot().cycle));
  bus.on('sim:runEnded', () => (r.endedAt = sim.snapshot().cycle));
  bus.on('sim:rejected', (p) => r.stuck.push(`${p.command}: ${p.reason}`));
  bus.emit('cmd:applyEffects', { effects: { flags: ['met-kudo'] }, source: 'kudo:start' });
  const others = SIM_CONTENT.slots.filter((s) => !COUNTER_SLOTS.includes(s.id));
  const counter = COUNTER_SLOTS.map(slot);

  for (let c = 0; c < cycles && r.endedAt === null; c++) {
    const startCycle = sim.snapshot().cycle;
    bus.emit('cmd:rollDice', {});
    for (let i = 0; i < sim.snapshot().dice.length && r.endedAt === null; i++) {
      const s = sim.snapshot();
      if (s.dice[i]?.spent) continue;
      const open = [...counter, ...others].find((sl) => slotBlock(sl, s) === null);
      if (open) bus.emit('cmd:assignDie', { die: i, slot: open.id });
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

  it('never gets stuck: every roll, placement and shift end is accepted and every shift advances', () => {
    const stuck = [...sensible, ...starving].flatMap((r) => r.stuck);
    expect(stuck.slice(0, 5)).toEqual([]);
  });
});
