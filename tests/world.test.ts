import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/world/DistrictGen.ts';
import { NavGrid } from '../src/world/NavGrid.ts';
test('ten deterministic distinct connected districts generate under 400ms', () => { const layouts = new Set<string>(); for (let seed = 0; seed < 10; seed++) {
    const t = performance.now(), d = generate(seed), nav = new NavGrid(d.blocks);
    assert.ok(performance.now() - t < 400);
    assert.deepEqual(d, generate(seed));
    layouts.add(JSON.stringify(d.blocks));
    assert.equal(nav.reachableCount(), nav.blocked.filter(v => !v).length);
    for (const p of d.places)
        assert.ok(nav.walkable(p.x, p.z));
    for (let i = 0; i < d.blocks.length; i++)
        for (let j = i + 1; j < d.blocks.length; j++) {
            const a = d.blocks[i]!, b = d.blocks[j]!;
            assert.ok(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 || Math.abs(a.z - b.z) >= (a.depth + b.depth) / 2);
        }
} assert.equal(layouts.size, 10); });
import { Controller } from '../src/world/Controller.ts';
test('controller blocks footprints and restores three interior doorway positions', () => { const d = generate(73), c = new Controller(d); const b = d.blocks[0]!; assert.ok(!c.nav.walkable(b.x, b.z)); for (const door of d.places.filter(p => p.interior)) {
    c.bus.emit({ type: 'travel', id: door.id });
    for (let i = 0; i < 35; i++)
        c.bus.emit({ type: 'move', dx: 0, dz: -1, dt: 1 / 60 });
    assert.equal(c.position.interior, door.id);
    c.bus.emit({ type: 'exit' });
    assert.equal(c.position.interior, null);
    assert.equal(c.position.x, door.x);
    assert.equal(c.position.z, door.z + 1.4);
} });
