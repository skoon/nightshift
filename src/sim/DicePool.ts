/**
 * Seeded RNG (mulberry32) and dice pool rolling. No Math.random() — every
 * roll must be reproducible from a seed so a given seed + action sequence
 * always produces the same 20-cycle outcome.
 */

/** mulberry32: tiny, fast, good-enough-for-a-game-die seeded PRNG. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function rng(): number {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pool size = clamp(floor(condition / 20) + 1, 1, 5). §4.1 */
export function poolSize(condition: number): number {
  return Math.max(1, Math.min(5, Math.floor(condition / 20) + 1));
}

/** Rolls `size` d6 using the supplied RNG. */
export function rollDice(rng: () => number, size: number): number[] {
  const dice: number[] = [];
  for (let i = 0; i < size; i++) dice.push(Math.floor(rng() * 6) + 1);
  return dice;
}
