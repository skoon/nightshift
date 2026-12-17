// End cards: "Shutdown" when Condition reaches 0, and the "A Seat at the Counter" ending, after
// which the run carries on.
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { h, keyCap } from './dom';
import type { Modals } from './Modals';

export class EndView {
  constructor(
    private readonly parent: HTMLElement,
    bus: EventBus<GameEvents>,
    private readonly modals: Modals,
    private readonly onNewShift: () => void,
  ) {
    bus.on('sim:runEnded', () => this.showShutdown());
  }

  private card(id: string, cls: string, title: string, lines: string[], action: HTMLElement, onKey: (k: string) => void): () => void {
    const veil = h('div', { class: 'modal-veil' }, [
      h('div', { class: `panel end-card ${cls}` }, [h('h2', { text: title }), ...lines.map((t) => h('p', { class: 'blurb', text: t })), h('div', { class: 'foot' }, [action])]),
    ]);
    this.parent.append(veil);
    this.modals.open(id, onKey);
    return () => {
      veil.remove();
      this.modals.close(id);
    };
  }

  showShutdown(): void {
    const act = h('button', { class: 'act emph', onClick: () => this.onNewShift() }, [keyCap('Enter'), 'new shift']);
    this.card('end-shutdown', 'shutdown', 'Shutdown', [
      'Condition 0. The chassis folds in on its own diagnostics, and the last thing it logs is the rain.',
      'The Sump keeps its own hours. Somebody else will sleep behind the vents by morning.',
    ], act, (k) => k === 'enter' && this.onNewShift());
  }

  showCounter(): void {
    let close = (): void => undefined;
    const act = h('button', { class: 'act emph', onClick: () => close() }, [keyCap('Enter'), 'keep playing']);
    close = this.card('end-counter', 'counter', 'A Seat at the Counter', [
      "The stand is back on the platform and the renewal is stamped. Kudo doesn't say thank you. He sets a second stool behind the counter, out of the rain, and leaves it there.",
      'Ide is still holding paper on half the block, and the pump station is still drowning. The night goes on.',
    ], act, (k) => (k === 'enter' || k === 'escape') && close());
  }
}
