import { readFileSync } from 'node:fs';
export function validateContent(graphs, slots, balance) {
    const fail = m => { throw Error(`Content validation: ${m}`); };
    const obj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
    const clockIds = new Set(balance.clocks.map(c => c.id));
    const driveIds = new Set(balance.drives.map(d => d.id));
    const locations = new Set(['kudo', 'clinic', 'relay', 'dock', 'market', 'garden', 'laundry', 'archive', 'substation', 'shelter', 'union', 'ferry']);
    const req = r => { if (r === null || r === undefined)
        return; if (!obj(r))
        fail('requirement must be an object'); if (r.clock && !clockIds.has(r.clock))
        fail('unknown clock'); if (r.drive && !driveIds.has(r.drive))
        fail('unknown drive'); for (const k of ['min', 'cred', 'energy', 'condition'])
        if (r[k] !== undefined && (!Number.isFinite(r[k]) || r[k] < 0))
            fail('invalid requirement value'); };
    const effect = e => { if (e === undefined)
        return; if (!obj(e))
        fail('effect must be an object'); for (const k of ['cred', 'energy', 'condition'])
        if (e[k] !== undefined && !Number.isFinite(e[k]))
            fail('invalid resource effect'); if (e.clock) {
        const [id, delta] = e.clock.split(':');
        if (!clockIds.has(id) || !delta || !Number.isInteger(Number(delta)))
            fail('invalid clock effect');
    } if (e.ending !== undefined && typeof e.ending !== 'boolean')
        fail('invalid ending'); };
    if (!Array.isArray(graphs) || graphs.length < 3)
        fail('expected three story threads');
    const ids = new Set();
    let words = 0;
    for (const g of graphs) {
        if (!obj(g) || typeof g.id !== 'string' || ids.has(g.id) || !locations.has(g.location) || !obj(g.nodes) || !g.nodes.start)
            fail('invalid graph');
        ids.add(g.id);
        req(g.requires);
        for (const [id, n] of Object.entries(g.nodes)) {
            if (!obj(n) || typeof n.text !== 'string' || !n.text.trim() || typeof n.speaker !== 'string' || !['kudo', 'clinic', 'relay'].includes(n.portrait) || !Array.isArray(n.choices) || !n.choices.length)
                fail(`bad node ${id}`);
            words += n.text.split(/\s+/).length;
            effect(n.effects);
            for (const c of n.choices) {
                if (!obj(c) || typeof c.text !== 'string' || (c.to !== null && !g.nodes[c.to]))
                    fail(`broken choice in ${id}`);
                req(c.requires);
            }
        }
        const visited = new Set(), queue = ['start'];
        while (queue.length) {
            const n = queue.pop();
            if (visited.has(n))
                continue;
            visited.add(n);
            for (const c of g.nodes[n].choices)
                if (c.to)
                    queue.push(c.to);
        }
        if (visited.size !== Object.keys(g.nodes).length)
            fail(`unreachable node in ${g.id}`);
        const terminating = new Set(Object.entries(g.nodes).filter(([, n]) => n.choices.some(c => c.to === null)).map(([id]) => id));
        let changed = true;
        while (changed) {
            changed = false;
            for (const [id, n] of Object.entries(g.nodes))
                if (!terminating.has(id) && n.choices.some(c => terminating.has(c.to))) {
                    terminating.add(id);
                    changed = true;
                }
        }
        if (terminating.size !== Object.keys(g.nodes).length)
            fail(`nonterminating graph ${g.id}`);
    }
    if (words < 4000)
        fail(`only ${words} authored words; expected at least 4000`);
    const slotIds = new Set();
    for (const s of slots) {
        if (!obj(s) || slotIds.has(s.id) || !locations.has(s.location) || !['safe', 'standard', 'dangerous'].includes(s.risk))
            fail('invalid slot');
        slotIds.add(s.id);
        req(s.unlockIf);
        for (const band of ['positive', 'neutral', 'negative']) {
            if (!s.outcomes?.[band] || typeof s.outcomes[band].text !== 'string')
                fail('missing outcome');
            effect(s.outcomes[band]);
        }
    }
    return { graphs: graphs.length, words, slots: slots.length };
}
export function readContent() { const read = name => JSON.parse(readFileSync(`src/content/district-01/${name}.json`, 'utf8')); return [read('dialogue'), read('slots'), read('balance')]; }
