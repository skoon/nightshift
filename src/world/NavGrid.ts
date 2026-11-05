/**
 * Coarse walkability grid.
 *
 * One cell is 0.5 m across, per the brief. Only block footprints are blocked —
 * props never collide — so this grid is exactly the union of the buildings and
 * the streets, and connectivity is a property of the layout rather than of the
 * scatter. Flood fill is the acceptance test for "no unreachable regions".
 *
 * Blocking is conservative: every cell a footprint touches is blocked, so the
 * wall you can see is the wall you cannot walk through.
 */

export const CELL_METRES = 0.5

interface CellRef {
  readonly col: number
  readonly row: number
}

export class NavGrid {
  /** Width in metres (the brief's "size" for a square district). */
  readonly size: number
  readonly width: number
  readonly depth: number
  readonly cols: number
  readonly rows: number
  private readonly blocked: Uint8Array
  private readonly reach: Uint8Array
  private readonly queue: Int32Array
  private reached = 0

  constructor(width: number, depth: number = width) {
    this.size = width
    this.width = width
    this.depth = depth
    this.cols = Math.round(width / CELL_METRES)
    this.rows = Math.round(depth / CELL_METRES)
    this.blocked = new Uint8Array(this.cols * this.rows)
    this.reach = new Uint8Array(this.cols * this.rows)
    this.queue = new Int32Array(this.cols * this.rows)
  }

  colOf(x: number): number {
    return Math.floor((x + this.width / 2) / CELL_METRES)
  }

  rowOf(z: number): number {
    return Math.floor((z + this.depth / 2) / CELL_METRES)
  }

  /** Centre of a cell, in metres. */
  xOf(col: number): number {
    return -this.width / 2 + (col + 0.5) * CELL_METRES
  }

  zOf(row: number): number {
    return -this.depth / 2 + (row + 0.5) * CELL_METRES
  }

  inBounds(col: number, row: number): boolean {
    return col >= 0 && row >= 0 && col < this.cols && row < this.rows
  }

  isBlocked(col: number, row: number): boolean {
    if (!this.inBounds(col, row)) return true
    return this.blocked[row * this.cols + col] === 1
  }

  isWalkableWorld(x: number, z: number): boolean {
    return !this.isBlocked(this.colOf(x), this.rowOf(z))
  }

