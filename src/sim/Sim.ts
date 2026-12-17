// The headless simulation. It only listens to cmd:* and only speaks sim:* (brief §3); a rejected
// command emits sim:rejected and changes nothing. RNG state is part of the save, so a restored game
// rolls exactly what the original would have.
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { GameClock } from '../core/Clock';
import { Rng } from '../core/Rng';
import { advanceClock, initClocks, parseClockDelta } from './Clocks';
import { phaseBlock, type Phase } from './Cycle';
import { bandFor, rollPool, spend } from './DicePool';
import { driveStatus } from './Drives';
import { applyDelta, canAfford, poolSize, resolveUpkeep } from './Resources';
import { slotBlock } from './Slots';
import type { Balance, ClockState, DieState, DriveStatus, Effects, Resources, SimContent, SimSave, SimSnapshot, SlotDef } from './types';

export class Sim {
  private cycle = 1;
  private phase: Phase = 'awaitingRoll';
  private resources: Resources;
  private dice: DieState[] = [];
  private clocks: Record<string, ClockState>;
  private flags = new Set<string>();
  private slotUses: Record<string, number> = {};
  private runEnded: SimSnapshot['runEnded'] = null;
  private drives: Record<string, DriveStatus> = {};
  private readonly slots: Map<string, SlotDef>;
  private readonly clockTime: GameClock;
  private readonly unsubscribe: (() => void)[] = [];

  constructor(
    private readonly content: SimContent,
    private readonly balance: Balance,
    private rng: Rng,
    private readonly bus: EventBus<GameEvents>,
  ) {
    this.resources = { ...balance.start };
    this.clocks = initClocks(content.clocks);
    this.slots = new Map(content.slots.map((s) => [s.id, s]));
    this.clockTime = new GameClock(balance.clock);
    this.drives = Object.fromEntries(content.drives.map((d) => [d.id, 'locked' as DriveStatus]));
    this.refreshDrives(false);
    this.unsubscribe.push(
      bus.on('cmd:rollDice', () => this.roll()),
      bus.on('cmd:assignDie', (p) => this.assign(p.die, p.slot)),
      bus.on('cmd:buy', (p) => this.buy(p.location, p.item)),
      bus.on('cmd:endCycle', () => this.endCycle()),
      bus.on('cmd:applyEffects', (p) => this.effects(p.effects)),
    );
  }

  static restore(content: SimContent, balance: Balance, save: SimSave, bus: EventBus<GameEvents>): Sim {
    const sim = new Sim(content, balance, Rng.restore(save.rng), bus);
    for (const [id, value] of Object.entries(save.clocks)) {
      const c = sim.clocks[id];
      if (!c) throw new Error(`Sim.restore: save names unknown clock "${id}"`);
      sim.clocks[id] = { ...c, value, filled: value >= c.segments };
    }
    for (const id of save.completedDrives) {
      if (!(id in sim.drives)) throw new Error(`Sim.restore: save names unknown drive "${id}"`);
      sim.drives[id] = 'complete';
    }
    sim.cycle = save.cycle;
    sim.phase = save.phase;
    sim.resources = { ...save.resources };
    sim.dice = save.dice.map((d) => ({ ...d }));
    sim.flags = new Set(save.flags);
    sim.slotUses = { ...save.slotUses };
    sim.runEnded = save.runEnded;
    sim.refreshDrives(false);
    return sim;
  }

  dispose(): void {
    for (const off of this.unsubscribe) off();
  }

  snapshot(): SimSnapshot {
    return {
      cycle: this.cycle,
      hour: this.clockTime.hourAt(this.dice.filter((d) => d.spent).length),
      phase: this.phase,
      resources: { ...this.resources },
      dice: this.dice.map((d) => ({ ...d })),
      clocks: Object.fromEntries(Object.entries(this.clocks).map(([k, v]) => [k, { ...v }])),
      drives: { ...this.drives },
      flags: [...this.flags].sort(),
      slotUses: { ...this.slotUses },
      runEnded: this.runEnded,
    };
  }

  serialize(): SimSave {
    return {
      cycle: this.cycle,
      phase: this.phase,
      resources: { ...this.resources },
      dice: this.dice.map((d) => ({ ...d })),
      clocks: Object.fromEntries(Object.entries(this.clocks).map(([k, v]) => [k, v.value])),
      flags: [...this.flags].sort(),
      slotUses: { ...this.slotUses },
      runEnded: this.runEnded,
      completedDrives: Object.entries(this.drives)
        .filter(([, s]) => s === 'complete')
        .map(([id]) => id),
      rng: this.rng.state(),
    };
  }

