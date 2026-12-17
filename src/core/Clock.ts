// In-game time. Each cycle is one night shift: it starts at shiftStartHour and every die spent
// moves the clock hoursPerDie forward (DECISIONS.md, "Time of day").

export interface ClockConfig {
  shiftStartHour: number;
  hoursPerDie: number;
}

export class GameClock {
  constructor(private readonly c: ClockConfig) {}

  hourAt(diceSpent: number): number {
    return this.c.shiftStartHour + diceSpent * this.c.hoursPerDie;
  }
}

export function formatHour(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.round((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
