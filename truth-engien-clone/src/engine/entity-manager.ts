import { EntityId } from "./types";

export class EntityManager {
  private nextEntityId = 1;
  private readonly alive = new Set<EntityId>();
  private readonly components = new Map<string, Map<EntityId, unknown>>();

  public createEntity(): EntityId {
    const id = this.nextEntityId++;
    this.alive.add(id);
    return id;
  }

  public destroyEntity(entityId: EntityId): void {
    this.alive.delete(entityId);
    for (const storage of this.components.values()) {
      storage.delete(entityId);
    }
  }

  public hasEntity(entityId: EntityId): boolean {
    return this.alive.has(entityId);
  }

  public listEntities(): EntityId[] {
    return Array.from(this.alive.values()).sort((a, b) => a - b);
  }

  public setComponent<T>(entityId: EntityId, key: string, component: T): void {
    if (!this.alive.has(entityId)) {
      throw new Error(`Cannot set component '${key}' on unknown entity ${entityId}`);
    }
    const storage = this.components.get(key) ?? new Map<EntityId, unknown>();
    storage.set(entityId, component as unknown);
    this.components.set(key, storage);
  }

  public getComponent<T>(entityId: EntityId, key: string): T | undefined {
    const storage = this.components.get(key);
    return storage?.get(entityId) as T | undefined;
  }

  public removeComponent(entityId: EntityId, key: string): void {
    const storage = this.components.get(key);
    storage?.delete(entityId);
  }

  public query(requiredKeys: string[]): EntityId[] {
    if (requiredKeys.length === 0) {
      return this.listEntities();
    }

    const firstStorage = this.components.get(requiredKeys[0]);
    if (!firstStorage) {
      return [];
    }

    const candidates = Array.from(firstStorage.keys()).filter((id) => this.alive.has(id));
    const matches = candidates.filter((entityId) =>
      requiredKeys.every((key) => this.components.get(key)?.has(entityId))
    );

    return matches.sort((a, b) => a - b);
  }
}
