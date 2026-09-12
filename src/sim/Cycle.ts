import { EventBus } from '../core/EventBus.ts';
import { roll, band } from './DicePool.ts';
import { applyResources, upkeep } from './Resources.ts';
import { advanceClock } from './Clocks.ts';
import { meets } from './Drives.ts';
import type { Balance, Command, Effect, Slot, State } from './Types.ts';
export class Cycle {
    readonly commands = new EventBus<Command>();
    readonly changes = new EventBus<Readonly<State>>();
    private value: State;
    readonly balance: Balance;
    readonly slots: Slot[];
    constructor(balance: Balance, slots: Slot[], seed = 73) { this.balance = balance; this.slots = slots; this.value = this.fresh(seed); this.commands.subscribe(e => { this.reduce(e); this.changes.emit(this.snapshot); }); }
    get snapshot(): State { return structuredClone(this.value); }
    private fresh(seed: number): State { const rolled = roll(this.balance.initial.condition, seed, this.balance); return { version: 1, seed, rng: rolled.rng, cycle: 1, resources: { ...this.balance.initial }, dice: rolled.dice, clocks: Object.fromEntries(this.balance.clocks.map(c => [c.id, 0])), completedClocks: [], flags: [], visitedNodes: [], dialogue: null, status: 'playing', log: ['You wake beneath Vent Six. Four good hours of sleep. Three of them yours.'], lastOutcome: 'Movement is free. Spend a die to work. End the cycle when you are ready.', actions: 0 }; }
    private note(text: string): void { this.value.lastOutcome = text; this.value.log.unshift(text); this.value.log = this.value.log.slice(0, 60); }
    private effect(effect: Effect): void { this.value.resources = applyResources(this.value.resources, effect, this.balance); if (effect.clock) {
        const filled = advanceClock(this.value, effect.clock, this.balance);
        if (filled)
            this.note(`Clock complete: ${filled}. A new conversation is available.`);
    } if (effect.flag && !this.value.flags.includes(effect.flag))
        this.value.flags.push(effect.flag); if (effect.text)
        this.note(effect.text); if (effect.ending)
        this.value.status = 'won'; if (this.value.resources.condition === 0)
        this.value.status = 'dead'; }
    private reduce(e: Command): void {
        if (e.type === 'new') {
            this.value = this.fresh(e.seed);
            return;
        }
        if (e.type === 'restore') {
            this.value = structuredClone(e.state);
            return;
        }
        if (this.value.status !== 'playing')
            return;
        if (e.type === 'dialogue') {
            this.value.dialogue = e.position;
            if (e.entry) {
                const seen = this.value.visitedNodes.includes(e.entry.key);
                if (!seen)
                    this.value.visitedNodes.push(e.entry.key);
                if ((!e.entry.once || !seen) && e.entry.effect)
                    this.effect(e.entry.effect);
            }
            return;
        }
        if (e.type === 'effect') {
            this.effect(e.effect);
            return;
        }
        if (this.value.dialogue) {
            this.note('Finish the conversation first.');
            return;
        }
        if (e.type === 'advance') {
            this.value.resources = upkeep(this.value.resources, this.balance);
            this.value.cycle++;
            if (this.value.resources.condition === 0) {
                this.value.status = 'dead';
                this.note('Your body closes its last open account.');
                return;
            }
            const result = roll(this.value.resources.condition, this.value.rng, this.balance);
            this.value.rng = result.rng;
            this.value.dice = result.dice;
            this.note(`Cycle ${this.value.cycle}. Upkeep: energy −1${this.value.resources.energy === 0 ? ', condition −1' : ''}. A new handful of possibilities.`);
            return;
        }
        const slot = this.slots.find(s => s.id === e.slot), die = this.value.dice.find(d => d.id === e.die);
        if (!slot || !die || die.spent || !meets(this.value, slot.unlockIf, this.balance))
            return;
        if (slot.cost && Object.entries(slot.cost).some(([key, value]) => this.value.resources[key as keyof typeof this.value.resources] < value)) {
            this.note('You cannot cover the cost. Your die was not spent.');
            return;
        }
        if (slot.cost)
            this.value.resources = applyResources(this.value.resources, { cred: -(slot.cost.cred ?? 0), energy: -(slot.cost.energy ?? 0), condition: -(slot.cost.condition ?? 0) }, this.balance);
        die.spent = true;
        this.value.actions++;
        const outcome = band(die.value, slot.risk, this.balance);
        this.effect(slot.outcomes[outcome]);
    }
}
