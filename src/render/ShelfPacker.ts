// Simple shelf rectangle packer for atlases. Pure, so it's testable without a canvas.

export class ShelfPacker {
  private x = 0;
  private y = 0;
  private shelfH = 0;

  constructor(
    readonly width: number,
    readonly height: number,
    private readonly pad = 1,
  ) {}

  place(w: number, h: number): { x: number; y: number } {
    if (this.x + w > this.width) {
      this.y += this.shelfH + this.pad;
      this.x = 0;
      this.shelfH = 0;
    }
    if (w > this.width || this.y + h > this.height) {
      throw new Error(`ShelfPacker: atlas ${this.width}×${this.height} is full, cannot place ${w}×${h}`);
    }
    const at = { x: this.x, y: this.y };
    this.x += w + this.pad;
    this.shelfH = Math.max(this.shelfH, h);
    return at;
  }
}
