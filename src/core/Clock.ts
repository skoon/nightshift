/** Monotonic wall clock. Isolated so tests can drive time deterministically. */
export interface Clock {
  now(): number;
}

export const realClock: Clock = { now: () => performance.now() };

export function fixedClock(start = 0): Clock & { advance(ms: number): void } {
  let t = start;
  return { now: () => t, advance: (ms: number) => void (t += ms) };
}
