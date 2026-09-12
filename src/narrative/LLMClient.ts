export interface AmbientContext {
    mood: string;
    timeOfDay: string;
    archetype: string;
}
export interface BudgetStore {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
}
export class LLMClient {
    private count = 0;
    private pending = false;
    private cache = new Map<string, string[]>();
    private endpoint: string;
    private fetcher: typeof fetch;
    private store: BudgetStore | undefined;
    constructor(endpoint: string, fetcher: typeof fetch = fetch, store?: BudgetStore) { this.endpoint = endpoint; this.fetcher = fetcher; this.store = store; try {
        this.count = Math.max(0, Number(store?.getItem('nightshift.ambient.requests')) || 0);
    }
    catch { /* Storage is optional. */ } }
    get requests(): number { return this.count; }
    async batch(context: AmbientContext): Promise<string[]> {
        if (!this.endpoint || this.pending || this.count >= 8)
            return [];
        const key = JSON.stringify(context);
        const cached = this.cache.get(key);
        if (cached)
            return [...cached];
        this.pending = true;
        this.count++;
        try {
            this.store?.setItem('nightshift.ambient.requests', String(this.count));
        }
        catch { /* In-memory budget still applies. */ }
        const abort = new AbortController();
        const timer = setTimeout(() => abort.abort(), 4000);
        try {
            const response = await this.fetcher(this.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(context), signal: abort.signal });
            if (!response.ok)
                return [];
            const parsed: unknown = await response.json();
            if (!Array.isArray(parsed) || parsed.length !== 40 || !parsed.every(v => typeof v === 'string' && v.trim().length > 0 && v.length <= 180))
                return [];
            const result = parsed as string[];
            this.cache.set(key, [...result]);
            return result;
        }
        catch {
            return [];
        }
        finally {
            clearTimeout(timer);
            this.pending = false;
        }
    }
}
