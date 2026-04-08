// src/entities/tie-fighter.ts
/**
 * TIE Fighter — AI enemy with deterministic pursuit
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

const TIE_MAX_HULL = 60;
const TIE_FIRE_COOLDOWN = 30;
const TIE_LASER_DAMAGE = 10;

export interface TieFighterState {
  entityId: EntityId;
  hull: number;
  fireTimer: number;
  destroyed: boolean;
}

export function createTieFighter(engine: GameEngine, position: Vec3): TieFighterState {
  const entityId = engine.entities.createEntity();

  engine.entities.setComponent(entityId, COMPONENT_TRANSFORM, {
    position,
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 0.8, y: 0.8, z: 0.8 }
  });

  engine.entities.setComponent(entityId, COMPONENT_SHIP_STATE, {
    domain: "AI_NAVIGATION" as GameDomain,
    primaryValue: TIE_MAX_HULL,
    secondaryValue: 0,
    thermalState: 50,
    stabilityIndex: 1,
    timestamp: 0
  });

  engine.entities.setComponent(entityId, COMPONENT_COLLIDER, {
    halfExtents: { x: 0.3, y: 0.3, z: 0.5 },
    isTrigger: false
  });

  engine.events.emitImmediate("tie-spawned", { tieFighterId: entityId, position }, 0);

  return {
    entityId,
    hull: TIE_MAX_HULL,
    fireTimer: 0,
    destroyed: false
  };
}

export function updateTieFighter(
  engine: GameEngine,
  tie: TieFighterState,
  targetPos: Vec3 | null,
  frame: number,
  deltaTime: number
): boolean {
  if (tie.destroyed || !targetPos) return false;

  const transform = engine.entities.getComponent<TransformComponent>(tie.entityId, COMPONENT_TRANSFORM);
  if (!transform) return false;

  // Pursue target
  const dx = targetPos.x - transform.position.x;
  const dy = targetPos.y - transform.position.y;
  const dz = targetPos.z - transform.position.z;
  const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

  if (dist > 0.1) {
    const speed = 200;
    transform.position.x += (dx / dist) * speed * deltaTime * 0.01;
    transform.position.y += (dy / dist) * speed * deltaTime * 0.01;
    transform.position.z += (dz / dist) * speed * deltaTime * 0.01;

    // Point at target
    transform.rotation.y = Math.atan2(dx, dz);
    transform.rotation.x = Math.asin(Math.max(-1, Math.min(1, dy / Math.max(0.1, dist))));
  }

  engine.entities.setComponent(tie.entityId, COMPONENT_TRANSFORM, transform);

  // Fire
  if (tie.fireTimer > 0) {
    tie.fireTimer--;
  } else if (frame % 30 === 0) {
    engine.events.emitImmediate("tie-laser-fired", {
      tieFighterId: tie.entityId,
      targetId: 1,
      damage: TIE_LASER_DAMAGE
    }, frame);
    tie.fireTimer = TIE_FIRE_COOLDOWN;
    return true;
  }

  return false;
}

export function tieTakeDamage(engine: GameEngine, tie: TieFighterState, amount: number): void {
  tie.hull -= amount;

  engine.events.emitImmediate("hit", {
    tieFighterId: tie.entityId,
    damage: amount,
    hullRemaining: tie.hull
  }, 0);

  if (tie.hull <= 0) {
    tie.destroyed = true;
    engine.entities.destroyEntity(tie.entityId);
    engine.events.emitImmediate("destroyed", { tieFighterId: tie.entityId, type: "tie-fighter" }, 0);
  }
}
