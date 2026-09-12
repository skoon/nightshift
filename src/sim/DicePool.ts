import type { Balance, Band, Risk } from './Types.ts';
export function poolSize(condition: number, balance: Balance): number { return Math.max(balance.pool.min, Math.min(balance.pool.max, Math.floor(condition / balance.pool.divisor) + 1)); }
export function band(value: number, risk: Risk, balance: Balance): Band { if (!Number.isInteger(value) || value < 1 || value > 6)
    throw new Error('Die must be 1–6'); return balance.bands[risk][value - 1]!; }
export function nextRandom(state: number): [
    number,
    number
] { const next = (Math.imul(state, 1664525) + 1013904223) >>> 0; return [next, next / 4294967296]; }
export function roll(condition: number, rng: number, balance: Balance): {
    dice: {
        id: number;
        value: number;
        spent: boolean;
    }[];
    rng: number;
} { const dice = []; for (let i = 0; i < poolSize(condition, balance); i++) {
    const result = nextRandom(rng);
    rng = result[0];
    dice.push({ id: i, value: 1 + Math.floor(result[1] * 6), spent: false });
} return { dice, rng }; }
