/**
 * Vitals and drives, always on screen.
 *
 * Subscribes to the bus and re-reads `sim.snapshot`; it never mutates anything
 * and never polls. Every number the player needs an answer for — what am I
 * working toward, how close am I — is here, per §4.2.
 */

import type { Simulation } from '../sim/Simulation'
import { installUiStyle, mustElement } from './theme'

const ENERGY_SLOTS = 5
/** Pip positions in a 3x3 face grid, for every face a d6 can show. */
const PIPS: Readonly<Record<number, readonly number[]>> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

/**
 * A die you can read at a glance. The pool used to print "[6]", which is a
 * number in brackets, not a die — the whole point of the pool is that its faces
 * are the thing you are deciding with.
 */
function makeDie(value: number): HTMLElement {
  const die = document.createElement('i')
  die.className = 'die'
  die.dataset.value = String(value)
  const pips = PIPS[value] ?? []
  for (let cell = 0; cell < 9; cell += 1) {
    const pip = document.createElement('b')
    if (pips.includes(cell)) pip.className = 'on'
    die.append(pip)
  }
  return die
}
const DRIVE_EVENTS = [
  'cycle:begin',
  'cycle:end',
  'dice:rolled',
  'die:spent',
  'resources:changed',
  'clock:changed',
  'drive:completed',
] as const

export class HUD {
  private readonly condition: HTMLElement
  private readonly conditionBar: HTMLElement
  private readonly energy: HTMLElement
  private readonly cred: HTMLElement
  private readonly cycle: HTMLElement
  private readonly dice: HTMLElement
  private readonly drives: HTMLElement

  constructor(private readonly sim: Simulation) {
    installUiStyle()

    const root = document.createElement('div')
    root.id = 'ns-hud'
    root.innerHTML = `
      <div id="ns-vitals">
        <div class="group"><span class="label">Condition</span><span class="value" data-cond>--</span></div>
        <div class="group"><span class="label">Stability</span><span id="ns-bar"><i data-bar></i></span></div>
        <div class="group"><span class="label">Energy</span><span class="value" data-energy>--</span></div>
        <div class="group"><span class="label">Cred</span><span class="value" data-cred>--</span></div>
      </div>
      <div id="ns-right">
        <span id="ns-cycle">--</span>
        <span id="ns-dice">--</span>
        <div id="ns-drives"></div>
      </div>
    `
    document.body.append(root)

    this.condition = mustElement(root, '[data-cond]')
    this.conditionBar = mustElement(root, '[data-bar]')
    this.energy = mustElement(root, '[data-energy]')
    this.cred = mustElement(root, '[data-cred]')
    this.cycle = mustElement(root, '#ns-cycle')
    this.dice = mustElement(root, '#ns-dice')
    this.drives = mustElement(root, '#ns-drives')

    for (const key of DRIVE_EVENTS) this.sim.bus.on(key, () => this.refresh())
    this.refresh()
  }

  refresh(): void {
    const snapshot = this.sim.snapshot
    const { condition, energy, cred } = snapshot.resources

    this.condition.textContent = String(condition)
    this.condition.classList.toggle('low', condition <= 20)
    this.conditionBar.style.width = `${Math.max(0, Math.min(100, condition))}%`
    this.conditionBar.style.background = condition <= 20 ? '#c14b7a' : '#2ee6d6'

    this.energy.textContent =
      Array.from({ length: ENERGY_SLOTS }, (_unused, index) => (index < energy ? '\u25cf' : '\u25cb')).join(' ')
    this.energy.classList.toggle('low', energy === 0)

    this.cred.textContent = String(cred)
    this.cycle.textContent = snapshot.cycle === 0 ? 'Pre-cycle' : `Cycle ${String(snapshot.cycle).padStart(2, '0')}`
    this.dice.textContent = ''
    if (snapshot.dice.length === 0) {
      this.dice.textContent = `Pool ${snapshot.poolSize}`
    } else {
      for (const value of snapshot.dice) this.dice.append(makeDie(value))
    }

    this.renderDrives()
  }

  private renderDrives(): void {
    const drives = this.sim.drives.list()
    this.drives.textContent = ''
    for (const drive of drives) {
      const row = document.createElement('div')
      row.className = drive.complete ? 'drive complete' : 'drive'

      const track = drive.clocks
        .map((clock) => `${clock.label} ${'\u25ae'.repeat(clock.value)}${'\u25af'.repeat(clock.segments - clock.value)}`)
        .join('  ')

      const title = document.createElement('span')
      title.textContent = drive.complete ? `${drive.title} \u2713` : drive.title

      const progress = document.createElement('span')
      progress.className = 'track'
      progress.textContent = track

      row.append(title, progress)
      this.drives.append(row)
    }
  }
}
