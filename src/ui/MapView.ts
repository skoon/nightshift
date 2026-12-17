// The district map (M): District 01 plus the greyed-out districts of the fast-travel seam, and every
// place discovered so far. Picking one travels there (a fade to its street door).
import { h, keyCap } from './dom';
import type { Modals } from './Modals';
import type { MapModel } from './screens';

const ID = 'map';

export class MapView {
  private close: (() => void) | null = null;

  constructor(
    private readonly parent: HTMLElement,
    private readonly modals: Modals,
  ) {}

  get isOpen(): boolean {
    return this.close !== null;
  }

  open(m: MapModel, onTravel: (id: string) => void): void {
    if (this.close) return;
    const travel = (id: string): void => {
      this.close?.();
      onTravel(id);
    };
    const veil = h('div', { class: 'modal-veil' }, [
      h('div', { class: 'panel map' }, [
        h('h2', { text: 'Map' }),
        h('div', { class: 'districts' }, m.districts.map((d) => h('div', { class: `district${d.current ? ' current' : ''}${d.open ? '' : ' closed'}`, text: d.open ? d.name : `${d.name} · not in this build` }))),
        h('div', { class: 'section', text: 'PLACES YOU KNOW' }),
        m.places.length === 0
          ? h('div', { class: 'blurb', text: 'Nowhere yet. Walk the block.' })
          : h('div', { class: 'places' }, m.places.map((p) => h('button', { class: `act place${p.here ? ' here' : ''}`, onClick: () => travel(p.id) }, [p.key ? keyCap(p.key) : '', p.name, p.here ? ' · here' : '']))),
        h('div', { class: 'foot' }, [keyCap('M'), 'close']),
      ]),
    ]);
    this.parent.append(veil);
    this.close = () => {
      veil.remove();
      this.modals.close(ID);
      this.close = null;
    };
    this.modals.open(ID, (k) => {
      if (k === 'escape' || k === 'm') this.close?.();
      const p = m.places.find((x) => x.key === k);
      if (p) travel(p.id);
    });
  }
}
