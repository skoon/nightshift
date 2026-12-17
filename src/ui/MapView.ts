// The district map (M): District 01 plus the greyed-out districts of the fast-travel seam, a mini-map
// with every place marked (unvisited ones as an unnamed "?"), and every place discovered so far.
// Picking a known place travels there (a fade to its street door).
import { h, keyCap } from './dom';
import type { MinimapModel } from './minimap';
import type { Modals } from './Modals';
import type { MapModel } from './screens';

const pct = (n: number, px: number): string => `${(n / px) * 100}%`;

function minimapEl(mini: MinimapModel, image: Uint8ClampedArray, travel: (id: string) => void): HTMLElement {
  const canvas = h('canvas');
  canvas.width = mini.px;
  canvas.height = mini.px;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('MapView: no 2D canvas context for the mini-map');
  ctx.putImageData(new ImageData(new Uint8ClampedArray(image), mini.px, mini.px), 0, 0);
  const markers = mini.markers.map((m) => {
    const cls = `marker ${m.known ? 'known' : 'unknown'}${m.here ? ' here' : ''}`;
    const style = { left: pct(m.u, mini.px), top: pct(m.v, mini.px) };
    return m.known
      ? h('button', { class: cls, text: m.label, title: m.name ?? undefined, style, onClick: () => travel(m.id) })
      : h('span', { class: cls, text: m.label, style });
  });
  const you = mini.you ? h('span', { class: 'you', title: 'You', style: { left: pct(mini.you.u, mini.px), top: pct(mini.you.v, mini.px) } }) : null;
  // The dot goes under the markers: standing at a door, its marker must stay readable and clickable.
  return h('div', { class: 'minimap' }, [canvas, you, ...markers]);
}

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

  open(m: MapModel, mini: MinimapModel, image: Uint8ClampedArray, onTravel: (id: string) => void): void {
    if (this.close) return;
    const travel = (id: string): void => {
      this.close?.();
      onTravel(id);
    };
    const veil = h('div', { class: 'modal-veil' }, [
      h('div', { class: 'panel map' }, [
        h('h2', { text: 'Map' }),
        h('div', { class: 'districts' }, m.districts.map((d) => h('div', { class: `district${d.current ? ' current' : ''}${d.open ? '' : ' closed'}`, text: d.open ? d.name : `${d.name} · not in this build` }))),
        minimapEl(mini, image, travel),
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
