import tuning from '../content/district-01/district.json' with { type: 'json' };
import { EventBus } from '../core/EventBus.ts';
import { NavGrid } from './NavGrid.ts';
import type { District } from './DistrictGen.ts';
export interface Position {
    x: number;
    z: number;
    interior: string | null;
    returnX: number;
    returnZ: number;
    direction: number;
    moving: boolean;
    step: number;
}
export type WorldEvent = {
    type: 'move';
    dx: number;
    dz: number;
    dt: number;
} | {
    type: 'travel';
    id: string;
} | {
    type: 'exit';
} | {
    type: 'restore';
    position: Position;
};
export class Controller {
    readonly bus = new EventBus<WorldEvent>();
    private value: Position;
    readonly nav: NavGrid;
    private cooldown = 0;
    readonly district: District;
    constructor(district: District) { this.district = district; this.nav = new NavGrid(district.blocks); const home = district.places.find(p => p.id === 'shelter')!; this.value = { x: home.x, z: home.z + 2, interior: null, returnX: home.x, returnZ: home.z + 2, direction: 0, moving: false, step: 0 }; this.bus.subscribe(e => this.apply(e)); }
    get position(): Readonly<Position> { return this.value; }
    private apply(e: WorldEvent): void {
        if (e.type === 'restore') {
            this.value = { ...e.position };
            this.cooldown = 1;
            return;
        }
        if (e.type === 'travel') {
            const p = this.district.places.find(p => p.id === e.id);
            if (p) {
                this.value = { ...this.value, x: p.x, z: p.z + 1.8, interior: null, moving: false };
                this.cooldown = 0;
            }
            return;
        }
        if (e.type === 'exit') {
            if (this.value.interior) {
                this.value = { ...this.value, x: this.value.returnX, z: this.value.returnZ, interior: null, moving: false };
                this.cooldown = 1;
            }
            return;
        }
        this.cooldown = Math.max(0, this.cooldown - e.dt);
        const length = Math.hypot(e.dx, e.dz);
        const dx = length ? e.dx / length * tuning.walkSpeed * e.dt : 0, dz = length ? e.dz / length * tuning.walkSpeed * e.dt : 0;
        const old = this.value;
        let next: {
            x: number;
            z: number;
        };
        if (old.interior)
            next = { x: Math.max(-5, Math.min(5, old.x + dx)), z: Math.max(-4, Math.min(4.5, old.z + dz)) };
        else
            next = this.nav.move(old.x, old.z, dx, dz);
        const moving = Math.hypot(next.x - old.x, next.z - old.z) > .001;
        this.value = { ...old, ...next, moving, step: old.step + (moving ? e.dt : 0), direction: length ? Math.round((Math.atan2(dx, dz) + Math.PI) * 4 / Math.PI) % 8 : old.direction };
        if (old.interior) {
            if (next.z > 4.2 && this.cooldown === 0)
                this.bus.emit({ type: 'exit' });
        }
        else if (this.cooldown === 0 && moving) {
            const door = this.district.places.find(p => p.interior && Math.hypot(next.x - p.x, next.z - p.z) < .55);
            if (door) {
                this.value = { ...this.value, x: 0, z: 3, returnX: door.x, returnZ: door.z + 1.4, interior: door.id };
                this.cooldown = 1;
            }
        }
    }
}
