/**
 * §7 M9 balance pass. Sim.test.ts proves the machinery is correct; this file
 * proves the *authored numbers* in content/district-01 produce the arc the
 * brief asks for — completable, but not completable by accident.
 *
 * It drives the real slots/clocks/drives JSON through the real Sim with an
 * autoplayer, so a content edit that breaks the arc fails here rather than in
 * a playtest. Measured on the current numbers (120 seeds, competent play):
 *
 *   square-the-ledger  p50  2 cycles   (the "completable in ~30 min" drive)
 *   whose-paper        p50  5 cycles
 *   kudo-bond          p50  9 cycles   (the long pole)
 *   all three          p50  9, p90 12, min 6
 *
 * The bounds below are deliberately loose around those medians — they catch a
 * drive becoming unreachable or collapsing into a single pool of dice, not
 * ordinary retuning.
 */

import { describe, expect, it } from 'vitest';
import { EventBus } from '../../src/core/EventBus';
import { Sim, type SimContent } from '../../src/sim/Sim';
import { RISK_BANDS, type ClockDef, type DriveDef, type RunState, type SlotDef } from '../../src/sim/types';
import clocksData from '../../src/content/district-01/clocks.json';
import drivesData from '../../src/content/district-01/drives.json';
import slotsData from '../../src/content/district-01/slots.json';

const content: SimContent = {
  slots: slotsData as SlotDef[],
  clocks: clocksData as ClockDef[],
  drives: drivesData as DriveDef[],
};

const LOCATIONS = [...new Set(content.slots.map((s) => s.location))];
const SEEDS = 40;

/** The dialogue beats that unlock slots or move clocks, as (gate, effects).
 *  Talking costs no die, so the autoplayer takes each one the moment it can —
 *  the same thing a player does on their way past. */
const DIALOGUE_BEATS: readonly {
  readonly need: (s: RunState) => boolean;
  readonly fx: Parameters<Sim['applyEffects']>[0];
}[] = [
  { need: () => true, fx: { flags: ['met-kudo'] } },
  { need: () => true, fx: { flags: ['kudo-work-unlocked'], clocks: { 'kudo-trust': 1 } } },
  { need: () => true, fx: { flags: ['met-voss', 'voss-work-unlocked'] } },
  { need: () => true, fx: { flags: ['met-ora', 'signal-hooked', 'signal-work-unlocked'] } },
  { need: (s) => (s.clocks['kudo-trust'] ?? 0) >= 4, fx: { clocks: { 'kudo-trust': 1 } } }, // boat-story
  { need: (s) => (s.clocks['kudo-trust'] ?? 0) >= 4, fx: { clocks: { 'kudo-trust': 1 } } }, // boat-story-2
  { need: (s) => (s.clocks['kudo-trust'] ?? 0) >= 7, fx: { clocks: { 'kudo-trust': 1 } } }, // steady-offer
];

interface Trace {
  /** Cycle each drive completed on, keyed by drive id. */
  readonly driveCycle: Record<string, number>;
  readonly cycles: number;
  readonly final: RunState;
}

function wantedClocks(state: RunState): Set<string> {
  const out = new Set<string>();
  for (const d of content.drives) {
    if (state.completedDrives.includes(d.id)) continue;
    for (const c of d.completeWhen) out.add(c);
  }
  return out;
}

/** What this die is worth on this slot, given that the player can already see
 *  the band it will land in (SlotView underlines it before they commit). */
function scoreSlot(state: RunState, def: SlotDef, value: number): number {
  const outcome = def.outcomes[RISK_BANDS[def.risk][value - 1]!];
  const wanted = wantedClocks(state);
  let s = 0;
  for (const [id, delta] of Object.entries(outcome.clocks ?? {})) {
    const segments = content.clocks.find((c) => c.id === id)!.segments;
    if (wanted.has(id)) s += 4 * Math.min(delta, segments - (state.clocks[id] ?? 0));
    else s -= 1.5 * Math.max(0, delta); // heat: pure cost, never a goal
  }
  s += (outcome.cred ?? 0) * (state.cred < 8 ? 0.8 : 0.25);
  s += (outcome.energy ?? 0) * (state.energy <= 2 ? 4 : 1);
  // Condition only matters as it approaches costing a die — the pool is
  // floor(condition/20)+1 clamped to 5, so everything above 80 is buffer.
  s += (outcome.condition ?? 0) * (state.condition <= 80 ? 2 : 0.1);
  return s;
}

/** Competent play: spend the highest die first, on whichever unlocked slot in
 *  the district scores best for it. Walking is free (§4.4) so every location
 *  is a candidate every cycle. This is a good player, not an optimal one —
 *  if the arc holds for them it holds for a worse one with more cycles. */
