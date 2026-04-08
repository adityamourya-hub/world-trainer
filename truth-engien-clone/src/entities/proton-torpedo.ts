// src/entities/proton-torpedo.ts
/**
 * Proton Torpedo — ballistic projectile
 */

import {
  EntityId,
  COMPONENT_TRANSFORM,
  COMPONENT_SHIP_STATE,
  COMPONENT_COLLIDER,
  TransformComponent,
  Vec3
} from "../engine/types";
import { GameDomain } from "../runtime/kernel";
import { GameEngine } from "../engine/game-engine";

const TORPEDO_LIFESPAN = 450; // frames

export interface TorpedoState {
  entityId: EntityId;
  ownerId: EntityId;
  spawnFrame: number;
  velocity: Vec3;
}

export function createTorpedo(
  engine: GameEngine,
  ownerId: EntityId,
  position: Vec3,
  velocity: Vec3,
  frame: number
): TorpedoState {
  const entityId = engine.entities.createEntity();

  engine.entities.setComponent(entityId, COMPONENT_TRANSFORM, {
    position,
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 0.15, y: 0.15, z: 0.8 }
  });

  engine.entities.setComponent(entityId, COMPONENT_SHIP_STATE, {
    domain: "PLASMA_SHIELDS" as GameDomain,
    primaryValue: 50,
    secondaryValue: 0,
    thermalState: 95,
    stabilityIndex: 1,
    timestamp: 0
  });

  engine.entities.setComponent(entityId, COMPONENT_COLLIDER, {
    halfExtents: { x: 0.075, y: 0.075, z: 0.4 },
    isTrigger: true
  });

  return { entityId, ownerId, spawnFrame: frame, velocity };
}

export function updateTorpedo(
  engine: GameEngine,
  torpedo: TorpedoState,
  frame: number,
  deltaTime: number
): boolean {
  const lifeElapsed = frame - torpedo.spawnFrame;

  if (lifeElapsed >= TORPEDO_LIFESPAN) {
    engine.entities.destroyEntity(torpedo.entityId);
    engine.events.emitImmediate("destroyed", {
      torpedoId: torpedo.entityId,
      ownerId: torpedo.ownerId,
      type: "proton-torpedo"
    }, frame);
    return false;
  }

  const transform = engine.entities.getComponent<TransformComponent>(torpedo.entityId, COMPONENT_TRANSFORM);
  if (!transform) return false;

  transform.position.x += torpedo.velocity.x * deltaTime;
  transform.position.y += torpedo.velocity.y * deltaTime;
  transform.position.z += torpedo.velocity.z * deltaTime;

  engine.entities.setComponent(torpedo.entityId, COMPONENT_TRANSFORM, transform);
  return true;
}
