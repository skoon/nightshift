import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cycle } from '../src/sim/Cycle.ts';
import type { Balance, Slot } from '../src/sim/Types.ts';
import { DialogueGraph } from '../src/narrative/DialogueGraph.ts';
import type { Graph } from '../src/narrative/DialogueSchema.ts';
import { validateSave } from '../src/core/SaveGame.ts';
import { Controller } from '../src/world/Controller.ts';
import { generate } from '../src/world/DistrictGen.ts';
import { validateContent } from '../scripts/content-schema.mjs';
const read = (name: string) => JSON.parse(readFileSync(`src/content/district-01/${name}.json`, 'utf8'));
const balance = read('balance') as Balance, slots = read('slots') as Slot[], graphs = read('dialogue') as Graph[];
test('schema validates authored content and rejects a broken edge', () => { assert.ok(validateContent(graphs, slots, balance).words >= 4000); const bad = structuredClone(graphs); bad[0]!.nodes.start!.choices[0]!.to = 'missing'; assert.throws(() => validateContent(bad, slots, balance)); });
test('three threads reachable, conditional choice checked, one-shot donation cannot repeat', () => { const c = new Cycle(balance, slots), engine = new DialogueGraph(graphs, c); for (const location of ['kudo', 'clinic', 'relay'])
    assert.ok(engine.available(location, c.snapshot)); engine.start('kudo'); engine.choose(1); assert.equal(c.snapshot.resources.cred, 3); assert.equal(c.snapshot.clocks['kudo-trust'], 1); engine.choose(0); const current = engine.current(c.snapshot); assert.equal(current?.node.speaker, 'Kudo'); engine.choose(1); assert.equal(c.snapshot.resources.cred, 3); });
test('mid-conversation save restores exact position and does not repeat entry effects', () => { const a = new Cycle(balance, slots), engine = new DialogueGraph(graphs, a); engine.start('kudo'); engine.choose(1); const world = new Controller(generate(73)); const save = JSON.parse(JSON.stringify({ schema: 1, state: a.snapshot, position: world.position, savedAt: new Date().toISOString() })); assert.ok(validateSave(save, balance, graphs)); const b = new Cycle(balance, slots); b.commands.emit({ type: 'restore', state: save.state }); assert.deepEqual(b.snapshot, a.snapshot); const restored = new DialogueGraph(graphs, b); assert.equal(restored.current(b.snapshot)?.node.text, engine.current(a.snapshot)?.node.text); save.state.dice[0].value = 7; assert.ok(!validateSave(save, balance, graphs)); });
test('housing arc can complete using real slots from ten starting seeds', () => { for (let seed = 1; seed <= 10; seed++) {
    const c = new Cycle(balance, slots, seed), engine = new DialogueGraph(graphs, c);
    let guard = 0;
    const talk = () => { if (engine.available('kudo', c.snapshot)) {
        engine.start('kudo');
        let n = 0;
        while (c.snapshot.dialogue && n++ < 20) {
            const current = engine.current(c.snapshot)!;
            assert.ok(current.choices.length);
            engine.choose(current.choices[0]!.index);
        }
        assert.ok(n < 20);
    } };
    talk();
    while (c.snapshot.status === 'playing' && guard++ < 60) {
        for (const die of c.snapshot.dice) {
            const s = c.snapshot;
            const slot = s.resources.energy <= 1 ? 'rest' : s.clocks['kudo-trust']! < 6 ? 'dishes' : s.clocks.lease! < 8 ? 'ledgers' : 'signatures';
            c.commands.emit({ type: 'assign', slot, die: die.id });
            talk();
            if (c.snapshot.status !== 'playing')
                break;
        }
        if (c.snapshot.status === 'playing')
            c.commands.emit({ type: 'advance' });
    }
    assert.equal(c.snapshot.status, 'won');
    assert.ok(c.snapshot.cycle < 30);
} });

test('story stages cannot appear before their preceding conversation', () => {
 const c=new Cycle(balance,slots),engine=new DialogueGraph(graphs,c);
 c.commands.emit({type:'effect',effect:{clock:'kudo-trust:+6'}});
 c.commands.emit({type:'effect',effect:{clock:'lease:+8'}});
 assert.equal(engine.available('kudo',c.snapshot)?.id,'counter-first');
 engine.start('kudo');while(c.snapshot.dialogue)engine.choose(engine.current(c.snapshot)!.choices[0]!.index);
 assert.equal(engine.available('kudo',c.snapshot)?.id,'counter-trust');
});
test('save validator rejects out-of-bounds positions, blocked footprints, and invalid schema', () => {
 const c=new Cycle(balance,slots),world=new Controller(generate(73));
 const save={schema:1,state:c.snapshot,position:{...world.position},savedAt:new Date().toISOString()};
 assert.ok(validateSave(save,balance,graphs));
 const outside=structuredClone(save);outside.position.x=900;assert.ok(!validateSave(outside,balance,graphs));
 const blocked=structuredClone(save);blocked.position.x=generate(73).blocks[0]!.x;blocked.position.z=generate(73).blocks[0]!.z;assert.ok(!validateSave(blocked,balance,graphs));
 assert.ok(!validateSave({...save,schema:2},balance,graphs));
});