  /** Blocks every cell the rectangle touches (rounded outward). */
  blockRect(x: number, z: number, width: number, depth: number): void {
    const halfWidth = this.width / 2
    const halfDepth = this.depth / 2
    const minCol = Math.max(0, Math.floor((x - width / 2 + halfWidth) / CELL_METRES))
    const maxCol = Math.min(this.cols - 1, Math.ceil((x + width / 2 + halfWidth) / CELL_METRES) - 1)
    const minRow = Math.max(0, Math.floor((z - depth / 2 + halfDepth) / CELL_METRES))
    const maxRow = Math.min(this.rows - 1, Math.ceil((z + depth / 2 + halfDepth) / CELL_METRES) - 1)
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        this.blocked[row * this.cols + col] = 1
      }
    }
  }

  clearCell(col: number, row: number): void {
    if (!this.inBounds(col, row)) return
    this.blocked[row * this.cols + col] = 0
  }

  /**
   * Shrinks the walkable set by `ring` cells, treating the grid edge as solid.
   *
   * Blocking is conservative (every cell a footprint touches), which leaves
   * walkable cells whose edge coincides with a wall. A body with a radius cannot
   * stand in those, so the walkable set is eroded until "walkable" and "the body
   * fits" mean the same thing. Collision then costs one lookup and can never
   * wedge the player between two half-blocked cells.
   */
  erode(ring = 1): void {
    if (ring <= 0) return
    const source = new Uint8Array(this.blocked)
    for (let row = 0; row < this.rows; row += 1) {
      for (let col = 0; col < this.cols; col += 1) {
        if (source[row * this.cols + col] === 1) continue
        let nearWall = false
        for (let dr = -ring; dr <= ring && !nearWall; dr += 1) {
          for (let dc = -ring; dc <= ring; dc += 1) {
            const r = row + dr
            const c = col + dc
            if (r < 0 || c < 0 || r >= this.rows || c >= this.cols) {
              nearWall = true
              break
            }
            if (source[r * this.cols + c] === 1) {
              nearWall = true
              break
            }
          }
        }
        if (nearWall) this.blocked[row * this.cols + col] = 1
      }
    }
    this.reach.fill(0)
    this.reached = 0
  }

  walkableCount(): number {
    let count = 0
    for (let index = 0; index < this.blocked.length; index += 1) {
      if (this.blocked[index] === 0) count += 1
    }
    return count
  }

  get reachedCount(): number {
    return this.reached
  }

  /** Marks everything connected to the start cell (4-neighbour). Returns the count. */
  floodFrom(startCol: number, startRow: number): number {
    this.reach.fill(0)
    this.reached = 0
    if (this.isBlocked(startCol, startRow)) return 0

    const start = startRow * this.cols + startCol
    let head = 0
    let tail = 0
    this.queue[tail] = start
    tail += 1
    this.reach[start] = 1

    while (head < tail) {
      const index = this.queue[head] ?? 0
      head += 1
      const col = index % this.cols
      const row = (index - col) / this.cols

      if (col > 0) tail = this.visit(index - 1, tail)
      if (col < this.cols - 1) tail = this.visit(index + 1, tail)
      if (row > 0) tail = this.visit(index - this.cols, tail)
      if (row < this.rows - 1) tail = this.visit(index + this.cols, tail)
    }

    this.reached = tail
    return tail
  }

  private visit(index: number, tail: number): number {
    if (this.blocked[index] === 1 || this.reach[index] === 1) return tail
    this.reach[index] = 1
    this.queue[tail] = index
    return tail + 1
  }

  /** Walkable cells the last flood fill could not reach. */
  unreachableCount(): number {
    let count = 0
    for (let index = 0; index < this.blocked.length; index += 1) {
      if (this.blocked[index] === 0 && this.reach[index] === 0) count += 1
    }
    return count
  }

  firstUnreachable(): CellRef | null {
    for (let index = 0; index < this.blocked.length; index += 1) {
      if (this.blocked[index] === 0 && this.reach[index] === 0) {
        const col = index % this.cols
        return { col, row: (index - col) / this.cols }
      }
    }
    return null
  }

  nearestWalkable(col: number, row: number, maxRadius: number): CellRef | null {
    return this.search(col, row, maxRadius, false)
  }

  nearestReachable(col: number, row: number, maxRadius: number): CellRef | null {
    return this.search(col, row, maxRadius, true)
  }

  private search(col: number, row: number, maxRadius: number, requireReach: boolean): CellRef | null {
    for (let radius = 0; radius <= maxRadius; radius += 1) {
      for (let dr = -radius; dr <= radius; dr += 1) {
        for (let dc = -radius; dc <= radius; dc += 1) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== radius) continue
          const nextCol = col + dc
          const nextRow = row + dr
          if (!this.inBounds(nextCol, nextRow)) continue
          const index = nextRow * this.cols + nextCol
          if (this.blocked[index] === 1) continue
          if (requireReach && this.reach[index] !== 1) continue
          return { col: nextCol, row: nextRow }
        }
      }
    }
    return null
  }

  /**
   * Cuts a 1 m corridor between two cells. Only used by the generator's repair
   * pass, which should never fire — `repairs` is reported in the audit so a
   * layout that needs it is visible rather than silently patched.
   */
  carve(fromCol: number, fromRow: number, toCol: number, toRow: number): void {
    let col = fromCol
    let row = fromRow
    const dx = Math.abs(toCol - col)
    const dy = Math.abs(toRow - row)
    const sx = col < toCol ? 1 : -1
    const sy = row < toRow ? 1 : -1
    let error = dx - dy

    for (;;) {
      this.clearCell(col, row)
      this.clearCell(col + 1, row)
      this.clearCell(col, row + 1)
      this.clearCell(col + 1, row + 1)
      if (col === toCol && row === toRow) break
      const doubled = 2 * error
      if (doubled > -dy) {
        error -= dy
        col += sx
      }
      if (doubled < dx) {
        error += dx
        row += sy
      }
    }
  }

  /** Smallest distance in metres between two walkable cells, for debug readouts. */
  static metres(cells: number): number {
    return cells * CELL_METRES
  }
}