function autoplay(seed: number, maxCycles: number): Trace {
  const bus = new EventBus();
  const sim = new Sim(bus, content, seed);
  const driveCycle: Record<string, number> = {};
  const spoken = new Set<number>();
  bus.on('drive:completed', ({ id }) => {
    driveCycle[id] ??= sim.snapshot().cycle;
  });

  for (let i = 0; i < maxCycles && sim.running; i++) {
    DIALOGUE_BEATS.forEach((beat, b) => {
      if (!spoken.has(b) && beat.need(sim.snapshot())) {
        spoken.add(b);
        sim.applyEffects(beat.fx);
      }
    });

    sim.startCycle();

    while (sim.running && sim.snapshot().dice.length > 0) {
      const state = sim.snapshot();
      const value = Math.max(...state.dice);
      let best: SlotDef | undefined;
      let bestScore = -Infinity;
      for (const def of LOCATIONS.flatMap((l) => sim.availableSlots(l))) {
        const score = scoreSlot(state, def, value);
        if (score > bestScore) {
          bestScore = score;
          best = def;
        }
      }
      if (!best) break;
      sim.spendDie(best.id, state.dice.indexOf(value));
    }

    sim.endCycle();
    if (content.drives.every((d) => sim.snapshot().completedDrives.includes(d.id))) break;
  }

  return { driveCycle, cycles: sim.snapshot().cycle, final: sim.snapshot() };
}

const runs = Array.from({ length: SEEDS }, (_, i) => autoplay(i + 1, 30));

describe('the 30-minute arc is completable', () => {
  it('finishes all three drives on every seed, without the player dying', () => {
    for (const r of runs) {
      for (const d of content.drives) {
        expect(r.driveCycle[d.id], `drive ${d.id} never completed`).toBeDefined();
      }
      // Completing every drive is itself an ending ('authored'); what must
      // never happen is Condition reaching 0 first.
      expect(r.final.ended).not.toBe('condition');
      expect(r.final.condition).toBeGreaterThan(0);
    }
  });

  it('finishes the whole slice inside 20 cycles', () => {
    expect(Math.max(...runs.map((r) => r.cycles))).toBeLessThanOrEqual(20);
  });

  it('completes square-the-ledger — the drive the brief requires to be finishable — early and on every seed', () => {
    const cycles = runs.map((r) => r.driveCycle['square-the-ledger']!);
    expect(Math.max(...cycles)).toBeLessThanOrEqual(6);
  });
});

describe('the arc is not trivially completable', () => {
  it('never finishes a drive on the first cycle — one pool of dice is not a drive', () => {
    for (const r of runs) {
      for (const cycle of Object.values(r.driveCycle)) expect(cycle).toBeGreaterThan(1);
    }
  });

  it('takes at least five cycles to finish all three, even playing well', () => {
    expect(Math.min(...runs.map((r) => r.cycles))).toBeGreaterThanOrEqual(5);
  });

  it('makes the player pay upkeep out of the pool — dice go to food, not only to drives', () => {
    // Every run has to buy energy back; if this stops being true, upkeep has
    // stopped costing anything and the survival half of the loop is gone.
    for (const r of runs) expect(r.final.slotUses['diner-meal'] ?? 0).toBeGreaterThan(0);
  });
});

describe('condition can only be bought back, never farmed', () => {
  // §4.1: "Condition is restored by rare, expensive maintenance." A slot that
  // hands it out for free (the vent stack used to) removes the one resource
  // the dice pool is derived from as a constraint.
  it('has exactly one slot that restores condition, and it charges for it', () => {
    const healers = content.slots.filter((s) =>
      (['positive', 'neutral', 'negative'] as const).some((b) => (s.outcomes[b].condition ?? 0) > 0),
    );
    expect(healers.map((s) => s.id)).toEqual(['clinic-patch']);
    for (const b of ['positive', 'neutral', 'negative'] as const) {
      expect(healers[0]!.outcomes[b].cred ?? 0).toBeLessThan(0);
    }
  });
});

describe('heat gates the investigation it comes from', () => {
  const heatSlots = ['signal-scrub', 'signal-dig', 'rooftop-intercept'];

  function slotsOpenAt(heat: number): string[] {
    const bus = new EventBus();
    const sim = new Sim(bus, content, 1);
    sim.applyEffects({ flags: ['signal-work-unlocked'], clocks: { leverage: 4, heat } });
    return LOCATIONS.flatMap((l) => sim.availableSlots(l)).map((s) => s.id);
  }

  it("leaves Ora's work open while heat is survivable", () => {
    const open = slotsOpenAt(4);
    for (const id of heatSlots) expect(open).toContain(id);
  });

  it('closes all of it at maximum heat, leaving laying low as the way back', () => {
    const open = slotsOpenAt(5);
    for (const id of heatSlots) expect(open).not.toContain(id);
    expect(open).toContain('vents-laylow');
  });
});
