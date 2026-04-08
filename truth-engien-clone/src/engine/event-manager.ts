export interface EngineEvent<TPayload = unknown> {
  type: string;
  payload: TPayload;
  frame: number;
  emittedAt: number;
}

export type EventHandler<TPayload = unknown> = (event: EngineEvent<TPayload>) => void | Promise<void>;

export class EventManager {
  private readonly handlers = new Map<string, Set<EventHandler<unknown>>>();
  private readonly deferredQueue: EngineEvent<unknown>[] = [];

  public on<TPayload>(type: string, handler: EventHandler<TPayload>): () => void {
    const existing = this.handlers.get(type) ?? new Set<EventHandler<unknown>>();
    existing.add(handler as EventHandler<unknown>);
    this.handlers.set(type, existing);

    return () => {
      const target = this.handlers.get(type);
      if (!target) {
        return;
      }
      target.delete(handler as EventHandler<unknown>);
      if (target.size === 0) {
        this.handlers.delete(type);
      }
    };
  }

  public emitImmediate<TPayload>(type: string, payload: TPayload, frame: number): void {
    const event: EngineEvent<TPayload> = {
      type,
      payload,
      frame,
      emittedAt: Date.now()
    };

    void this.dispatch(event as EngineEvent<unknown>);
  }

  public emitDeferred<TPayload>(type: string, payload: TPayload, frame: number): void {
    this.deferredQueue.push({
      type,
      payload,
      frame,
      emittedAt: Date.now()
    });
  }

  public async flushDeferred(currentFrame: number): Promise<void> {
    const ready = this.deferredQueue.splice(0, this.deferredQueue.length);
    for (const event of ready) {
      const normalized = event.frame > currentFrame
        ? event
        : { ...event, frame: currentFrame };
      await this.dispatch(normalized);
    }
  }

  private async dispatch(event: EngineEvent<unknown>): Promise<void> {
    const listeners = this.handlers.get(event.type);
    if (!listeners || listeners.size === 0) {
      return;
    }

    for (const handler of listeners) {
      await handler(event);
    }
  }
}
