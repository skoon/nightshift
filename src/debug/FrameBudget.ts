export interface Metrics {
    ms: number;
    calls: number;
    triangles: number;
    textureMB: number;
    lights: number;
}
export class FrameBudget {
    private reported = new Set<string>();
    check(m: Metrics): string[] {
        const limits: Metrics = { ms: 33.3, calls: 150, triangles: 120000, textureMB: 96, lights: 8 };
        const exceeded = (Object.keys(limits) as (keyof Metrics)[]).filter(k => m[k] > limits[k]);
        for (const key of exceeded)
            if (!this.reported.has(key)) {
                console.error(`[FrameBudget] ${key}: ${m[key].toFixed(2)} > ${limits[key]}`);
                this.reported.add(key);
            }
        return exceeded;
    }
}
