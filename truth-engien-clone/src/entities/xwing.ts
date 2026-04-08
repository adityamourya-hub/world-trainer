// src/entities/xwing.ts
/**
 * X-Wing Fighter — Game-ready entity
 * Uses your actual GameEngine ECS component system.
 * All physics flows through the Go backend deterministically.
 */

import {
  EntityId,
  COMPONENT_TRANSFORM,
  COMPONENT_SHIP_STATE,
  COMPONENT_COLLIDER,
  TransformComponent,
  RawUserInput,
  Vec3
} from "../engine/types";
import { GameDomain } from "../runtime/kernel";
import { GameEngine } from "../engine/game-engine";

export interface XWingState {
  entityId: EntityId;
  shields: number;
  hull: number;
  torpedoCooldown: number;
  destroyed: boolean;
}

const TORPEDO_COOLDOWN_FRAMES = 15;
const MAX_SHIELDS = 100;
const MAX_HULL = 100;

export interface TorpedoLaunch {
  ownerId: EntityId;
  position: Vec3;
  velocity: Vec3;
}

export function createXWing(engine: GameEngine, spawnPos: Vec3 = { x: 0, y: 50, z: -500 }): XWingState {
  const entityId = engine.entities.createEntity();

  const transform: TransformComponent = {
    position: spawnPos,
    rotation: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 }
  };

  engine.entities.setComponent(entityId, COMPONENT_TRANSFORM, transform);

  const shipState = {
    domain: "SPACESHIP_FUSION" as GameDomain,
    primaryValue: MAX_SHIELDS,
    secondaryValue: MAX_HULL,
    thermalState: 0,
    stabilityIndex: 1,
    timestamp: 0
  };

  engine.entities.setComponent(entityId, COMPONENT_SHIP_STATE, shipState);
  engine.entities.setComponent(entityId, COMPONENT_COLLIDER, {
    halfExtents: { x: 0.3, y: 0.2, z: 1.0 },
    isTrigger: false
  });

  engine.events.emitImmediate("xwing-spawned", { xwingId: entityId, position: spawnPos }, 0);

  return {
    entityId,
    shields: MAX_SHIELDS,
    hull: MAX_HULL,
    torpedoCooldown: 0,
    destroyed: false
  };
}

export function updateXWing(
  engine: GameEngine,
  state: XWingState,
  inputs: RawUserInput,
  deltaTime: number
): TorpedoLaunch | null {
  if (state.destroyed) return null;

  const transform = engine.entities.getComponent<TransformComponent>(state.entityId, COMPONENT_TRANSFORM);
  if (!transform) return null;

  // 6-DOF Newtonian-style controls.
  const thrustForward = inputs.throttle * 900;
  const strafeX = inputs.roll * 450;
  const strafeY = inputs.yaw * 350;
  const pitchRate = inputs.pitch * 0.08;
  const yawRate = inputs.yaw * 0.05;
  const rollRate = inputs.roll * 0.07;

  // Simple position update (deterministic)
  transform.position.x += strafeX * deltaTime * 0.01;
  transform.position.y += strafeY * deltaTime * 0.01;
  transform.position.z += thrustForward * deltaTime * 0.01;

  // Rotation
  transform.rotation.x += pitchRate;
  transform.rotation.y += yawRate;
  transform.rotation.z += rollRate;

  engine.entities.setComponent(state.entityId, COMPONENT_TRANSFORM, transform);

  // Fire torpedoes
  if (inputs.fire && state.torpedoCooldown <= 0) {
    const launch = computeTorpedoLaunch(state.entityId, transform);
    engine.events.emitImmediate("torpedo-fired", {
      ownerId: state.entityId,
      position: launch.position,
      velocity: launch.velocity
    }, 0);
    state.torpedoCooldown = TORPEDO_COOLDOWN_FRAMES;
    if (state.torpedoCooldown > 0) {
      state.torpedoCooldown--;
    }
    return launch;
  }

  // Decay cooldown
  if (state.torpedoCooldown > 0) {
    state.torpedoCooldown--;
  }

  return null;
}

function computeForwardVector(transform: TransformComponent): Vec3 {
  const yaw = transform.rotation.y;
  const pitch = transform.rotation.x;

  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);

  return {
    x: sy * cp,
    y: -sp,
    z: cy * cp
  };
}

export function computeTorpedoLaunch(ownerId: EntityId, ownerTransform: TransformComponent): TorpedoLaunch {
  const forward = computeForwardVector(ownerTransform);

  const position: Vec3 = {
    x: ownerTransform.position.x + forward.x * 6,
    y: ownerTransform.position.y + forward.y * 6,
    z: ownerTransform.position.z + forward.z * 6
  };

  const velocity: Vec3 = {
    x: forward.x * 950,
    y: forward.y * 950,
    z: forward.z * 950
  };

  return {
    ownerId,
    position,
    velocity
  };
}

export function spawnTorpedo(engine: GameEngine, ownerId: EntityId, ownerTransform: TransformComponent): EntityId {
  const torpedoId = engine.entities.createEntity();

  // Spawn in front
  const torpedoPos: Vec3 = {
    x: ownerTransform.position.x,
    y: ownerTransform.position.y,
    z: ownerTransform.position.z + 5
  };

  const torpedoTransform: TransformComponent = {
    position: torpedoPos,
    rotation: { ...ownerTransform.rotation },
    scale: { x: 0.2, y: 0.2, z: 1.0 }
  };

  engine.entities.setComponent(torpedoId, COMPONENT_TRANSFORM, torpedoTransform);
  engine.entities.setComponent(torpedoId, COMPONENT_SHIP_STATE, {
    domain: "PLASMA_SHIELDS" as GameDomain,
    primaryValue: 50,
    secondaryValue: 0,
    thermalState: 95,
    stabilityIndex: 1,
    timestamp: 0
  });
  engine.entities.setComponent(torpedoId, COMPONENT_COLLIDER, {
    halfExtents: { x: 0.1, y: 0.1, z: 0.5 },
    isTrigger: true
  });

  engine.events.emitImmediate("torpedo-fired", { torpedoId, ownerId, position: torpedoPos }, 0);
  return torpedoId;
}

export function xwingTakeDamage(engine: GameEngine, state: XWingState, amount: number, reason: string): void {
  const shieldAbsorbed = Math.min(state.shields, amount);
  state.shields -= shieldAbsorbed;
  const remaining = amount - shieldAbsorbed;

  if (remaining > 0) {
    state.hull -= remaining;
  }

  engine.events.emitImmediate("hit", {
    xwingId: state.entityId,
    damage: amount,
    shieldsRemaining: state.shields,
    hullRemaining: state.hull,
    reason
  }, 0);

  if (state.hull <= 0) {
    state.destroyed = true;
    engine.events.emitImmediate("destroyed", { xwingId: state.entityId, type: "xwing" }, 0);
  }
}

export function getXWingTransform(engine: GameEngine, xwingId: EntityId): TransformComponent | null {
  return engine.entities.getComponent<TransformComponent>(xwingId, COMPONENT_TRANSFORM) ?? null;
}
