export type AssetLoader<T> = () => Promise<T>;
export type AssetDisposer<T> = (value: T) => void;

interface AssetEntry<T> {
  refs: number;
  value?: T;
  loading?: Promise<T>;
  disposer?: AssetDisposer<T>;
}

export class ResourceManager {
  private readonly assets = new Map<string, AssetEntry<unknown>>();

  public async load<T>(key: string, loader: AssetLoader<T>, disposer?: AssetDisposer<T>): Promise<T> {
    const existing = this.assets.get(key) as AssetEntry<T> | undefined;
    if (existing?.value !== undefined) {
      existing.refs += 1;
      return existing.value;
    }

    if (existing?.loading) {
      existing.refs += 1;
      return existing.loading;
    }

    const loadingPromise = loader();
    const entry: AssetEntry<T> = {
      refs: 1,
      disposer,
      loading: loadingPromise
    };
    this.assets.set(key, entry as AssetEntry<unknown>);

    const value = await loadingPromise;
    entry.value = value;
    entry.loading = undefined;
    return value;
  }

  public retain(key: string): boolean {
    const entry = this.assets.get(key);
    if (!entry) {
      return false;
    }
    entry.refs += 1;
    return true;
  }

  public release(key: string): void {
    const entry = this.assets.get(key);
    if (!entry) {
      return;
    }

    entry.refs = Math.max(0, entry.refs - 1);
    if (entry.refs > 0) {
      return;
    }

    if (entry.value !== undefined && entry.disposer) {
      entry.disposer(entry.value);
    }

    this.assets.delete(key);
  }

  public has(key: string): boolean {
    return this.assets.has(key);
  }

  public count(): number {
    return this.assets.size;
  }
}
