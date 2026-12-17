// A location's panel: pick a die (1–5), move between rows (↑/↓ or W/S), Enter to assign or buy.
// After a die resolves it shows the outcome card until Enter. Everything shown comes from
// slotViewModel; everything done goes out as cmd:* on the bus.
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/events';
import type { Balance, Band, Labels, SimContent, SimSnapshot } from '../sim/types';
import { dieEl, h, keyCap } from './dom';
import type { Modals } from './Modals';
import { formatEffects, slotViewModel, type SlotViewModel } from './viewModels';

const ID = 'slots';

interface Card {
  label: string;
  value: number;
  band: Band;
  text: string;
  deltas: string[];
}

export interface SlotViewDeps {
  bus: EventBus<GameEvents>;
  modals: Modals;
  content: SimContent;
  balance: Balance;
  labels: Labels;
  snapshot(): SimSnapshot;
  speakerName(id: string): string;
}

export class SlotView {
  private readonly veil = h('div', { class: 'modal-veil' });
  private location: string | null = null;
  private selectedDie: number | null = null;
  private cursor = 0;
  private card: Card | null = null;
  private message: { text: string; error: boolean } | null = null;

  constructor(
    private readonly parent: HTMLElement,
    private readonly d: SlotViewDeps,
  ) {
    this.veil.addEventListener('click', (e) => {
      if (e.target === this.veil) this.close();
    });
    d.bus.on('sim:state', () => this.location && this.render());
    d.bus.on('sim:slotResolved', (p) => {
      if (!this.location) return;
      const slot = d.content.slots.find((s) => s.id === p.slot);
      this.card = { label: slot?.label ?? p.slot, value: p.value, band: p.band, text: p.outcome.text, deltas: formatEffects(p.outcome, d.content, d.labels) };
      this.render();
    });
    d.bus.on('sim:bought', (p) => {
      if (!this.location) return;
      const item = d.content.locations.find((l) => l.id === p.location)?.shop.find((i) => i.id === p.item);
      this.message = { text: `Bought ${item?.label ?? p.item} for ¤ ${p.cost}.`, error: false };
      this.render();
    });
    d.bus.on('sim:rejected', (p) => {
      if (!this.location) return;
      this.message = { text: p.reason, error: true };
      this.render();
    });
  }

  get isOpen(): boolean {
    return this.location !== null;
  }

  open(location: string): void {
    this.location = location;
    this.card = null;
    this.message = null;
    this.selectedDie = this.firstLiveDie();
    this.cursor = 0;
    this.d.modals.open(ID, (k) => this.key(k));
    this.parent.append(this.veil);
    this.render();
    const m = this.model();
    const firstOpen = m.rows.findIndex((r) => r.enabled);
    this.cursor = firstOpen >= 0 ? firstOpen : 0;
    this.render();
  }

  close(): void {
    if (!this.location) return;
    this.location = null;
    this.veil.remove();
    this.d.modals.close(ID);
  }

  private firstLiveDie(): number | null {
    const i = this.d.snapshot().dice.findIndex((x) => !x.spent);
    return i >= 0 ? i : null;
  }

  private model(): SlotViewModel {
    if (!this.location) throw new Error('SlotView: not open');
    const s = this.d.snapshot();
    if (this.selectedDie !== null && s.dice[this.selectedDie]?.spent !== false) this.selectedDie = this.firstLiveDie();
    return slotViewModel(s, this.location, this.selectedDie, this.d.content, this.d.balance, this.d.labels);
  }

  private key(k: string): void {
    if (k === 'escape') return this.close();
    if (this.card) {
      if (k === 'enter' || k === 'e' || k === ' ') {
        this.card = null;
        this.render();
      }
      return;
    }
    const m = this.model();
    if (k === 't' && m.talk) return this.talk(m.talk.speaker);
    const rows = m.rows.length + m.shop.length;
    if (/^[1-5]$/.test(k)) {
      const i = Number(k) - 1;
      if (m.dice[i] && !m.dice[i]?.spent) this.selectedDie = i;
    } else if ((k === 'arrowdown' || k === 's') && rows) this.cursor = (this.cursor + 1) % rows;
    else if ((k === 'arrowup' || k === 'w') && rows) this.cursor = (this.cursor - 1 + rows) % rows;
    else if (k === 'enter' || k === 'e' || k === ' ') return this.activate(this.cursor);
    else return;
    this.message = null;
    this.render();
  }

