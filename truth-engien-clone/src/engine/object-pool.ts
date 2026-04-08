export interface PoolStats {
  capacity: number;
  inUse: number;
  available: number;
  created: number;
}

export interface Poolable<T> {
  acquire(): T;
  release(item: T): void;
  prewarm(count: number): void;
  stats(): PoolStats;
}

export class ObjectPool<T> implements Poolable<T> {
  private readonly freeList: T[] = [];
  private readonly inUse = new Set<T>();
  private created = 0;

  constructor(
    private readonly factory: () => T,
    private readonly reset: (item: T) => void,
    initialCapacity = 0
  ) {
    if (initialCapacity > 0) {
      this.prewarm(initialCapacity);
    }
  }

  public acquire(): T {
    const item = this.freeList.pop() ?? this.create();
    this.inUse.add(item);
    return item;
  }

  public release(item: T): void {
    if (!this.inUse.has(item)) {
      return;
    }
    this.inUse.delete(item);
    this.reset(item);
    this.freeList.push(item);
  }

  public prewarm(count: number): void {
    for (let i = 0; i < count; i++) {
      this.freeList.push(this.create());
    }
  }

  public stats(): PoolStats {
    return {
      capacity: this.created,
      inUse: this.inUse.size,
      available: this.freeList.length,
      created: this.created
    };
  }

  private create(): T {
    this.created += 1;
    return this.factory();
  }
}

export interface PooledVec3 {
  x: number;
  y: number;
  z: number;
}

export class Vec3Pool extends ObjectPool<PooledVec3> {
  constructor(initialCapacity = 0) {
    super(
      () => ({ x: 0, y: 0, z: 0 }),
      (vec) => {
        vec.x = 0;
        vec.y = 0;
        vec.z = 0;
      },
      initialCapacity
    );
  }
}