  private reject(command: string, reason: string): void {
    this.bus.emit('sim:rejected', { command, reason });
  }

  private emitState(): void {
    this.bus.emit('sim:state', this.snapshot());
  }

  private roll(): void {
    const block = phaseBlock('roll', this.phase);
    if (block) return this.reject('rollDice', block);
    this.dice = rollPool(poolSize(this.resources.condition, this.balance), this.rng);
    this.phase = 'shift';
    this.bus.emit('sim:rolled', { values: this.dice.map((d) => d.value) });
    this.emitState();
  }

  private assign(die: number, slotId: string): void {
    const block = phaseBlock('assign', this.phase);
    if (block) return this.reject('assignDie', block);
    const slot = this.slots.get(slotId);
    if (!slot) return this.reject('assignDie', `unknown slot "${slotId}"`);
    const d = this.dice[die];
    if (!d) return this.reject('assignDie', `no die ${die}`);
    if (d.spent) return this.reject('assignDie', `die ${die} is already spent`);
    const why = slotBlock(slot, this.snapshot());
    if (why) return this.reject('assignDie', why);

    this.dice = spend(this.dice, die);
    this.slotUses[slot.id] = (this.slotUses[slot.id] ?? 0) + 1;
    const band = bandFor(d.value, slot.risk, this.balance.bands);
    const outcome = slot.outcomes[band];
    this.bus.emit('sim:slotResolved', { slot: slot.id, die, value: d.value, band, outcome });
    this.apply(outcome);
    this.emitState();
  }

  private buy(locationId: string, itemId: string): void {
    const block = phaseBlock('buy', this.phase);
    if (block) return this.reject('buy', block);
    const loc = this.content.locations.find((l) => l.id === locationId);
    if (!loc) return this.reject('buy', `unknown location "${locationId}"`);
    const item = loc.shop.find((i) => i.id === itemId);
    if (!item) return this.reject('buy', `unknown item "${itemId}"`);
    if (!canAfford(this.resources, item.cost)) return this.reject('buy', `needs ${item.cost} cred`);
    this.resources = applyDelta(this.resources, { cred: -item.cost }, this.balance);
    this.bus.emit('sim:bought', { location: loc.id, item: item.id, cost: item.cost });
    this.apply(item.effects);
    this.emitState();
  }

  private endCycle(): void {
    const block = phaseBlock('end', this.phase);
    if (block) return this.reject('endCycle', block);
    const before = { ...this.resources };
    const up = resolveUpkeep(this.resources, this.balance);
    this.resources = up.after;
    this.bus.emit('sim:upkeep', { cycle: this.cycle, energyLost: up.energyLost, conditionLost: up.conditionLost, before, after: { ...up.after } });
    this.cycle += 1;
    this.dice = [];
    this.slotUses = {};
    this.phase = 'awaitingRoll';
    this.checkDeath();
    this.emitState();
  }

  private effects(e: Effects): void {
    const block = phaseBlock('effects', this.phase);
    if (block) return this.reject('applyEffects', block);
    this.apply(e);
    this.emitState();
  }

  /** Applies resource, clock and flag effects, then fires fills, drive completions and death. */
  private apply(e: Effects): void {
    this.resources = applyDelta(this.resources, e, this.balance);
    for (const f of e.flags ?? []) this.flags.add(f);
    for (const f of e.clearFlags ?? []) this.flags.delete(f);
    if (e.clock) {
      const { id, delta } = parseClockDelta(e.clock);
      const r = advanceClock(this.clocks, id, delta);
      this.clocks = r.state;
      if (r.filled) {
        const def = this.content.clocks.find((c) => c.id === id);
        this.bus.emit('sim:clockFilled', { clock: id, event: def?.onFill ?? null });
      }
    }
    this.refreshDrives(true);
    this.checkDeath();
  }

  private refreshDrives(announce: boolean): void {
    for (const def of this.content.drives) {
      const before = this.drives[def.id];
      const now = driveStatus(def, this.snapshot());
      this.drives[def.id] = now;
      if (announce && now === 'complete' && before !== 'complete') this.bus.emit('sim:driveCompleted', { drive: def.id });
    }
  }

  private checkDeath(): void {
    if (this.runEnded || this.resources.condition > 0) return;
    this.runEnded = { reason: 'condition' };
    this.phase = 'ended';
    this.bus.emit('sim:runEnded', { reason: 'condition' });
  }
}