  private talk(speaker: string): void {
    const location = this.location;
    this.close();
    this.d.bus.emit('ui:talk', { speaker, location });
  }

  private activate(index: number): void {
    const m = this.model();
    this.cursor = index;
    this.message = null;
    const row = m.rows[index];
    if (row) {
      if (!row.enabled) return this.render();
      if (this.selectedDie === null) {
        this.message = { text: 'No die selected.', error: true };
        return this.render();
      }
      this.d.bus.emit('cmd:assignDie', { die: this.selectedDie, slot: row.id });
      return;
    }
    const item = m.shop[index - m.rows.length];
    if (item) this.d.bus.emit('cmd:buy', { location: m.id, item: item.id });
  }

  private render(): void {
    if (!this.location) return;
    const m = this.model();
    const body: (HTMLElement | false)[] = [];
    if (this.card) {
      const c = this.card;
      body.push(
        h('div', { class: `card ${c.band}` }, [
          h('div', { class: 'head' }, [dieEl(c.value), h('b', { text: c.label }), h('span', { class: `band ${c.band}`, text: c.band })]),
          h('div', { class: 'text', text: c.text }),
          c.deltas.length > 0 && h('div', { class: 'deltas' }, c.deltas.map((t) => h('span', { text: t }))),
        ]),
        h('div', { class: 'foot' }, [h('span', {}, [keyCap('Enter'), 'continue']), h('span', {}, [keyCap('Esc'), 'leave'])]),
      );
    } else {
      if (m.talk) {
        const sp = m.talk.speaker;
        body.push(h('button', { class: 'act talk', onClick: () => this.talk(sp) }, [keyCap('T'), `Talk to ${this.d.speakerName(sp)}`]));
      }
      if (m.rows.length) {
        body.push(
          h('div', { class: 'section', text: 'YOUR DICE' }),
          h(
            'div',
            { class: 'dice-row' },
            m.dice.length
              ? m.dice.map((d, i) => dieEl(d.value, { spent: d.spent, selected: i === m.selectedDie, index: i, onClick: d.spent ? undefined : () => ((this.selectedDie = i), this.render()) }))
              : [h('span', { class: 'hint', text: 'No dice yet.' })],
          ),
          h('div', { class: 'section', text: 'WORK' }),
          ...m.rows.map((r, i) => {
            const b = h('button', { class: `slot${i === this.cursor ? ' cursor' : ''}`, onClick: () => this.activate(i) }, [
              h('span', { text: r.label }),
              h('span', { class: `risk ${r.risk}`, text: r.risk }),
              r.preview ? h('span', { class: `band ${r.preview}`, text: r.preview }) : h('span', { class: 'band none', text: r.used ? 'done' : '' }),
              r.locked !== null && h('span', { class: 'why', text: r.locked }),
            ]);
            b.disabled = !r.enabled;
            return b;
          }),
        );
      }
      if (m.shop.length) {
        body.push(
          h('div', { class: 'section', text: 'BUY' }),
          ...m.shop.map((s, i) => {
            const b = h('button', { class: `slot shop-row${m.rows.length + i === this.cursor ? ' cursor' : ''}`, onClick: () => this.activate(m.rows.length + i) }, [
              h('span', { text: `${s.label}  ${s.effects.join(', ')}` }),
              h('span', { class: 'cost', text: `¤ ${s.cost}` }),
              h('span'),
            ]);
            b.disabled = !s.affordable;
            return b;
          }),
        );
      }
      if (!m.rows.length && !m.shop.length) body.push(h('div', { class: 'hint', text: 'Nothing to do here yet.' }));
      if (m.hint) body.push(h('div', { class: 'hint', text: m.hint }));
      if (this.message) body.push(h('div', { class: this.message.error ? 'error' : 'hint', text: this.message.text }));
      body.push(
        h('div', { class: 'foot' }, [
          h('span', {}, [keyCap('1–5'), 'die']),
          h('span', {}, [keyCap('↑↓'), 'choose']),
          h('span', {}, [keyCap('Enter'), 'commit']),
          h('span', {}, [keyCap('Esc'), 'leave']),
        ]),
      );
    }
    this.veil.replaceChildren(h('div', { class: 'panel' }, [h('h2', { text: m.name }), h('div', { class: 'blurb', text: m.blurb }), ...body]));
  }
}
