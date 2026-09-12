import type { Balance, State } from './Types.ts';
export function advanceClock(state: State, expression: string, balance: Balance): string | null { const [id, raw] = expression.split(':'); const spec = balance.clocks.find(c => c.id === id); const delta = Number(raw); if (!id || !spec || !Number.isFinite(delta))
    return null; const old = state.clocks[id] ?? 0; state.clocks[id] = Math.max(0, Math.min(spec.size, old + delta)); if (state.clocks[id] === spec.size && !state.completedClocks.includes(id)) {
    state.completedClocks.push(id);
    return spec.label;
} return null; }
