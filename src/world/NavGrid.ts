// Coarse 2D walkability grid (brief §4.4: ~0.5 m cells, collision against block footprints only).
// Coordinates are world meters on the ground plane (x, z); out of bounds counts as blocked.
import type { Vec2 } from '../sim/types';

const SQRT2 = Math.SQRT2;
const MAX_SUBSTEP = 0.2;

export class NavGrid {
  readonly blocked: Uint8Array;

  constructor(
    readonly w: number,
    readonly h: number,
    readonly cell: number,
    readonly originX: number,
    readonly originZ: number,
  ) {
    this.blocked = new Uint8Array(w * h);
  }

  cellX(x: number): number {
    return Math.floor((x - this.originX) / this.cell);
  }

  cellZ(z: number): number {
    return Math.floor((z - this.originZ) / this.cell);
  }

  index(cx: number, cz: number): number {
    return cz * this.w + cx;
  }

  centerOf(cx: number, cz: number): Vec2 {
    return { x: this.originX + (cx + 0.5) * this.cell, z: this.originZ + (cz + 0.5) * this.cell };
  }

  inBounds(cx: number, cz: number): boolean {
    return cx >= 0 && cz >= 0 && cx < this.w && cz < this.h;
  }

  cellWalkable(cx: number, cz: number): boolean {
    return this.inBounds(cx, cz) && this.blocked[this.index(cx, cz)] === 0;
  }

  isWalkable(x: number, z: number): boolean {
    return this.cellWalkable(this.cellX(x), this.cellZ(z));
  }

