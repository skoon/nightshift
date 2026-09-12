import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { poolSize, band } from '../src/sim/DicePool.ts';
import { upkeep } from '../src/sim/Resources.ts';
import { Cycle } from '../src/sim/Cycle.ts';
import type { Balance, Slot } from '../src/sim/Types.ts';
const balance = JSON.parse(readFileSync('src/content/district-01/balance.json', 'utf8')) as Balance;
test('all eighteen risk/value bands and pool boundaries', () => { for (const risk of ['safe', 'standard', 'dangerous'] as const)
    for (let i = 1; i <= 6; i++)
        assert.equal(band(i, risk, balance), balance.bands[risk][i - 1]); assert.throws(() => band(0, 'safe', balance)); for (const [condition, size] of [[0, 1], [19, 1], [20, 2], [39, 2], [40, 3], [60, 4], [80, 5], [100, 5]])
    assert.equal(poolSize(condition!, balance), size); });
test('upkeep resolves energy before starvation and condition zero ends run', () => { assert.deepEqual(upkeep({ condition: 40, energy: 2, cred: 3 }, balance), { condition: 40, energy: 1, cred: 3 }); assert.deepEqual(upkeep({ condition: 40, energy: 1, cred: 3 }, balance), { condition: 39, energy: 0, cred: 3 }); const c = new Cycle(balance, []); c.commands.emit({ type: 'effect', effect: { condition: -63, energy: -4 } }); c.commands.emit({ type: 'advance' }); assert.equal(c.snapshot.status, 'dead'); });
test('clocks clamp, fill once, regress and snapshot is isolated', () => { const c = new Cycle(balance, []); c.commands.emit({ type: 'effect', effect: { clock: 'kudo-trust:+7' } }); assert.equal(c.snapshot.clocks['kudo-trust'], 6); c.commands.emit({ type: 'effect', effect: { clock: 'kudo-trust:-2' } }); assert.equal(c.snapshot.clocks['kudo-trust'], 4); c.commands.emit({ type: 'effect', effect: { clock: 'kudo-trust:+2' } }); assert.equal(c.snapshot.completedClocks.length, 1); const copy = c.snapshot; copy.resources.cred = 999; assert.notEqual(c.snapshot.resources.cred, 999); });
test('20 cycles are deterministic, headless, and spent dice cannot be reused', () => { const slot: Slot = { id: 'work', location: 'dock', label: 'Work', risk: 'safe', unlockIf: null, outcomes: { negative: { cred: 1 }, neutral: { cred: 2 }, positive: { cred: 3 } } }; const a = new Cycle(balance, [slot]), b = new Cycle(balance, [slot]); for (let day = 0; day < 20; day++) {
    for (const c of [a, b]) {
        for (const d of c.snapshot.dice)
            c.commands.emit({ type: 'assign', slot: 'work', die: d.id });
        const before = c.snapshot.resources.cred;
        c.commands.emit({ type: 'assign', slot: 'work', die: 0 });
        assert.equal(c.snapshot.resources.cred, before);
        c.commands.emit({ type: 'advance' });
    }
    assert.deepEqual(a.snapshot, b.snapshot);
} assert.equal(a.snapshot.cycle, 21); assert.equal(a.snapshot.status, 'playing'); });

test('unaffordable and locked slots do not consume dice or resources', () => {
 const all=JSON.parse(readFileSync('src/content/district-01/slots.json','utf8')) as Slot[];
 const c=new Cycle(balance,all);const before=c.snapshot;
 c.commands.emit({type:'assign',slot:'maintenance',die:0});assert.deepEqual(c.snapshot.dice,before.dice);assert.deepEqual(c.snapshot.resources,before.resources);
 c.commands.emit({type:'assign',slot:'organize',die:0});assert.deepEqual(c.snapshot.dice,before.dice);assert.equal(c.snapshot.clocks.tenants,0);
});
