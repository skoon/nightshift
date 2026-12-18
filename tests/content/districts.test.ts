// Content checks over every district after District 01, so later districts only add data.
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { BALANCE, DIALOGUE, DISTRICTS, HOME_DISTRICT, SIM_CONTENT } from '../../src/content';
import { EventBus } from '../../src/core/EventBus';
import type { GameEvents } from '../../src/core/events';
import { Rng } from '../../src/core/Rng';
import { parseClockDelta } from '../../src/sim/Clocks';
import { Sim } from '../../src/sim/Sim';
import { slotBlock } from '../../src/sim/Slots';
import type { Condition, DriveDef, Effects, SlotDef } from '../../src/sim/types';
import { dialogueWordCounts } from '../../tools/wordcount';
import { DialogueRunner, type DialogueMemory, type ViewNode } from '../../src/narrative/DialogueGraph';
import { FLAGS } from '../../src/content';
import { makeLabels } from '../../src/ui/viewModels';

const NEW = DISTRICTS.filter((d) => d.meta.id !== HOME_DISTRICT);
const ARCHETYPES = ['vendor', 'courier', 'dockworker', 'gambler', 'tenant', 'pilgrim', 'kid', 'synth'];
const RUNS = 200;

/** The flags the district speaker's first line sets (its start node's onEnter). */
function metFlags(districtId: string): string[] {
  const d = DISTRICTS.find((x) => x.meta.id === districtId);
  const speakerLoc = d?.locations.find((l) => l.speaker && l.dialogue);
  const graph = DIALOGUE.get(speakerLoc?.dialogue as string);
  if (!graph) throw new Error(`${districtId}: no speaker dialogue`);
  return (graph.nodes.start?.onEnter as Effects | undefined)?.flags ?? [];
}

function conditionClocks(c: Condition): string[] {
  if ('all' in c) return c.all.flatMap(conditionClocks);
  if ('any' in c) return c.any.flatMap(conditionClocks);
  if ('clock' in c) return [c.clock];
  return [];
}

/** Slots whose positive outcome raises a clock the drive's completion reads. */
function advancing(drive: DriveDef, slots: readonly SlotDef[]): SlotDef[] {
  const target = new Set(conditionClocks(drive.completeWhen));
  return slots.filter((s) => {
    const c = s.outcomes.positive.clock;
    if (!c) return false;
    const { id, delta } = parseClockDelta(c);
    return target.has(id) && delta > 0;
  });
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? (s[(s.length - 1) / 2] as number) : ((s[s.length / 2 - 1] as number) + (s[s.length / 2] as number)) / 2;
};

/** A focused player: dice on the drive's own slots first, then any open slot; eats at energy ≤ 1. */
function focused(seed: number, districtId: string, drive: DriveDef, cycles: number): number | null {
  const bus = new EventBus<GameEvents>();
  const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed(`focused:${seed}`), bus);
  let done: number | null = null;
  let ended = false;
  const first = sim.snapshot().cycle;
  bus.on('sim:driveCompleted', (p) => p.drive === drive.id && done === null && (done = sim.snapshot().cycle - first + 1));
  bus.on('sim:runEnded', () => (ended = true));
  bus.emit('cmd:applyEffects', { effects: { flags: metFlags(districtId) }, source: 'test' });
  const d = DISTRICTS.find((x) => x.meta.id === districtId);
  const own = advancing(drive, d?.slots ?? []);
  const rest = SIM_CONTENT.slots.filter((s) => !own.includes(s));
  for (let c = 0; c < cycles && done === null && !ended; c++) {
    bus.emit('cmd:rollDice', {});
    for (let i = 0; i < sim.snapshot().dice.length && done === null && !ended; i++) {
      const s = sim.snapshot();
      if (s.dice[i]?.spent) continue;
      const open = [...own, ...rest].find((sl) => slotBlock(sl, s) === null);
      if (open) bus.emit('cmd:assignDie', { die: i, slot: open.id });
    }
    while (!ended && sim.snapshot().resources.energy <= 1 && sim.snapshot().resources.cred >= 4) bus.emit('cmd:buy', { location: 'kudo-stand', item: 'bowl' });
    if (done === null && !ended) bus.emit('cmd:endCycle', {});
  }
  return done;
}

const report: string[] = [];
afterAll(() => report.length && console.log(`districts:\n${report.join('\n')}`));

