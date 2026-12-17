// Always-on overlay: resources top-left, time top-right, drives on the left (Tab), dice tray and the
// shift buttons at the bottom, and the interaction prompt above them. Renders HudModel only.
import { dieEl, h, keyCap } from './dom';
import type { HudModel } from './viewModels';

export class HUD {
  readonly root: HTMLElement;
  private readonly res = h('div', { class: 'hud-res' });
  private readonly time = h('div', { class: 'hud-time' });
  private readonly drives = h('div', { class: 'hud-drives' });
  private readonly bottom = h('div', { class: 'hud-bottom' });
  private readonly prompt = h('div', { class: 'hud-prompt hidden' });
  private readonly toastEl = h('div', { class: 'hud-toast hidden' });
  private promptText: string | null = null;
  private toastTimer: number | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: { roll(): void; endShift(): void },
  ) {
    this.root = h('div', { class: 'hud' }, [this.res, this.time, this.drives, this.prompt, this.bottom, this.toastEl]);
    parent.append(this.root);
  }

  update(m: HudModel): void {
    const r = m.resources;
    const cond = h('div', { class: `bar${r.condition <= 20 ? ' low' : ''}` }, [h('i', { style: { width: `${(100 * r.condition) / r.conditionMax}%` } })]);
    const energy = h('div', { class: `pips${r.energy === 0 ? ' empty' : ''}` }, Array.from({ length: r.energyMax }, (_, i) => h('i', { class: i < r.energy ? 'on' : '' })));
    this.res.replaceChildren(
      h('div', { class: 'row' }, [h('span', { class: 'lbl', text: 'CONDITION' }), cond, h('span', { text: String(r.condition) })]),
      h('div', { class: 'row' }, [h('span', { class: 'lbl', text: 'ENERGY' }), energy]),
      h('div', { class: 'row' }, [h('span', { class: 'lbl', text: 'CRED' }), h('span', { text: `¤ ${r.cred}` })]),
    );
    this.time.textContent = m.timeLabel;

    this.drives.replaceChildren(
      h('h3', {}, [keyCap('Tab'), 'DRIVES']),
      ...m.drives.map((d) =>
        h('div', { class: `drive ${d.status}` }, [
          h('div', { class: 'name' }, [h('span', { text: d.label }), h('span', { class: 'status', text: d.status })]),
          d.status === 'active' && h('div', { class: 'summary', text: d.summary }),
          ...(d.status === 'locked'
            ? []
            : d.clocks.map((c) => h('div', { class: 'clock' }, [h('span', { text: c.label }), h('span', { class: 'segs' }, c.segments.map((on) => h('i', { class: on ? 'on' : '' })))]))),
        ]),
      ),
    );

    const tray = h('div', { class: 'tray' }, m.dice.length ? m.dice.map((d) => dieEl(d.value, { spent: d.spent })) : [h('span', { class: 'none', text: 'no dice rolled' })]);
    const buttons: HTMLElement[] = [];
    if (m.canRoll) buttons.push(h('button', { class: 'act emph', onClick: () => this.actions.roll() }, [keyCap('R'), 'Roll dice']));
    if (m.canEndShift) buttons.push(h('button', { class: `act${m.endShiftEmphasis ? ' emph' : ''}`, onClick: () => this.actions.endShift() }, [keyCap('N'), 'End shift']));
    this.bottom.replaceChildren(tray, ...buttons);
  }

  setPrompt(text: string | null): void {
    if (text === this.promptText) return;
    this.promptText = text;
    this.prompt.classList.toggle('hidden', text === null);
    if (text !== null) this.prompt.replaceChildren(keyCap('E'), text);
  }

  toggleDrives(): void {
    this.drives.classList.toggle('hidden');
  }

  toast(text: string, ms = 2600): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.add('hidden'), ms);
  }
}
