import type { LLMClient, AmbientContext } from './LLMClient.ts';
export class Ambient {
    private pool: string[] = [];
    private index = 0;
    private lastRefill = -5;
    private loaded = false;
    private client: LLMClient;
    private fallback: string[];
    constructor(client: LLMClient, fallback: string[]) { this.client = client; this.fallback = fallback; }
    load(cycle: number): void { if (this.loaded)
        return; this.loaded = true; this.refill(cycle); }
    next(cycle: number): string { const text = this.pool.shift() ?? this.fallback[this.index++ % this.fallback.length] ?? 'Rain on the transit roof.'; if (this.pool.length < 10 && cycle - this.lastRefill >= 5)
        this.refill(cycle); return text; }
    private refill(cycle: number): void { this.lastRefill = cycle; const context: AmbientContext = { mood: 'rain-soaked, wry, exhausted but humane industrial district', timeOfDay: ['late evening', 'midnight', 'small hours', 'before dawn'][cycle % 4]!, archetype: 'night-shift workers, couriers, tired shopkeepers' }; void this.client.batch(context).then(lines => { if (lines.length)
        this.pool = lines; }); }
}
