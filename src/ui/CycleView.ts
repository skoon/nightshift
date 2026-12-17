// Shift boundaries: the dice tumble after a roll, the upkeep summary after a shift, and the confirm
// for ending a shift with dice unspent. End cards live in EndView.
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import { dieEl, h, keyCap } from './dom';
import type { Modals } from './Modals';
import { upkeepModel } from './viewModels';

const TUMBLE_MS = 650;
const HOLD_MS = 1100;

export class CycleView {
  private rollEl: HTMLElement | null = null;
  private readonly timers: number[] = [];

  constructor(
    private readonly parent: HTMLElement,
    private readonly bus: EventBus<GameEvents>,
    private readonly modals: Modals,
  ) {
    bus.on('sim:rolled', (p) => this.showRoll(p.values));
    bus.on('sim:upkeep', (p) => this.showUpkeep(p));
  }

  private showRoll(values: number[]): void {
    for (const t of this.timers.splice(0)) window.clearTimeout(t);
    this.rollEl?.remove();
    const el = h('div', { class: 'roll-overlay' });
    this.rollEl = el;
    this.parent.append(el);
    const started = performance.now();
    const tick = (): void => {
      const settled = performance.now() - started >= TUMBLE_MS;
      el.replaceChildren(...values.map((v) => {
        const d = dieEl(settled ? v : 1 + Math.floor(Math.random() * 6));
        if (!settled) d.classList.add('tumble');
        return d;
      }));
      if (!settled) this.timers.push(window.setTimeout(tick, 70));
      else {
        this.timers.push(window.setTimeout(() => el.classList.add('fade'), HOLD_MS));
        this.timers.push(window.setTimeout(() => el.remove(), HOLD_MS + 450));
      }
    };
    tick();
  }

  private modal(id: string, panel: HTMLElement, onKey: (k: string) => void): () => void {
    const veil = h('div', { class: 'modal-veil' }, [panel]);
    this.parent.append(veil);
    const close = (): void => {
      veil.remove();
      this.modals.close(id);
    };
    this.modals.open(id, onKey);
    return close;
  }

  private showUpkeep(e: GameEvents['sim:upkeep']): void {
    const m = upkeepModel(e);
    let close = (): void => undefined;
    const done = (): void => close();
    const panel = h('div', { class: 'panel upkeep' }, [
      h('h2', { text: m.title }),
      h('div', { class: 'blurb', text: 'Upkeep comes due at the end of every shift.' }),
      h('table', {}, m.rows.map((r) => h('tr', {}, [h('td', { text: r.label }), h('td', { class: 'num', text: String(r.before) }), h('td', { class: 'num', text: '→' }), h('td', { class: `num${r.after < r.before ? ' down' : ''}`, text: String(r.after) })]))),
      m.warning !== null && h('div', { class: 'warn', text: m.warning }),
      h('div', { class: 'foot' }, [h('button', { class: 'act', onClick: done }, [keyCap('Enter'), 'next shift'])]),
    ]);
    close = this.modal('upkeep', panel, (k) => {
      if (k === 'enter' || k === 'e' || k === ' ' || k === 'escape') done();
    });
  }

  /** Asks before ending a shift with dice still unspent. */
  confirmEndShift(unspent: number, onYes: () => void): void {
    let close = (): void => undefined;
    const yes = (): void => {
      close();
      onYes();
    };
    const panel = h('div', { class: 'panel' }, [
      h('h2', { text: 'End the shift?' }),
      h('div', { class: 'blurb', text: `${unspent} ${unspent === 1 ? 'die' : 'dice'} still unspent. They don't carry over.` }),
      h('div', { class: 'foot' }, [h('button', { class: 'act emph', onClick: yes }, [keyCap('Enter'), 'end shift']), h('button', { class: 'act', onClick: () => close() }, [keyCap('Esc'), 'keep working'])]),
    ]);
    close = this.modal('confirm-end', panel, (k) => {
      if (k === 'enter' || k === 'n') yes();
      else if (k === 'escape') close();
    });
  }
}
