import { describe, expect, it } from 'vitest';
import { formatHour, GameClock } from '../../src/core/Clock';

describe('GameClock', () => {
  const clock = new GameClock({ shiftStartHour: 20, hoursPerDie: 2 });
  it('starts the shift at 20:00', () => expect(clock.hourAt(0)).toBe(20));
  it('moves two hours per die spent', () => {
    expect(clock.hourAt(3)).toBe(26);
    expect(clock.hourAt(5)).toBe(30);
  });
  it('formats hours past midnight on a 24 h clock', () => {
    expect(formatHour(20)).toBe('20:00');
    expect(formatHour(26)).toBe('02:00');
    expect(formatHour(30)).toBe('06:00');
    expect(formatHour(23.5)).toBe('23:30');
  });
});
