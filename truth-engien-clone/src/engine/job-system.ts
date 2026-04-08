export type JobFactory<T> = () => Promise<T> | T;

interface QueueItem {
  run: JobFactory<unknown>;
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

export interface JobSystemStats {
  queued: number;
  running: number;
  maxConcurrency: number;
}

function detectConcurrency(): number {
  const fromNavigator = (globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency;
  if (typeof fromNavigator === "number" && fromNavigator > 0) {
    return Math.max(1, Math.floor(fromNavigator - 1));
  }
  return 4;
}

export class JobSystem {
  private readonly queue: QueueItem[] = [];
  private running = 0;

  constructor(private readonly maxConcurrency = detectConcurrency()) {}

  public dispatch<T>(job: JobFactory<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        run: job as JobFactory<unknown>,
        resolve: (value: unknown) => resolve(value as T),
        reject
      });
      this.pump();
    });
  }

  public async dispatchBatch<T>(jobs: JobFactory<T>[]): Promise<T[]> {
    return Promise.all(jobs.map((job) => this.dispatch(job)));
  }

  public stats(): JobSystemStats {
    return {
      queued: this.queue.length,
      running: this.running,
      maxConcurrency: this.maxConcurrency
    };
  }

  public async waitForIdle(): Promise<void> {
    while (this.running > 0 || this.queue.length > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  private pump(): void {
    while (this.running < this.maxConcurrency && this.queue.length > 0) {
      const item = this.queue.shift();
      if (!item) {
        break;
      }

      this.running += 1;
      Promise.resolve()
        .then(() => item.run())
        .then(item.resolve)
        .catch(item.reject)
        .finally(() => {
          this.running -= 1;
          this.pump();
        });
    }
  }
}
