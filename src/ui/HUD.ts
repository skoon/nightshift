import type { State, Slot, Balance } from '../sim/Types.ts';
import type { Place } from '../world/DistrictGen.ts';
import { meets } from '../sim/Drives.ts';
import { band } from '../sim/DicePool.ts';
export function escape(text: string): string { return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
export interface UIActions {
    assign: (slot: string, die: number) => void;
    advance: () => void;
    travel: (id: string) => void;
    talk: () => void;
    save: () => void;
    title: () => void;
    mute: () => void;
}
export class HUD {
    private root: HTMLElement;
    private state: State;
    private balance: Balance;
    private slots: Slot[];
    private places: Place[];
    private actions: UIActions;
    private selected: number | null = null;
    private place: Place | null = null;
    private indoors = false;
    private map = false;
    private journal = false;
    private endConfirm = false;
    private talkLabel = 'Talk';
    private talkAvailable = false;
    constructor(root: HTMLElement, state: State, balance: Balance, slots: Slot[], places: Place[], actions: UIActions) { this.root = root; this.state = state; this.balance = balance; this.slots = slots; this.places = places; this.actions = actions; root.addEventListener('click', e => this.click(e)); this.render(); }
    update(state: State): void { this.state = state; if (!state.dice.some(d => d.id === this.selected && !d.spent))
        this.selected = null; this.render(); }
    location(place: Place | null, indoors = false): void { if (this.place?.id !== place?.id || this.indoors !== indoors) {
        this.place = place; this.indoors = indoors;
        this.render();
    } }
    conversation(label: string, available: boolean): void { if (this.talkLabel !== label || this.talkAvailable !== available) {
        this.talkLabel = label;
        this.talkAvailable = available;
        this.render();
    } }
    closePanels(): void { this.map = false; this.journal = false; this.endConfirm = false; this.render(); }
    toggleMap(): void { this.map = !this.map; this.render(); }
    get blocked(): boolean { return this.map || this.journal || this.endConfirm; }
    private click(e: Event): void {
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
        if (!b || b.disabled)
            return;
        const a = b.dataset.action, id = b.dataset.id;
        if (a === 'die') {
            this.selected = Number(id);
            this.render();
        }
        if (a === 'assign' && id && this.selected !== null)
            this.actions.assign(id, this.selected);
        if (a === 'map')
            this.toggleMap();
        if (a === 'journal') {
            this.journal = !this.journal;
            this.render();
        }
        if (a === 'travel' && id) {
            this.map = false;
            this.actions.travel(id);
            this.render();
        }
        if (a === 'advance') {
            if (this.state.dice.some(d => !d.spent)) {
                this.endConfirm = true;
                this.render();
            }
            else
                this.actions.advance();
        }
        if (a === 'confirm') {
            this.endConfirm = false;
            this.actions.advance();
        }
        if (a === 'cancel') {
            this.endConfirm = false;
            this.render();
        }
        if (a === 'talk')
            this.actions.talk();
        if (a === 'save')
            this.actions.save();
        if (a === 'title')
            this.actions.title();
        if (a === 'mute')
            this.actions.mute();
    }
    private render(): void {
        const s = this.state, r = s.resources, die = s.dice.find(d => d.id === this.selected);
        const resource = (name: string, value: number, max: number) => `<div class="resource"><span>${name}</span><strong>${value}<small> / ${max}</small></strong><i style="--fill:${value / max * 100}%"></i></div>`;
        this.root.innerHTML = `<header><div class="wordmark">NIGHTSHIFT<span>THE SPILL / DISTRICT 01</span></div><div class="resources">${resource('CONDITION', r.condition, 100)}${resource('ENERGY', r.energy, 6)}<div class="credit"><span>CRED</span><strong>₡ ${r.cred}</strong></div></div><div class="cycle"><span>CYCLE</span><strong>${String(s.cycle).padStart(2, '0')}</strong></div><nav><button data-action="map">Map <kbd>M</kbd></button><button data-action="journal">Journal</button><button data-action="save">Save</button><button data-action="mute" aria-label="Toggle audio">♪</button><button data-action="title" aria-label="Return to title">☰</button></nav></header>
 <aside class="drives"><div class="eyebrow">WHAT KEEPS YOU HERE</div>${this.balance.drives.map(d => `<section><h3>${d.title}</h3><p>${d.description}</p>${this.balance.clocks.filter(c => c.drive === d.id).map(c => `<div class="clock"><div>${c.label}<span>${s.clocks[c.id] ?? 0}/${c.size}</span></div><div class="segments">${Array.from({ length: c.size }, (_, i) => `<i class="${i < (s.clocks[c.id] ?? 0) ? 'filled' : ''}"></i>`).join('')}</div></div>`).join('')}</section>`).join('')}<p class="quiet">WASD · Walk freely<br>E · Talk nearby<br>M · District map</p></aside>
 ${this.place ? `<aside class="location"><div class="eyebrow">${this.indoors ? 'INTERIOR / ESC TO LEAVE' : this.place.interior ? 'DOORWAY / WALK IN TO ENTER' : 'STREET LEVEL'}</div><h2>${escape(this.place.name)}</h2><p>${escape(this.place.subtitle)}</p>${this.talkAvailable ? `<button class="talk" data-action="talk">${escape(this.talkLabel)} <span>↗</span></button>` : ''}<div class="slot-help">${die ? `DIE ${die.value} SELECTED · CHOOSE AN ACTION` : 'SELECT A DIE BELOW TO ACT'}</div>${this.slots.filter(slot => slot.location === this.place!.id).map(slot => { const unlocked = meets(s, slot.unlockIf, this.balance); const cost = slot.cost?.cred ?? 0; const outcome = die ? band(die.value, slot.risk, this.balance) : null; const effect = outcome ? slot.outcomes[outcome] : null; const changes = effect ? [effect.cred ? `₡ ${effect.cred > 0 ? '+' : ''}${effect.cred}` : '', effect.energy ? `Energy ${effect.energy > 0 ? '+' : ''}${effect.energy}` : '', effect.condition ? `Condition ${effect.condition > 0 ? '+' : ''}${effect.condition}` : '', effect.clock ? effect.clock.replace(':', ' ') : ''].filter(Boolean).join(' · ') : ''; return `<button class="slot ${outcome ?? ''}" data-action="assign" data-id="${slot.id}" ${!unlocked || !die || r.cred < cost ? 'disabled' : ''}><span class="slot-name">${escape(slot.label)}</span><span class="slot-meta">${slot.risk.toUpperCase()}${cost ? ` · COST ₡${cost}` : ''}${outcome ? ` · ${outcome.toUpperCase()}` : ''}</span><span class="slot-detail">${!unlocked ? `Requires ${slot.unlockIf?.clock ?? 'progress'} ${slot.unlockIf?.min ?? ''}` : changes || 'Choose a die to preview the result'}</span></button>`; }).join('')}</aside>` : `<aside class="location compact"><div class="eyebrow">BETWEEN SHIFTS</div><h2>Nothing to spend<br>but your time.</h2><p>Find a lit counter, or use the map to visit a location. Walking costs nothing.</p><button data-action="map">Open district map ↗</button></aside>`}
 <div class="outcome" role="status"><span>SHIFT LOG</span>${escape(s.lastOutcome)}</div><footer><div><span class="eyebrow">YOUR POSSIBILITIES</span><small>${s.dice.filter(d => !d.spent).length} actions left</small></div><div class="dice">${s.dice.map(d => `<button class="die ${d.spent ? 'spent' : ''} ${d.id === this.selected ? 'selected' : ''}" data-action="die" data-id="${d.id}" ${d.spent ? 'disabled' : ''} aria-label="Die ${d.value}${d.spent ? ' spent' : ''}" aria-pressed="${d.id === this.selected}"><span>${['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][d.value]}</span><small>${d.spent ? 'USED' : d.value}</small></button>`).join('')}</div><button class="end-cycle" data-action="advance">End cycle <span>→</span><small>Energy −1 · Roll new dice</small></button></footer>
 ${this.map ? `<div class="modal-backdrop"><section class="map modal"><div class="eyebrow">TRANSIT DIRECTORY / 01</div><h1>The Spill</h1><p>Twelve places to make a life. Travel is free.</p><div class="map-grid">${this.places.map((p, i) => `<button data-action="travel" data-id="${p.id}"><span>${String(i + 1).padStart(2, '0')}</span><strong>${escape(p.name)}</strong><small>${escape(p.subtitle)}</small></button>`).join('')}</div><p class="quiet">Outer Ring · Transit suspended &nbsp; / &nbsp; Highwater · No service</p><button data-action="map">Close map <kbd>M</kbd></button></section></div>` : ''}
 ${this.journal ? `<div class="modal-backdrop"><section class="modal journal"><div class="eyebrow">YOUR RECORD / CYCLE ${s.cycle}</div><h1>Things that happened.</h1>${s.log.map(t => `<p>${escape(t)}</p>`).join('')}<button data-action="journal">Close journal</button></section></div>` : ''}
 ${this.endConfirm ? `<div class="modal-backdrop"><section class="modal"><h2>Call it a night?</h2><p>${s.dice.filter(d => !d.spent).length} unspent dice will be discarded. Upkeep costs 1 energy${r.energy <= 1 ? ' and 1 condition' : ''}.</p><button data-action="confirm">Rest & start next cycle</button><button data-action="cancel">Keep working</button></section></div>` : ''}`;
    }
}
