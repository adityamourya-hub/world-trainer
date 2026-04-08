import { EventManager } from "./event-manager";
import { AssetDisposer, AssetLoader, ResourceManager } from "./resource-manager";

interface AssetLoadJob<T> {
  key: string;
  loader: AssetLoader<T>;
  disposer?: AssetDisposer<T>;
  priority: number;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

type AnyAssetLoadJob = AssetLoadJob<unknown>;

export interface AssetPipelineStats {
  queued: number;
  loading: number;
  loaded: number;
}

export class AssetPipelineManager {
  private readonly queue: AnyAssetLoadJob[] = [];
  private loading = 0;
  private loaded = 0;

  constructor(
    private readonly resources: ResourceManager,
    private readonly events: EventManager,
    private readonly maxConcurrentLoads = 2
  ) {}

  public enqueue<T>(
    key: string,
    loader: AssetLoader<T>,
    options?: { disposer?: AssetDisposer<T>; priority?: number }
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const job: AssetLoadJob<T> = {
        key,
        loader,
        disposer: options?.disposer,
        priority: options?.priority ?? 0,
        resolve,
        reject
      };

      this.queue.push(job as unknown as AnyAssetLoadJob);

      this.queue.sort((a, b) => b.priority - a.priority);
      this.events.emitDeferred("assets.queued", { key, priority: options?.priority ?? 0 }, 0);
      this.pump();
    });
  }

  public stats(): AssetPipelineStats {
    return {
      queued: this.queue.length,
      loading: this.loading,
      loaded: this.loaded
    };
  }

  public async waitForIdle(): Promise<void> {
    while (this.loading > 0 || this.queue.length > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  }

  private pump(): void {
    while (this.loading < this.maxConcurrentLoads && this.queue.length > 0) {
      const job = this.queue.shift();
      if (!job) {
        break;
      }

      this.loading += 1;
      this.events.emitDeferred("assets.loading", { key: job.key }, 0);

      this.resources.load(job.key, job.loader as AssetLoader<unknown>, job.disposer as AssetDisposer<unknown> | undefined)
        .then((value) => {
          this.loaded += 1;
          this.events.emitDeferred("assets.loaded", { key: job.key }, 0);
          job.resolve(value);
        })
        .catch((error) => {
          this.events.emitDeferred("assets.error", {
            key: job.key,
            message: error instanceof Error ? error.message : "Asset loading failed"
          }, 0);
          job.reject(error);
        })
        .finally(() => {
          this.loading -= 1;
          this.pump();
        });
    }
  }
}
