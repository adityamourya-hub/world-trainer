import { EntityManager } from "./entity-manager";
import { EventManager } from "./event-manager";
import {
  CollisionPair,
  ColliderComponent,
  COMPONENT_COLLIDER,
  COMPONENT_TRANSFORM,
  EntityId,
  TransformComponent
} from "./types";
import { OctreeSpatialIndex, aabbFromCenterHalfExtents } from "./spatial-index";

function pairKey(a: EntityId, b: EntityId): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export class CollisionManager {
  private activePairs = new Set<string>();
  private readonly broadphase = new OctreeSpatialIndex({
    minX: -10000,
    minY: -10000,
    minZ: -10000,
    maxX: 10000,
    maxY: 10000,
    maxZ: 10000
  });

  constructor(
    private readonly entities: EntityManager,
    private readonly events: EventManager
  ) {}

  public detect(frame: number): CollisionPair[] {
    const ids = this.entities.query([COMPONENT_TRANSFORM, COMPONENT_COLLIDER]);
    const collisions: CollisionPair[] = [];
    const nextPairs = new Set<string>();
    const checkedPairs = new Set<string>();

    this.broadphase.clear();

    for (const id of ids) {
      const transform = this.entities.getComponent<TransformComponent>(id, COMPONENT_TRANSFORM);
      const collider = this.entities.getComponent<ColliderComponent>(id, COMPONENT_COLLIDER);
      if (!transform || !collider) {
        continue;
      }

      this.broadphase.insert({
        id,
        bounds: aabbFromCenterHalfExtents(
          transform.position.x,
          transform.position.y,
          transform.position.z,
          collider.halfExtents.x,
          collider.halfExtents.y,
          collider.halfExtents.z
        )
      });
    }

    for (let i = 0; i < ids.length; i++) {
      const a = ids[i];

      const aTransform = this.entities.getComponent<TransformComponent>(a, COMPONENT_TRANSFORM);
      const aCollider = this.entities.getComponent<ColliderComponent>(a, COMPONENT_COLLIDER);
      if (!aTransform || !aCollider) {
        continue;
      }

      const queryBounds = aabbFromCenterHalfExtents(
        aTransform.position.x,
        aTransform.position.y,
        aTransform.position.z,
        aCollider.halfExtents.x,
        aCollider.halfExtents.y,
        aCollider.halfExtents.z
      );

      const nearby = this.broadphase.query(queryBounds);
      for (const candidate of nearby) {
        const b = candidate.id;
        if (b === a) {
          continue;
        }

        const checkKey = pairKey(a, b);
        if (checkedPairs.has(checkKey)) {
          continue;
        }
        checkedPairs.add(checkKey);

        const bTransform = this.entities.getComponent<TransformComponent>(b, COMPONENT_TRANSFORM);
        const bCollider = this.entities.getComponent<ColliderComponent>(b, COMPONENT_COLLIDER);

        if (!bTransform || !bCollider) {
          continue;
        }

        if (!this.overlaps(aTransform, aCollider, bTransform, bCollider)) {
          continue;
        }

        const key = pairKey(a, b);
        nextPairs.add(key);

        const collision: CollisionPair = { a, b, beganAtFrame: frame };
        collisions.push(collision);

        this.events.emitDeferred(
          this.activePairs.has(key) ? "collision.stay" : "collision.enter",
          collision,
          frame
        );
      }
    }

    for (const existing of this.activePairs) {
      if (!nextPairs.has(existing)) {
        const [aRaw, bRaw] = existing.split(":");
        this.events.emitDeferred("collision.exit", {
          a: Number(aRaw),
          b: Number(bRaw),
          endedAtFrame: frame
        }, frame);
      }
    }

    this.activePairs = nextPairs;
    return collisions;
  }

  private overlaps(
    aTransform: TransformComponent,
    aCollider: ColliderComponent,
    bTransform: TransformComponent,
    bCollider: ColliderComponent
  ): boolean {
    const aMinX = aTransform.position.x - aCollider.halfExtents.x;
    const aMaxX = aTransform.position.x + aCollider.halfExtents.x;
    const aMinY = aTransform.position.y - aCollider.halfExtents.y;
    const aMaxY = aTransform.position.y + aCollider.halfExtents.y;
    const aMinZ = aTransform.position.z - aCollider.halfExtents.z;
    const aMaxZ = aTransform.position.z + aCollider.halfExtents.z;

    const bMinX = bTransform.position.x - bCollider.halfExtents.x;
    const bMaxX = bTransform.position.x + bCollider.halfExtents.x;
    const bMinY = bTransform.position.y - bCollider.halfExtents.y;
    const bMaxY = bTransform.position.y + bCollider.halfExtents.y;
    const bMinZ = bTransform.position.z - bCollider.halfExtents.z;
    const bMaxZ = bTransform.position.z + bCollider.halfExtents.z;

    return (
      aMinX <= bMaxX && aMaxX >= bMinX &&
      aMinY <= bMaxY && aMaxY >= bMinY &&
      aMinZ <= bMaxZ && aMaxZ >= bMinZ
    );
  }
}