  private setRect(x0: number, z0: number, x1: number, z1: number, v: number): void {
    const cx0 = Math.max(0, this.cellX(x0));
    const cz0 = Math.max(0, this.cellZ(z0));
    const cx1 = Math.min(this.w - 1, Math.ceil((x1 - this.originX) / this.cell) - 1);
    const cz1 = Math.min(this.h - 1, Math.ceil((z1 - this.originZ) / this.cell) - 1);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) this.blocked[this.index(cx, cz)] = v;
  }

  blockRect(x0: number, z0: number, x1: number, z1: number): void {
    this.setRect(x0, z0, x1, z1, 1);
  }

  unblockRect(x0: number, z0: number, x1: number, z1: number): void {
    this.setRect(x0, z0, x1, z1, 0);
  }

  /** True if a circle of radius r at p overlaps no blocked (or out-of-bounds) cell. */
  circleClear(p: Vec2, r: number): boolean {
    const cx0 = this.cellX(p.x - r);
    const cx1 = this.cellX(p.x + r);
    const cz0 = this.cellZ(p.z - r);
    const cz1 = this.cellZ(p.z + r);
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        if (this.cellWalkable(cx, cz)) continue;
        const rx0 = this.originX + cx * this.cell;
        const rz0 = this.originZ + cz * this.cell;
        const nx = Math.max(rx0, Math.min(p.x, rx0 + this.cell));
        const nz = Math.max(rz0, Math.min(p.z, rz0 + this.cell));
        if ((p.x - nx) ** 2 + (p.z - nz) ** 2 < r * r - 1e-9) return false;
      }
    }
    return true;
  }

  /** Moves a circle by delta with axis-separated sliding; never ends overlapping a blocked cell. */
  moveCircle(pos: Vec2, delta: Vec2, r: number): Vec2 {
    const steps = Math.max(1, Math.ceil(Math.hypot(delta.x, delta.z) / MAX_SUBSTEP));
    let p = { x: pos.x, z: pos.z };
    for (let i = 0; i < steps; i++) {
      p = this.slideAxis(p, delta.x / steps, 'x', r);
      p = this.slideAxis(p, delta.z / steps, 'z', r);
    }
    return p;
  }

  private slideAxis(p: Vec2, d: number, axis: 'x' | 'z', r: number): Vec2 {
    if (d === 0) return p;
    const at = (t: number): Vec2 => (axis === 'x' ? { x: p.x + d * t, z: p.z } : { x: p.x, z: p.z + d * t });
    if (this.circleClear(at(1), r)) return at(1);
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      if (this.circleClear(at(mid), r)) lo = mid;
      else hi = mid;
    }
    return at(lo);
  }

  /** 4-connected reachability from the cell containing (x, z). */
  floodFill(x: number, z: number): Uint8Array {
    const out = new Uint8Array(this.w * this.h);
    const sx = this.cellX(x);
    const sz = this.cellZ(z);
    if (!this.cellWalkable(sx, sz)) return out;
    const stack = [this.index(sx, sz)];
    out[this.index(sx, sz)] = 1;
    while (stack.length > 0) {
      const i = stack.pop() as number;
      const cx = i % this.w;
      const cz = (i - cx) / this.w;
      const next: [number, number][] = [
        [cx + 1, cz],
        [cx - 1, cz],
        [cx, cz + 1],
        [cx, cz - 1],
      ];
      for (const [nx, nz] of next) {
        if (!this.cellWalkable(nx, nz)) continue;
        const ni = this.index(nx, nz);
        if (out[ni]) continue;
        out[ni] = 1;
        stack.push(ni);
      }
    }
    return out;
  }

  /** A* over 8-connected cells without diagonal corner cutting. Returns cell centers, or null. */
  findPath(from: Vec2, to: Vec2): Vec2[] | null {
    const sx = this.cellX(from.x);
    const sz = this.cellZ(from.z);
    const gx = this.cellX(to.x);
    const gz = this.cellZ(to.z);
    if (!this.cellWalkable(sx, sz) || !this.cellWalkable(gx, gz)) return null;
    const n = this.w * this.h;
    const g = new Float32Array(n).fill(Infinity);
    const came = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const heap = new MinHeap();
    const start = this.index(sx, sz);
    const goal = this.index(gx, gz);
    const hfn = (cx: number, cz: number): number => {
      const dx = Math.abs(cx - gx);
      const dz = Math.abs(cz - gz);
      return Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz);
    };
    g[start] = 0;
    heap.push(start, hfn(sx, sz));
    while (heap.size > 0) {
      const cur = heap.pop();
      if (cur === goal) break;
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % this.w;
      const cz = (cur - cx) / this.w;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dz === 0) continue;
          const nx = cx + dx;
          const nz = cz + dz;
          if (!this.cellWalkable(nx, nz)) continue;
          if (dx !== 0 && dz !== 0 && (!this.cellWalkable(cx + dx, cz) || !this.cellWalkable(cx, cz + dz))) continue;
          const ni = this.index(nx, nz);
          if (closed[ni]) continue;
          const ng = (g[cur] as number) + (dx !== 0 && dz !== 0 ? SQRT2 : 1);
          if (ng < (g[ni] as number)) {
            g[ni] = ng;
            came[ni] = cur;
            heap.push(ni, ng + hfn(nx, nz));
          }
        }
      }
    }
    if (start !== goal && came[goal] === -1) return null;
    const path: Vec2[] = [];
    for (let i = goal; i !== -1; i = came[i] as number) {
      const cx = i % this.w;
      path.push(this.centerOf(cx, (i - cx) / this.w));
      if (i === start) break;
    }
    return path.reverse();
  }
}

class MinHeap {
  private readonly items: number[] = [];
  private readonly keys: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: number, key: number): void {
    this.items.push(item);
    this.keys.push(key);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if ((this.keys[p] as number) <= key) break;
      this.swap(i, p);
      i = p;
    }
  }

  pop(): number {
    const top = this.items[0] as number;
    const lastItem = this.items.pop() as number;
    const lastKey = this.keys.pop() as number;
    if (this.items.length > 0) {
      this.items[0] = lastItem;
      this.keys[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.items.length && (this.keys[l] as number) < (this.keys[m] as number)) m = l;
        if (r < this.items.length && (this.keys[r] as number) < (this.keys[m] as number)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number): void {
    [this.items[a], this.items[b]] = [this.items[b] as number, this.items[a] as number];
    [this.keys[a], this.keys[b]] = [this.keys[b] as number, this.keys[a] as number];
  }
}
