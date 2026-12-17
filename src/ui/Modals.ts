// Stack of open panels. The topmost one receives key presses (lower-cased key names); the game
// world listens to ui:modal and stops moving the player while any panel is open.
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';

type KeyHandler = (key: string, e: KeyboardEvent) => void;

export class Modals {
  private stack: { id: string; onKey: KeyHandler }[] = [];

  constructor(
    target: EventTarget,
    private readonly bus: EventBus<GameEvents>,
  ) {
    target.addEventListener('keydown', (ev) => {
      const e = ev as KeyboardEvent;
      const top = this.stack.at(-1);
      if (!top || e.repeat) return;
      top.onKey(e.key.toLowerCase(), e);
    });
  }

  get active(): boolean {
    return this.stack.length > 0;
  }

  isOpen(id: string): boolean {
    return this.stack.some((m) => m.id === id);
  }

  open(id: string, onKey: KeyHandler): void {
    const was = this.active;
    this.stack = this.stack.filter((m) => m.id !== id);
    this.stack.push({ id, onKey });
    if (!was) this.bus.emit('ui:modal', { open: true });
  }

  close(id: string): void {
    if (!this.isOpen(id)) return;
    this.stack = this.stack.filter((m) => m.id !== id);
    if (!this.active) this.bus.emit('ui:modal', { open: false });
  }
}
