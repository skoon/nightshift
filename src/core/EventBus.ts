export type Handler<T> = (event: T) => void;
export class EventBus<T> {
    private handlers = new Set<Handler<T>>();
    subscribe(handler: Handler<T>): () => void { this.handlers.add(handler); return () => { this.handlers.delete(handler); }; }
    emit(event: T): void { for (const handler of this.handlers)
        handler(event); }
}
