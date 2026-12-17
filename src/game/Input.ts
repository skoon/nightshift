// Keyboard state. Movement is read continuously; actions are edge-triggered presses consumed once.
// Losing focus releases everything, so a key held while alt-tabbing never sticks.
import type { MoveInput } from '../world/Player';

export type Action = 'interact' | 'cancel' | 'map' | 'drives' | 'roll' | 'endShift' | 'mute';

const ACTIONS: Readonly<Record<string, Action>> = {
  e: 'interact',
  enter: 'interact',
  ' ': 'interact',
  escape: 'cancel',
  tab: 'drives',
  m: 'map',
  r: 'roll',
  n: 'endShift',
  v: 'mute',
};

const AXES: Readonly<Record<string, [number, number]>> = {
  w: [0, 1],
  arrowup: [0, 1],
  s: [0, -1],
  arrowdown: [0, -1],
  a: [-1, 0],
  arrowleft: [-1, 0],
  d: [1, 0],
  arrowright: [1, 0],
};

export class Input {
  private readonly held = new Set<string>();
  private readonly presses = new Set<Action>();

  constructor(target: EventTarget) {
    target.addEventListener('keydown', (e) => this.down(e as KeyboardEvent));
    target.addEventListener('keyup', (e) => this.held.delete((e as KeyboardEvent).key.toLowerCase()));
    target.addEventListener('blur', () => {
      this.held.clear();
      this.presses.clear();
    });
  }

  private down(e: KeyboardEvent): void {
    const k = e.key.toLowerCase();
    if (k === 'tab') e.preventDefault();
    this.held.add(k);
    const action = ACTIONS[k];
    if (action && !e.repeat) this.presses.add(action);
  }

  move(): MoveInput {
    let x = 0;
    let y = 0;
    for (const [k, [ax, ay]] of Object.entries(AXES)) {
      if (!this.held.has(k)) continue;
      x += ax;
      y += ay;
    }
    return { x: Math.sign(x), y: Math.sign(y), run: this.held.has('shift') };
  }

  /** True once per press of the action's key. */
  consume(a: Action): boolean {
    return this.presses.delete(a);
  }

  /** Drops queued presses (used when a modal takes over). */
  flush(): void {
    this.presses.clear();
  }
}
