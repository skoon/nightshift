/**
 * §7 M5: cycle/roll controls. Current cycle, the dice pool (click a die to
 * select it — SlotView reads the selection through `selectedDieIndex` to
 * spend it on a slot), roll, advance cycle, and the upkeep readout. Also
 * hosts Save/Load (§7 M5 wiring, src/core/SaveGame.ts) since this is the
 * one persistent control bar that's always on screen.
 *
 * Pure DOM overlay, bus-driven refresh only (§3) — the only sim mutations
 * are the single `sim.startCycle()` / `sim.endCycle()` calls wired to the
 * two buttons.
 */

import type { EventBus } from '../core/EventBus';
import type { Sim } from '../sim/Sim';
import { ACCENT, BAD, GOOD, hexAlpha, makeButton, panelCss, setButtonEnabled, TEXT_DIM } from './theme';

const DIE_GLYPH = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

export class CycleView {
  readonly #sim: Sim;

  readonly #root: HTMLDivElement;
  readonly #cycleEl: HTMLDivElement;
  readonly #diceRow: HTMLDivElement;
  readonly #upkeepEl: HTMLDivElement;
  readonly #rollBtn: HTMLButtonElement;
  readonly #endBtn: HTMLButtonElement;

  #selectedIndex: number | null = null;
  readonly #onSelectionChange: () => void;

  constructor(
    bus: EventBus,
    sim: Sim,
    onSave: () => void,
    onLoad: () => void,
    onSelectionChange: () => void = () => {},
    parent: HTMLElement = document.body,
  ) {
    this.#sim = sim;
    this.#onSelectionChange = onSelectionChange;

    this.#root = document.createElement('div');
    this.#root.style.cssText = panelCss(
      [
        'left:8px',
        'right:8px',
        'bottom:8px',
        'padding:8px 12px',
        'display:flex',
        'align-items:center',
        'gap:16px',
        'z-index:10',
      ].join(';'),
    );
    parent.append(this.#root);

    this.#cycleEl = document.createElement('div');
    this.#cycleEl.style.cssText = `color:${ACCENT};font-weight:700;letter-spacing:.06em;white-space:nowrap;`;
    this.#root.append(this.#cycleEl);

    const diceLabel = document.createElement('div');
    diceLabel.textContent = 'DICE';
    diceLabel.style.cssText = `color:${TEXT_DIM};font-size:10px;letter-spacing:.1em;`;
    this.#diceRow = document.createElement('div');
    this.#diceRow.style.cssText = 'display:flex;gap:4px;align-items:center;';
    const diceGroup = document.createElement('div');
    diceGroup.style.cssText = 'display:flex;flex-direction:column;gap:2px;align-items:flex-start;';
    diceGroup.append(diceLabel, this.#diceRow);
    this.#root.append(diceGroup);

    this.#upkeepEl = document.createElement('div');
    this.#upkeepEl.style.cssText = `color:${TEXT_DIM};font-size:11px;flex:1;text-align:center;`;
    this.#root.append(this.#upkeepEl);

    this.#rollBtn = makeButton('Roll Dice');
    this.#rollBtn.addEventListener('click', () => {
      if (!this.#sim.running) return;
      this.#sim.startCycle();
    });

    this.#endBtn = makeButton('Advance Cycle');
    this.#endBtn.addEventListener('click', () => {
      if (!this.#sim.running) return;
      this.#sim.endCycle();
    });

    const saveBtn = makeButton('Save');
    saveBtn.addEventListener('click', onSave);
    const loadBtn = makeButton('Load');
    loadBtn.addEventListener('click', onLoad);

    const btnGroup = document.createElement('div');
    btnGroup.style.cssText = 'display:flex;gap:8px;';
    btnGroup.append(this.#rollBtn, this.#endBtn, saveBtn, loadBtn);
    this.#root.append(btnGroup);

    bus.on('cycle:started', () => {
      this.#selectedIndex = null;
      this.#upkeepEl.textContent = 'Select a die, then click a slot to spend it.';
      this.#upkeepEl.style.color = TEXT_DIM;
      this.refresh();
    });
    bus.on('cycle:ended', () => this.refresh());
    bus.on('die:spent', () => {
      this.#selectedIndex = null;
      this.refresh();
    });
    bus.on('resource:changed', () => this.refresh());
    bus.on('run:ended', () => this.refresh());
    bus.on('upkeep:resolved', ({ energyLost, conditionLost }) => {
      this.#upkeepEl.textContent =
        conditionLost > 0
          ? `UPKEEP — energy was empty, Condition −${conditionLost}.`
          : `UPKEEP — Energy −${energyLost}.`;
      this.#upkeepEl.style.color = conditionLost > 0 ? BAD : TEXT_DIM;
    });

    this.refresh();
  }

  get selectedDieIndex(): number | null {
    return this.#selectedIndex;
  }

  clearSelection(): void {
    this.#selectedIndex = null;
    this.refresh();
    this.#onSelectionChange();
  }

  refresh(): void {
    const s = this.#sim.snapshot();
    this.#cycleEl.textContent = s.cycle === 0 ? 'CYCLE —' : `CYCLE ${s.cycle}`;

    this.#diceRow.innerHTML = '';
    if (s.dice.length === 0) {
      const none = document.createElement('span');
      none.textContent = '(empty)';
      none.style.cssText = `color:${TEXT_DIM};font-size:11px;`;
      this.#diceRow.append(none);
    } else {
      s.dice.forEach((value, i) => {
        const b = document.createElement('button');
        b.textContent = DIE_GLYPH[value - 1] ?? String(value);
        const selected = i === this.#selectedIndex;
        b.style.cssText = [
          'font-size:20px',
          'line-height:1',
          'width:32px',
          'height:32px',
          'cursor:pointer',
          `color:${selected ? '#04060a' : GOOD}`,
          `background:${selected ? GOOD : hexAlpha(GOOD, 0.1)}`,
          `border:1px solid ${GOOD}`,
        ].join(';');
        b.addEventListener('click', () => {
          this.#selectedIndex = this.#selectedIndex === i ? null : i;
          this.refresh();
          this.#onSelectionChange();
        });
        this.#diceRow.append(b);
      });
    }

    setButtonEnabled(this.#rollBtn, this.#sim.running && s.dice.length === 0);
    setButtonEnabled(this.#endBtn, this.#sim.running && s.cycle > 0);

    if (s.dice.length === 0 && !this.#upkeepEl.textContent && s.cycle === 0) {
      this.#upkeepEl.textContent = 'Roll to start your first cycle.';
    }
    if (!this.#sim.running) {
      this.#cycleEl.style.color = BAD;
    } else {
      this.#cycleEl.style.color = ACCENT;
    }
  }
}
