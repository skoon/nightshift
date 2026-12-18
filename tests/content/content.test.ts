import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BALANCE, DIALOGUE, districtById, FLAGS, INTERIORS, LOCATIONS, SIM_CONTENT } from '../../src/content';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { Rng } from '../../src/core/Rng';
import { DialogueRunner } from '../../src/narrative/DialogueGraph';
import { parseClockDelta } from '../../src/sim/Clocks';
import { Sim } from '../../src/sim/Sim';
import { slotBlock } from '../../src/sim/Slots';
import type { Condition, SlotDef } from '../../src/sim/types';
import { makeLabels } from '../../src/ui/viewModels';
import { contentErrors } from '../../tools/vite-plugin-content';
import { dialogueWordCounts } from '../../tools/wordcount';

const DIR = resolve(__dirname, '../../src/content/district-01');
const D01 = districtById('district-01');
const labels = makeLabels(SIM_CONTENT, FLAGS);

const flagsIn = (c: Condition | null): string[] => {
  if (!c) return [];
  if ('all' in c) return c.all.flatMap(flagsIn);
  if ('any' in c) return c.any.flatMap(flagsIn);
  if ('not' in c) return flagsIn(c.not);
  return 'flag' in c ? [c.flag] : [];
};
const resourceGated = (c: Condition | null): boolean => {
  if (!c) return false;
  if ('all' in c) return c.all.some(resourceGated);
  if ('any' in c) return c.any.some(resourceGated);
  if ('not' in c) return resourceGated(c.not);
  return 'resource' in c;
};
const advances = (s: SlotDef, clock: string): boolean =>
  Object.values(s.outcomes).some((o) => o.clock !== undefined && parseClockDelta(o.clock).id === clock && parseClockDelta(o.clock).delta > 0);

describe('district content', () => {
  it('validates with every reference resolved', () => {
    expect(contentErrors(resolve(__dirname, '../../src/content'))).toEqual([]);
  });

  it('gives District 01 12 locations with 1–3 slots each, about 20 slots, 6 clocks (1 hidden) and 3 drives', () => {
    expect(D01.locations).toHaveLength(12);
    for (const l of D01.locations) expect(l.slots.length, l.id).toBeGreaterThanOrEqual(1);
    for (const l of D01.locations) expect(l.slots.length, l.id).toBeLessThanOrEqual(3);
    expect(D01.slots.length).toBeGreaterThanOrEqual(18);
    expect(D01.clocks).toHaveLength(6);
    expect(D01.clocks.filter((c) => c.hidden)).toHaveLength(1);
    expect(D01.drives).toHaveLength(3);
  });

  it('advances every drive clock with at least one slot outcome', () => {
    for (const d of SIM_CONTENT.drives) {
      for (const clock of d.clocks) {
        if (clock === 'beacon') continue; // the threat clock: slots push it, the drive is won by favors
        expect(SIM_CONTENT.slots.some((s) => advances(s, clock)), `${d.id}: ${clock}`).toBe(true);
      }
    }
    expect(SIM_CONTENT.slots.some((s) => advances(s, 'beacon'))).toBe(true);
  });

  it('unlocks the completable drive from the first conversation or earlier, with no cred needed', () => {
    const counter = SIM_CONTENT.drives.find((d) => d.id === 'counter');
    expect(counter?.unlockIf).toBeNull();
    const firstTalk = DIALOGUE.get('kudo')?.nodes.start?.onEnter?.flags ?? [];
    const slots = SIM_CONTENT.slots.filter((s) => counter?.clocks.some((c) => advances(s, c)));
    expect(slots.length).toBeGreaterThanOrEqual(3);
    for (const s of slots) {
      expect(resourceGated(s.unlockIf), s.id).toBe(false);
      for (const f of flagsIn(s.unlockIf)) expect(firstTalk, `${s.id} needs ${f}`).toContain(f);
    }
  });

  it('makes all three threads reachable from the start state', () => {
    const speakersInRooms = new Set([...INTERIORS.values()].flatMap((r) => r.npcs.map((n) => n.speaker)));
    for (const d of SIM_CONTENT.drives) {
      const needed = flagsIn(d.unlockIf);
      const loc = LOCATIONS.find((l) => l.dialogue && needed.every((f) => DIALOGUE.get(l.dialogue as string)?.nodes.start?.onEnter?.flags?.includes(f)));
      expect(loc, d.id).toBeDefined();
      const graph = DIALOGUE.get(loc?.dialogue as string);
      expect(graph?.nodes.start?.choices?.some((c) => !c.requires), `${d.id} opening has an open choice`).toBe(true);
      if (loc?.interior) expect(speakersInRooms.has(loc.speaker as string), `${loc.speaker} stands in ${loc.interior}`).toBe(true);
    }
  });

  it('has a dialogue graph for every clock fill event and the intro', () => {
    for (const c of SIM_CONTENT.clocks) if (c.onFill) expect(DIALOGUE.has(c.onFill), c.onFill).toBe(true);
    expect(DIALOGUE.has('intro')).toBe(true);
  });

  it('carries at least 3,800 words of District 01 dialogue', () => {
    const total = dialogueWordCounts(resolve(DIR, 'dialogue')).reduce((a, r) => a + r.words, 0);
    expect(total).toBeGreaterThanOrEqual(3800);
  });
});

// The M6 gate's scripted playthrough: talk to Kudo, then work only the Counter's slots, eating when
// hungry, until "A Seat at the Counter" completes.
const runs: string[] = [];
afterAll(() => console.log(`counter playthroughs:\n${runs.join('\n')}`));

describe('A Seat at the Counter', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`completes by playing the Counter's slots (seed ${seed})`, () => {
      const bus = new EventBus<GameEvents>();
      const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed(seed), bus);
      let completedAt: number | null = null;
      let ended = false;
      bus.on('sim:driveCompleted', (p) => p.drive === 'counter' && (completedAt = sim.snapshot().cycle));
      bus.on('sim:runEnded', () => (ended = true));
      const talk = new DialogueRunner(DIALOGUE.get('kudo')!, bus, () => sim.snapshot(), labels);
      talk.start();
      const counterSlots = ['kudo-dishes', 'renewal-forms', 'kiosk-review', 'kudo-deliver'];
      let dice = 0;
      for (let cycle = 0; cycle < 15 && completedAt === null && !ended; cycle++) {
        bus.emit('cmd:rollDice', {});
        sim.snapshot().dice.forEach((_, i) => {
          const s = sim.snapshot();
          if (completedAt !== null || ended) return;
          const open = counterSlots.map((id) => SIM_CONTENT.slots.find((x) => x.id === id)!).find((sl) => slotBlock(sl, s) === null);
          if (open) {
            bus.emit('cmd:assignDie', { die: i, slot: open.id });
            dice++;
          }
        });
        while (sim.snapshot().resources.energy <= 1 && sim.snapshot().resources.cred >= 4) bus.emit('cmd:buy', { location: 'kudo-stand', item: 'bowl' });
        if (completedAt === null && !ended) bus.emit('cmd:endCycle', {});
      }
      const s = sim.snapshot();
      runs.push(`  seed ${seed}: complete at cycle ${String(completedAt)}, ${dice} dice, ended ${ended}, ${JSON.stringify(s.resources)}`);
      expect(ended).toBe(false);
      expect(completedAt).not.toBeNull();
      expect(completedAt as unknown as number).toBeLessThanOrEqual(10);
    });
  }
});
