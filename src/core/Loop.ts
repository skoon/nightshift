export class Loop {
    private previous = 0;
    private accumulator = 0;
    private handle = 0;
    constructor(private update: (dt: number) => void, private render: (alpha: number, ms: number) => void) { }
    start(): void {
        this.previous = performance.now();
        const tick = (now: number) => {
            const elapsed = now - this.previous;
            this.previous = now;
            this.accumulator += Math.min(elapsed / 1000, .1);
            while (this.accumulator >= 1 / 60) {
                this.update(1 / 60);
                this.accumulator -= 1 / 60;
            }
            this.render(this.accumulator * 60, elapsed);
            this.handle = requestAnimationFrame(tick);
        };
        this.handle = requestAnimationFrame(tick);
    }
    stop(): void { cancelAnimationFrame(this.handle); }
}
