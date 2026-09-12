import { NavGrid } from '../world/NavGrid.ts';
import { generate } from '../world/DistrictGen.ts';
import type { State, Balance } from '../sim/Types.ts';
import type { Graph } from '../narrative/DialogueSchema.ts';
import type { Position } from '../world/Controller.ts';
export interface SaveData {
    schema: 1;
    state: State;
    position: Position;
    savedAt: string;
}
function record(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
export function validateSave(value: unknown, balance: Balance, graphs: Graph[]): value is SaveData {
    if (!record(value) || value.schema !== 1 || !record(value.state) || !record(value.position) || typeof value.savedAt !== 'string')
        return false;
    const s = value.state, p = value.position;
    if (s.version !== 1 || !Number.isInteger(s.cycle) || Number(s.cycle) < 1 || !Number.isInteger(s.seed) || !Number.isInteger(s.rng) || !record(s.resources) || !record(s.clocks) || !Array.isArray(s.dice) || s.dice.length < 1 || s.dice.length > 5)
        return false;
    for (const key of ['condition', 'energy', 'cred']) {
        const n = s.resources[key];
        if (typeof n !== 'number' || !Number.isFinite(n) || n < 0)
            return false;
    }
    if (Number(s.resources.condition) > 100 || Number(s.resources.energy) > 6)
        return false;
    for (const c of balance.clocks) {
        const n = s.clocks[c.id];
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > c.size)
            return false;
    }
    for (const key of ['flags', 'visitedNodes', 'completedClocks', 'log'])
        if (!Array.isArray(s[key]) || !s[key].every(v => typeof v === 'string'))
            return false;
    if (!s.dice.every(d => record(d) && Number.isInteger(d.id) && Number(d.id) >= 0 && Number.isInteger(d.value) && Number(d.value) >= 1 && Number(d.value) <= 6 && typeof d.spent === 'boolean') || new Set(s.dice.map(d => (d as Record<string, unknown>).id)).size !== s.dice.length)
        return false;
    if (!['playing', 'won', 'dead'].includes(String(s.status)) || typeof s.lastOutcome !== 'string' || !Number.isInteger(s.actions))
        return false;
    if (s.dialogue !== null) {
        if (!record(s.dialogue))
            return false;
        const position = s.dialogue;
        const g = graphs.find(g => g.id === position.graph);
        if (!g || typeof position.node !== 'string' || !g.nodes[position.node])
            return false;
    }
    for (const key of ['x', 'z', 'returnX', 'returnZ', 'direction', 'step'])
        if (typeof p[key] !== 'number' || !Number.isFinite(p[key]) || Math.abs(p[key]) > 100000)
            return false;
    if (Math.abs(Number(p.x)) >= 32 || Math.abs(Number(p.z)) >= 32 || Math.abs(Number(p.returnX)) >= 32 || Math.abs(Number(p.returnZ)) >= 32 || Number(p.direction) < 0 || Number(p.direction) > 7 || Number(p.step) < 0)
        return false;
    if (p.interior !== null && (Math.abs(Number(p.x)) > 5 || Number(p.z) < -4 || Number(p.z) > 4.5))
        return false;
    const nav = new NavGrid(generate(73).blocks);
    if (!nav.walkable(Number(p.returnX), Number(p.returnZ)) || (p.interior === null && !nav.walkable(Number(p.x), Number(p.z))))
        return false;
    return (p.interior === null || ['kudo', 'clinic', 'relay'].includes(String(p.interior))) && typeof p.moving === 'boolean';
}
export class SaveGame {
    static readonly key = 'nightshift.save.v1';
    static write(state: State, position: Readonly<Position>): boolean { try {
        localStorage.setItem(this.key, JSON.stringify({ schema: 1, state, position, savedAt: new Date().toISOString() }));
        return true;
    }
    catch {
        return false;
    } }
    static read(balance: Balance, graphs: Graph[]): SaveData | null { try {
        const value: unknown = JSON.parse(localStorage.getItem(this.key) ?? 'null');
        return validateSave(value, balance, graphs) ? value : null;
    }
    catch {
        return null;
    } }
}
