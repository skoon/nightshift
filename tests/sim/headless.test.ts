import { afterAll, describe, expect, it } from 'vitest';
import { BALANCE, SIM_CONTENT } from '../../src/content/district-01';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { Rng } from '../../src/core/Rng';
import { Sim } from '../../src/sim/Sim';
import { slotBlock } from '../../src/sim/Slots';

// The M4 acceptance run: 20 shifts of a greedy player against the shipped content, no renderer.
function play(seed: string, cycles: number): { sim: Sim; events: number; rejected: number; ended: boolean } {
  const bus = new EventBus<GameEvents>();
  let events = 0;
  let rejected = 0;
  let ended = false;
  for (const t of ['sim:state', 'sim:rolled', 'sim:slotResolved', 'sim:bought', 'sim:upkeep', 'sim:clockFilled', 'sim:driveCompleted'] as const) bus.on(t, () => events++);
  bus.on('sim:rejected', () => rejected++);
  bus.on('sim:runEnded', () => (ended = true));
  const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed(seed), bus);
  const food = SIM_CONTENT.locations.flatMap((l) => l.shop.filter((i) => (i.effects.energy ?? 0) > 0).map((i) => ({ location: l.id, item: i })));

  for (let c = 0; c < cycles && !ended; c++) {
    bus.emit('cmd:rollDice', {});
    sim.snapshot().dice.forEach((_, i) => {
      if (ended) return;
      const s = sim.snapshot();
      const slot = SIM_CONTENT.slots.find((sl) => slotBlock(sl, s) === null);
      if (slot) bus.emit('cmd:assignDie', { die: i, slot: slot.id });
    });
    if (ended) break;
    for (const f of food) {
      const r = sim.snapshot().resources;
      if (r.energy <= 1 && r.cred >= f.item.cost) bus.emit('cmd:buy', { location: f.location, item: f.item.id });
    }
    bus.emit('cmd:endCycle', {});
  }
  return { sim, events, rejected, ended };
}

const summary: string[] = [];
afterAll(() => console.log(`headless runs:\n${summary.join('\n')}`));

describe('headless run', () => {
  for (const seed of ['a', 'b', 'c', 'd', 'e']) {
    it(`plays 20 shifts on seed ${seed} without the renderer`, () => {
      const t0 = performance.now();
      const r = play(seed, 20);
      const s = r.sim.snapshot();
      summary.push(`  ${seed}: cycle ${s.cycle}, ended ${r.ended}, ${r.events} events, ${JSON.stringify(s.resources)}, ${(performance.now() - t0).toFixed(1)} ms`);
      expect(r.events).toBeGreaterThan(0);
      expect(r.rejected).toBe(0);
      if (r.ended) {
        expect(s.phase).toBe('ended');
        expect(s.resources.condition).toBe(0);
      } else {
        expect(s.cycle).toBe(21);
        expect(s.phase).toBe('awaitingRoll');
      }
      for (const v of Object.values(s.resources)) expect(v).toBeGreaterThanOrEqual(0);
    });
  }
});