describe('districts after the Sump', () => {
  it('there is at least one', () => {
    expect(NEW.length).toBeGreaterThanOrEqual(1);
  });

  it('each new district has 5–7 locations, 1–2 interiors, one drive and one named speaker', () => {
    for (const d of NEW) {
      const id = d.meta.id;
      expect(d.locations.length, `${id} locations`).toBeGreaterThanOrEqual(5);
      expect(d.locations.length, `${id} locations`).toBeLessThanOrEqual(7);
      const rooms = d.locations.filter((l) => l.interior).length;
      expect(rooms, `${id} interiors`).toBeGreaterThanOrEqual(1);
      expect(rooms, `${id} interiors`).toBeLessThanOrEqual(2);
      expect(d.drives.length, `${id} drives`).toBe(1);
      expect(new Set(d.locations.flatMap((l) => (l.speaker ? [l.speaker] : []))).size, `${id} speakers`).toBe(1);
    }
  });

  it("each district's barks cover all 8 archetypes", () => {
    for (const d of DISTRICTS) {
      const covered = new Set(d.barks.barks.map((b) => b.archetype));
      for (const a of ARCHETYPES) expect(covered.has(a), `${d.meta.id}: ${a}`).toBe(true);
    }
  });

  it('each new district carries at least 900 words of dialogue', () => {
    for (const d of NEW) {
      const words = dialogueWordCounts(resolve(import.meta.dirname, '../../src/content', d.meta.id, 'dialogue')).reduce((a, r) => a + r.words, 0);
      report.push(`  ${d.meta.id}: ${words} words of dialogue`);
      expect(words, d.meta.id).toBeGreaterThanOrEqual(900);
    }
  });

  it('every drive clock in a new district is advanced by at least one of its slots', () => {
    for (const d of NEW)
      for (const drive of d.drives)
        for (const clock of drive.clocks) {
          const raised = d.slots.some((s) =>
            Object.values(s.outcomes).some((o) => {
              if (!o.clock) return false;
              const { id, delta } = parseClockDelta(o.clock);
              return id === clock && delta > 0;
            }),
          );
          expect(raised, `${d.meta.id}: ${clock}`).toBe(true);
        }
  });

  for (const d of NEW)
    for (const drive of d.drives)
      it(`a focused player completes ${drive.id} in a median of 3–5 shifts`, () => {
        const runs = Array.from({ length: RUNS }, (_, i) => focused(i, d.meta.id, drive, 12));
        const done = runs.filter((c): c is number => c !== null);
        report.push(`  ${drive.id}: completed ${done.length}/${RUNS}, median ${median(done)} shifts`);
        // The plan pins only the median; the floor catches a thread that kills most players who chase it.
        expect(done.length).toBeGreaterThanOrEqual(RUNS * 0.8);
        expect(median(done)).toBeGreaterThanOrEqual(3);
        expect(median(done)).toBeLessThanOrEqual(5);
      });
});

describe('Cold Market', () => {
  it('the inspection filling costs cred and a cooler segment and leaves the thread completable', () => {
    const bus = new EventBus<GameEvents>();
    const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed('inspection'), bus);
    const filled: string[] = [];
    const completed: string[] = [];
    bus.on('sim:clockFilled', (p) => filled.push(p.event ?? p.clock));
    bus.on('sim:driveCompleted', (p) => completed.push(p.drive));
    const apply = (effects: Effects): void => bus.emit('cmd:applyEffects', { effects, source: 'test' });
    apply({ flags: ['met-marrow'], cred: 10, clock: 'cooler:+3' });
    apply({ clock: 'inspection:+6' });
    expect(filled).toContain('inspection-arrives');
    const before = sim.snapshot();
    const event = DIALOGUE.get('inspection-arrives');
    apply(event?.nodes.start?.onEnter as Effects);
    const after = sim.snapshot();
    expect(after.resources.cred).toBe(before.resources.cred - 6);
    expect(after.clocks.cooler?.value).toBe(2);
    expect(after.flags).toContain('inspected');
    apply({ clock: 'cooler:+6' });
    expect(completed).toContain('keep-cold');
  });
});

// Final review: each payoff line in the Sump plays once in a run, not once per hub the speaker can route to.
describe('payoff lines in the Sump play once ever', () => {
  const labels = makeLabels(SIM_CONTENT, FLAGS);
  /** Opens a conversation and continues until the speaker offers an open choice. */
  function hubChoices(graph: string, bus: EventBus<GameEvents>, sim: Sim, memory: DialogueMemory): { r: DialogueRunner; view: ViewNode } {
    const r = new DialogueRunner(DIALOGUE.get(graph)!, bus, () => sim.snapshot(), labels, memory);
    r.start();
    for (let i = 0; i < 20; i++) {
      const view = r.node();
      if (view.choices.some((c) => c.enabled)) return { r, view };
      r.advance();
    }
    throw new Error(`${graph}: no open choice reached`);
  }

  const cases = [
    { graph: 'kudo', flags: ['met-kudo', 'marrow-supplying'], line: 'Marrow sends ice', move: 'kudo-trust:+2' },
    { graph: 'oye', flags: ['met-oye', 'tide-shipped'], line: 'crate came from the Saltworks', move: 'heat:+3' },
  ];
  for (const c of cases) {
    it(`${c.graph}: "${c.line}" is gone after it plays, even once the hub changes`, () => {
      const bus = new EventBus<GameEvents>();
      const sim = new Sim(SIM_CONTENT, BALANCE, Rng.fromSeed('payoff-once'), bus);
      bus.emit('cmd:applyEffects', { effects: { flags: c.flags }, source: 'test' });
      const first = hubChoices(c.graph, bus, sim, { visited: ['start'], taken: [] });
      const idx = first.view.choices.findIndex((ch) => ch.text.includes(c.line));
      expect(idx).toBeGreaterThanOrEqual(0);
      first.r.choose(idx);
      const memory = first.r.memory();
      bus.emit('cmd:applyEffects', { effects: { clock: c.move }, source: 'test' });
      const again = hubChoices(c.graph, bus, sim, memory);
      expect(again.view.choices.map((ch) => ch.text).filter((t) => t.includes(c.line))).toEqual([]);
    });
  }
});
