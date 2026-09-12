import type { Block } from './DistrictGen.ts';
export class NavGrid {
    readonly size = 128;
    readonly cell = .5;
    readonly origin = -32;
    readonly blocked: Uint8Array;
    constructor(blocks: Block[]) { this.blocked = new Uint8Array(this.size * this.size); for (let z = 0; z < this.size; z++)
        for (let x = 0; x < this.size; x++) {
            const wx = this.origin + (x + .5) * this.cell, wz = this.origin + (z + .5) * this.cell;
            if (blocks.some(b => Math.abs(wx - b.x) < b.width / 2 + .3 && Math.abs(wz - b.z) < b.depth / 2 + .3))
                this.blocked[z * this.size + x] = 1;
        } }
    walkable(x: number, z: number): boolean { const cx = Math.floor((x - this.origin) / this.cell), cz = Math.floor((z - this.origin) / this.cell); return cx >= 0 && cz >= 0 && cx < this.size && cz < this.size && this.blocked[cz * this.size + cx] === 0; }
    move(x: number, z: number, dx: number, dz: number): {
        x: number;
        z: number;
    } { if (this.walkable(x + dx, z))
        x += dx; if (this.walkable(x, z + dz))
        z += dz; return { x, z }; }
    reachableCount(): number { const first = this.blocked.indexOf(0); const seen = new Uint8Array(this.blocked.length); const queue = [first]; seen[first] = 1; for (let i = 0; i < queue.length; i++) {
        const n = queue[i]!;
        for (const next of [n - 1, n + 1, n - this.size, n + this.size])
            if (next >= 0 && next < this.blocked.length && !seen[next] && !this.blocked[next] && (Math.abs(next - n) !== 1 || Math.floor(next / this.size) === Math.floor(n / this.size))) {
                seen[next] = 1;
                queue.push(next);
            }
    } return queue.length; }
}
