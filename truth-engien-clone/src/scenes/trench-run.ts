import crypto from "node:crypto";

// src/scenes/trench-run.ts
/**
 * Death Star Trench Run Scene
 * Procedural procedurally-generated trench with X-Wing, TIEs, obstacles.
 */

import { GameEngine } from "../engine/game-engine";
import { COMPONENT_TRANSFORM, RawUserInput, TransformComponent, Vec3 } from "../engine/types";
import { createXWing, updateXWing, XWingState, getXWingTransform } from "../entities/xwing";
import { createTieFighter, updateTieFighter, tieTakeDamage, TieFighterState } from "../entities/tie-fighter";
import { createTorpedo, updateTorpedo, TorpedoState } from "../entities/proton-torpedo";

export interface RLMotionAction {
  throttle: number;
  pitch: number;
  yaw: number;
  roll: number;
  fire?: boolean;
}

export interface RLStepResult {
  frame: number;
  done: boolean;
  winner: "blue" | "red" | "none";
}

export interface CommanderLiveState {
  frame: number;
  destroyedEnemies: number;
  objectiveProgress: number;
  formationBonus: number;
  parityHash: string;
  swarmHealth: number;
}

export interface TrenchRunConfig {
  trenchLength: number;
  obstacleCount: number;
  tieCount: number;
  seed: number;
  // ENDER'S FOUNDRY DEMO - Multi-agent support
  enableMultiAgent?: boolean;
  numXWingAgents?: number;
  numTIEAgents?: number;
}

const DEFAULT_CONFIG: TrenchRunConfig = {
  trenchLength: 10000,
  obstacleCount: 30,
  tieCount: 5,
  seed: 42,
  enableMultiAgent: false,
  numXWingAgents: 1,
  numTIEAgents: 5
};

interface TrenchObstacle {
  entityId: number;
  position: Vec3;
  radius: number;
}

export class DeathStarTrenchScene {
  private engine: GameEngine;
  private config: TrenchRunConfig;
  private xwing: XWingState | null = null;
  // ENDER'S FOUNDRY DEMO - Multi-agent X-Wing squad
  private xwingAgents: Map<number, XWingState> = new Map();
  private ties: TieFighterState[] = [];
  // ENDER'S FOUNDRY DEMO - Multi-agent TIE swarm
  private tieAgents: Map<number, TieFighterState> = new Map();
  private torpedoes: TorpedoState[] = [];
  private obstacles: TrenchObstacle[] = [];
  private exhaustPort: TrenchObstacle | null = null;
  private currentFrame = 0;
  private currentCommanderCommand: string | null = null;
  private tracePath = "";
  private finalCommanderState: CommanderLiveState | null = null;

  constructor(engine: GameEngine, config: Partial<TrenchRunConfig> = {}) {
    this.engine = engine;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  public initialize(): void {
    // ENDER'S FOUNDRY DEMO - Multi-agent mode spawn
    if (this.config.enableMultiAgent && (this.config.numXWingAgents ?? 1) > 1) {
      const numXWings = this.config.numXWingAgents ?? 1;
      const xrng = this.mulberry32(this.config.seed ^ 0xdeadbeef);
      for (let i = 0; i < numXWings; i++) {
        const xOffset = (i - numXWings / 2) * 80;
        const xwing = createXWing(this.engine, { x: xOffset, y: 50 + xrng() * 30, z: -500 });
        this.xwingAgents.set(xwing.entityId, xwing);
      }
      console.log(`  📋 ENDER'S FOUNDRY: Spawned ${numXWings} X-Wing agents`);
    } else {
      // Legacy single X-Wing mode
      this.xwing = createXWing(this.engine, { x: 0, y: 50, z: -500 });
    }

    this.initializeProceduralObstacles();
    this.initializeExhaustPort();

    // ENDER'S FOUNDRY DEMO - Multi-agent TIE swarm
    const rng = this.mulberry32(this.config.seed);
    const tieCount = this.config.enableMultiAgent ? (this.config.numTIEAgents ?? this.config.tieCount) : this.config.tieCount;
    
    for (let i = 0; i < tieCount; i++) {
      const z = i * 1500 - this.config.trenchLength / 2 + 1000;
      const x = (rng() - 0.5) * 200;
      const y = 100 + rng() * 100;

      const tie = createTieFighter(this.engine, { x, y, z });
      if (this.config.enableMultiAgent) {
        this.tieAgents.set(tie.entityId, tie);
      } else {
        this.ties.push(tie);
      }
    }

    this.engine.events.emitImmediate("trench-started", {
      tieCount: tieCount,
      obstacleCount: this.config.obstacleCount,
      seed: this.config.seed,
      multiAgent: this.config.enableMultiAgent ?? false
    }, 0);

    const mode = this.config.enableMultiAgent ? `[ENDER'S FOUNDRY] ${this.config.numXWingAgents ?? 1} X-Wings vs ${tieCount} TIE swarm` : `${tieCount} TIEs`;
    console.log(`🎬 Trench run started: ${mode}, ${this.config.obstacleCount} obstacles`);
  }

  public onTick(inputs: RawUserInput, deltaTime: number): void {
    this.currentFrame++;

    // ENDER'S FOUNDRY DEMO - Multi-agent dispatcher
    if (this.config.enableMultiAgent) {
      this.onTickMultiAgent(deltaTime);
    } else {
      this.onTickSingleAgent(inputs, deltaTime);
    }
  }

  public setCommanderCommand(cmd: string): void {
    this.currentCommanderCommand = cmd;
    console.log(`🎯 COMMAND RECEIVED → ${cmd} (applying to squad)`);
  }

  public setTracePath(tracePath: string): void {
    this.tracePath = tracePath;
  }

  public getTracePath(): string {
    return this.tracePath;
  }

  public getFinalState(): CommanderLiveState {
    return this.finalCommanderState ?? this.buildCommanderLiveState();
  }

  // Deterministic RL step for multi-agent training loops.
  public stepRL(actions: Map<number, RLMotionAction>, deltaTime: number): RLStepResult;
  public stepRL(actions?: null | undefined, deltaTime?: number): CommanderLiveState;
  public stepRL(actions?: Map<number, RLMotionAction> | null, deltaTime = 1 / 60): RLStepResult | CommanderLiveState {
    this.currentFrame++;

    if (this.currentCommanderCommand) {
      this.applyCommanderCommandToAgents(this.currentCommanderCommand);
    }

    if (actions && actions.size > 0) {
      for (const [_id, xwing] of this.xwingAgents) {
        if (xwing.destroyed) {
          continue;
        }
        const a = actions.get(xwing.entityId) ?? { throttle: 0, pitch: 0, yaw: 0, roll: 0, fire: false };
        const launch = updateXWing(this.engine, xwing, {
          throttle: clampSigned(a.throttle),
          pitch: clampSigned(a.pitch),
          yaw: clampSigned(a.yaw),
          roll: clampSigned(a.roll),
          fire: Boolean(a.fire)
        }, deltaTime);

        if (launch) {
          this.torpedoes.push(
            createTorpedo(
              this.engine,
              launch.ownerId,
              launch.position,
              launch.velocity,
              this.currentFrame
            )
          );
        }
      }

      for (const [_id, tie] of this.tieAgents) {
        if (tie.destroyed) {
          continue;
        }
        const a = actions.get(tie.entityId) ?? { throttle: 0, pitch: 0, yaw: 0, roll: 0, fire: false };
        this.applyRLKinematicControl(tie.entityId, a, deltaTime, false);
        if (a.fire && this.currentFrame % 12 === 0) {
          const target = this.getClosestEnemyBySeedHash(tie.entityId, Array.from(this.tieAgents.values()), Array.from(this.xwingAgents.values()));
          if (target && !target.destroyed) {
            target.shields = Math.max(0, target.shields - 5);
            target.hull = Math.max(0, target.hull - (target.shields === 0 ? 3 : 0));
            if (target.hull <= 0) {
              target.destroyed = true;
            }
          }
        }
      }

      for (let i = this.torpedoes.length - 1; i >= 0; i--) {
        const alive = updateTorpedo(this.engine, this.torpedoes[i], this.currentFrame, deltaTime);
        if (!alive) {
          this.torpedoes.splice(i, 1);
        }
      }

      this.resolveTorpedoHitsMultiAgent();
      this.resolveXWingAgentsObstacleContacts();
      this.currentCommanderCommand = null;

      this.finalCommanderState = this.buildCommanderLiveState();

      const blueAlive = Array.from(this.xwingAgents.values()).some((x) => !x.destroyed);
      const redAlive = Array.from(this.tieAgents.values()).some((t) => !t.destroyed);
      const winner: "blue" | "red" | "none" = !blueAlive ? "red" : !redAlive ? "blue" : "none";

      return {
        frame: this.currentFrame,
        done: !blueAlive || !redAlive,
        winner
      };
    }

    this.onTickMultiAgent(deltaTime);
    const liveState = this.buildCommanderLiveState();
    this.finalCommanderState = liveState;
    return liveState;
  }

  private onTickSingleAgent(inputs: RawUserInput, deltaTime: number): void {
    if (!this.xwing) return;

    // Update X-Wing
    const torpedoLaunch = updateXWing(this.engine, this.xwing, inputs, deltaTime);
    if (torpedoLaunch) {
      this.torpedoes.push(
        createTorpedo(
          this.engine,
          torpedoLaunch.ownerId,
          torpedoLaunch.position,
          torpedoLaunch.velocity,
          this.currentFrame
        )
      );
    }

    // Update TIEs
    if (this.xwing) {
      const xwingTransform = getXWingTransform(this.engine, this.xwing.entityId);
      for (const tie of this.ties) {
        if (!tie.destroyed && xwingTransform) {
          const fired = updateTieFighter(this.engine, tie, xwingTransform.position, this.currentFrame, deltaTime);
          if (fired) {
              const tieTransform = this.engine.entities.getComponent<TransformComponent>(tie.entityId, COMPONENT_TRANSFORM);
            if (tieTransform) {
              const dx = xwingTransform.position.x - tieTransform.position.x;
              const dy = xwingTransform.position.y - tieTransform.position.y;
              const dz = xwingTransform.position.z - tieTransform.position.z;
              const distSq = dx * dx + dy * dy + dz * dz;
              if (distSq <= 650 * 650) {
                this.xwing.shields = Math.max(0, this.xwing.shields - 6);
                this.xwing.hull = Math.max(0, this.xwing.hull - (this.xwing.shields === 0 ? 4 : 0));
                this.engine.events.emitImmediate("hit", {
                  xwingId: this.xwing.entityId,
                  damage: 6,
                  reason: "tie-laser"
                }, this.currentFrame);
              }
            }
          }
        }
      }
    }

    // Update torpedoes
    for (let i = this.torpedoes.length - 1; i >= 0; i--) {
      const alive = updateTorpedo(this.engine, this.torpedoes[i], this.currentFrame, deltaTime);
      if (!alive) {
        this.torpedoes.splice(i, 1);
      }
    }

    this.resolveTorpedoHits();
    this.resolveXWingObstacleContacts();

    // Check victory
    if (this.xwing) {
      const xwingTransform = getXWingTransform(this.engine, this.xwing.entityId);
      if (xwingTransform && this.exhaustPort) {
        const dx = xwingTransform.position.x - this.exhaustPort.position.x;
        const dy = xwingTransform.position.y - this.exhaustPort.position.y;
        const dz = xwingTransform.position.z - this.exhaustPort.position.z;
        const hitExhaustPort = dx * dx + dy * dy + dz * dz <= this.exhaustPort.radius * this.exhaustPort.radius;
        if (hitExhaustPort) {
          this.engine.events.emitImmediate("trench-complete", {
            xwingId: this.xwing.entityId,
            timeMs: this.currentFrame * (1000 / 60)
          }, this.currentFrame);
        }
      }

      if (xwingTransform && xwingTransform.position.z > 5000 && !this.exhaustPort) {
        this.engine.events.emitImmediate("trench-complete", {
          xwingId: this.xwing.entityId,
          timeMs: this.currentFrame * (1000 / 60)
        }, this.currentFrame);
      }
    }
  }

  // ENDER'S FOUNDRY DEMO - Multi-agent simulation tick
  private onTickMultiAgent(deltaTime: number): void {
    const command = this.currentCommanderCommand;

    // Update X-Wing agents with deterministic steering
    for (const [_id, xwing] of this.xwingAgents) {
      if (!xwing.destroyed) {
        const target = this.getClosestEnemyBySeedHash(xwing.entityId, Array.from(this.xwingAgents.values()), Array.from(this.tieAgents.values()));
        const targetTransform = target ? this.engine.entities.getComponent<TransformComponent>(target.entityId, COMPONENT_TRANSFORM) : null;
        const commanderTarget = command ? this.getCommanderTargetPosition(xwing.entityId, true, command) : null;
        this.steerAgent(xwing, commanderTarget ?? targetTransform?.position ?? null, true);

        // Deterministic firing
        if (this.currentFrame % 25 === (xwing.entityId % 25) && !xwing.destroyed && targetTransform) {
          this.torpedoes.push(
            createTorpedo(
              this.engine,
              xwing.entityId,
              getXWingTransform(this.engine, xwing.entityId)?.position ?? { x: 0, y: 0, z: 0 },
              { x: 0, y: 0, z: 450 },
              this.currentFrame
            )
          );
        }
      }
    }

    // Update TIE agents with deterministic steering
    for (const [_id, tie] of this.tieAgents) {
      if (!tie.destroyed) {
        const target = this.getClosestEnemyBySeedHash(tie.entityId, Array.from(this.tieAgents.values()), Array.from(this.xwingAgents.values()));
        const targetTransform = target ? this.engine.entities.getComponent<TransformComponent>(target.entityId, COMPONENT_TRANSFORM) : null;
        const commanderTarget = command ? this.getCommanderTargetPosition(tie.entityId, false, command) : null;
        this.steerAgent(tie, commanderTarget ?? targetTransform?.position ?? null, false);

        // Deterministic firing
        if (this.currentFrame % 30 === (tie.entityId % 30) && !tie.destroyed && targetTransform) {
          const distSq = (tie.entityId ^ this.currentFrame) % 650;
          if (distSq <= 650) {
            for (const [_xid, xwing] of this.xwingAgents) {
              xwing.shields = Math.max(0, xwing.shields - 5);
              xwing.hull = Math.max(0, xwing.hull - (xwing.shields === 0 ? 3 : 0));
            }
          }
        }
      }
    }

    this.currentCommanderCommand = null;

    // Update torpedoes
    for (let i = this.torpedoes.length - 1; i >= 0; i--) {
      const alive = updateTorpedo(this.engine, this.torpedoes[i], this.currentFrame, deltaTime);
      if (!alive) {
        this.torpedoes.splice(i, 1);
      }
    }

    this.resolveTorpedoHitsMultiAgent();

    // Check victory for any X-Wing agent
    for (const [_id, xwing] of this.xwingAgents) {
      if (xwing.destroyed) continue;
      const xwingTransform = getXWingTransform(this.engine, xwing.entityId);
      if (!xwingTransform) continue;

      if (this.exhaustPort) {
        const dx = xwingTransform.position.x - this.exhaustPort.position.x;
        const dy = xwingTransform.position.y - this.exhaustPort.position.y;
        const dz = xwingTransform.position.z - this.exhaustPort.position.z;
        const hitExhaustPort = dx * dx + dy * dy + dz * dz <= this.exhaustPort.radius * this.exhaustPort.radius;
        if (hitExhaustPort) {
          this.engine.events.emitImmediate("trench-complete", {
            xwingId: xwing.entityId,
            timeMs: this.currentFrame * (1000 / 60)
          }, this.currentFrame);
        }
      }

      if (xwingTransform.position.z > 5000 && !this.exhaustPort) {
        this.engine.events.emitImmediate("trench-complete", {
          xwingId: xwing.entityId,
          timeMs: this.currentFrame * (1000 / 60)
        }, this.currentFrame);
      }
    }
  }

  private resolveTorpedoHitsMultiAgent(): void {
    // ENDER'S FOUNDRY DEMO - Multi-agent torpedo resolution
    for (let i = this.torpedoes.length - 1; i >= 0; i--) {
      const torpedo = this.torpedoes[i];
      const torpedoTransform = this.engine.entities.getComponent<TransformComponent>(torpedo.entityId, COMPONENT_TRANSFORM);
      if (!torpedoTransform) {
        this.torpedoes.splice(i, 1);
        continue;
      }

      let consumed = false;

      // Check hits on TIE agents
      for (const [tieid, tie] of this.tieAgents) {
        if (tie.destroyed) continue;
        const tieTransform = this.engine.entities.getComponent<TransformComponent>(tie.entityId, COMPONENT_TRANSFORM);
        if (!tieTransform) continue;

        const dx = torpedoTransform.position.x - tieTransform.position.x;
        const dy = torpedoTransform.position.y - tieTransform.position.y;
        const dz = torpedoTransform.position.z - tieTransform.position.z;
        const hit = dx * dx + dy * dy + dz * dz <= 26 * 26;

        if (hit) {
          tieTakeDamage(this.engine, tie, 50);
          this.tieAgents.delete(tieid);
          this.engine.entities.destroyEntity(torpedo.entityId);
          this.torpedoes.splice(i, 1);
          consumed = true;
          break;
        }
      }

      if (consumed) continue;

      // Check hit on exhaust port
      if (this.exhaustPort) {
        const dx = torpedoTransform.position.x - this.exhaustPort.position.x;
        const dy = torpedoTransform.position.y - this.exhaustPort.position.y;
        const dz = torpedoTransform.position.z - this.exhaustPort.position.z;
        const hitPort = dx * dx + dy * dy + dz * dz <= this.exhaustPort.radius * this.exhaustPort.radius;
        if (hitPort) {
          this.engine.events.emitImmediate("trench-complete-multi-agent", {
            survivors: this.xwingAgents.size,
            timeMs: this.currentFrame * (1000 / 60)
          }, this.currentFrame);
          this.engine.entities.destroyEntity(torpedo.entityId);
          this.torpedoes.splice(i, 1);
        }
      }
    }
  }

  public getXWing(): XWingState | null {
    return this.xwing;
  }

  public getTies(): TieFighterState[] {
    return this.ties;
  }

  // ENDER'S FOUNDRY DEMO - Multi-agent accessors
  public getXWingAgents(): Map<number, XWingState> {
    return this.xwingAgents;
  }

  public getTIEAgents(): Map<number, TieFighterState> {
    return this.tieAgents;
  }

  public snapshotState(): {
    frame: number;
    xwing: { position: Vec3; shields: number; hull: number; destroyed: boolean } | null;
    ties: Array<{ id: number; position: Vec3; hull: number; destroyed: boolean }>;
    torpedoes: Array<{ id: number; position: Vec3; ownerId: number }>;
    obstacles: Array<{ id: number; position: Vec3; radius: number }>;
  } {
    const xwingTransform = this.xwing
      ? this.engine.entities.getComponent<TransformComponent>(this.xwing.entityId, COMPONENT_TRANSFORM)
      : undefined;

    const ties = this.ties.map((tie) => {
      const transform = this.engine.entities.getComponent<TransformComponent>(tie.entityId, COMPONENT_TRANSFORM);
      return {
        id: tie.entityId,
        position: transform?.position ?? { x: 0, y: 0, z: 0 },
        hull: tie.hull,
        destroyed: tie.destroyed
      };
    });

    const torpedoes = this.torpedoes.map((torpedo) => {
      const transform = this.engine.entities.getComponent<TransformComponent>(torpedo.entityId, COMPONENT_TRANSFORM);
      return {
        id: torpedo.entityId,
        position: transform?.position ?? { x: 0, y: 0, z: 0 },
        ownerId: torpedo.ownerId
      };
    });

    return {
      frame: this.currentFrame,
      xwing: this.xwing && xwingTransform
        ? {
            position: xwingTransform.position,
            shields: this.xwing.shields,
            hull: this.xwing.hull,
            destroyed: this.xwing.destroyed
          }
        : null,
      ties,
      torpedoes,
      obstacles: this.obstacles.map((o) => ({ id: o.entityId, position: o.position, radius: o.radius }))
    };
  }

  private initializeProceduralObstacles(): void {
    const rng = this.mulberry32(this.config.seed ^ 0xa11ce);
    this.obstacles = [];

    for (let i = 0; i < this.config.obstacleCount; i++) {
      const entityId = this.engine.entities.createEntity();
      const position: Vec3 = {
        x: (rng() - 0.5) * 220,
        y: 30 + rng() * 170,
        z: -200 + i * (this.config.trenchLength / Math.max(1, this.config.obstacleCount))
      };
      const radius = 16 + Math.floor(rng() * 22);

      this.engine.entities.setComponent(entityId, COMPONENT_TRANSFORM, {
        position,
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: radius, y: radius, z: radius }
      });

      this.obstacles.push({ entityId, position, radius });
    }
  }

  private initializeExhaustPort(): void {
    const entityId = this.engine.entities.createEntity();
    const position: Vec3 = { x: 0, y: 40, z: this.config.trenchLength - 120 };
    const radius = 18;

    this.engine.entities.setComponent(entityId, COMPONENT_TRANSFORM, {
      position,
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: radius, y: radius, z: radius }
    });

    this.exhaustPort = { entityId, position, radius };
  }

  private resolveTorpedoHits(): void {
    for (let i = this.torpedoes.length - 1; i >= 0; i--) {
      const torpedo = this.torpedoes[i];
      const torpedoTransform = this.engine.entities.getComponent<TransformComponent>(torpedo.entityId, COMPONENT_TRANSFORM);
      if (!torpedoTransform) {
        this.torpedoes.splice(i, 1);
        continue;
      }

      let consumed = false;
      for (const tie of this.ties) {
        if (tie.destroyed) {
          continue;
        }

        const tieTransform = this.engine.entities.getComponent<TransformComponent>(tie.entityId, COMPONENT_TRANSFORM);
        if (!tieTransform) {
          continue;
        }

        const dx = torpedoTransform.position.x - tieTransform.position.x;
        const dy = torpedoTransform.position.y - tieTransform.position.y;
        const dz = torpedoTransform.position.z - tieTransform.position.z;
        const hit = dx * dx + dy * dy + dz * dz <= 26 * 26;

        if (hit) {
          tieTakeDamage(this.engine, tie, 50);
          this.engine.entities.destroyEntity(torpedo.entityId);
          this.engine.events.emitImmediate("hit", {
            source: "proton-torpedo",
            target: tie.entityId,
            ownerId: torpedo.ownerId
          }, this.currentFrame);
          this.torpedoes.splice(i, 1);
          consumed = true;
          break;
        }
      }

      if (consumed) {
        continue;
      }

      if (this.exhaustPort) {
        const dx = torpedoTransform.position.x - this.exhaustPort.position.x;
        const dy = torpedoTransform.position.y - this.exhaustPort.position.y;
        const dz = torpedoTransform.position.z - this.exhaustPort.position.z;
        const hitPort = dx * dx + dy * dy + dz * dz <= this.exhaustPort.radius * this.exhaustPort.radius;
        if (hitPort && this.xwing) {
          this.engine.events.emitImmediate("trench-complete", {
            xwingId: this.xwing.entityId,
            timeMs: this.currentFrame * (1000 / 60)
          }, this.currentFrame);
          this.engine.entities.destroyEntity(torpedo.entityId);
          this.torpedoes.splice(i, 1);
        }
      }
    }
  }

  private resolveXWingObstacleContacts(): void {
    if (!this.xwing) {
      return;
    }

    const transform = getXWingTransform(this.engine, this.xwing.entityId);
    if (!transform) {
      return;
    }

    const x = transform.position.x;
    const y = transform.position.y;
    const z = transform.position.z;

    // Trench bounds.
    if (Math.abs(x) > 150 || y < 0 || y > 260) {
      this.xwing.shields = Math.max(0, this.xwing.shields - 8);
      this.xwing.hull = Math.max(0, this.xwing.hull - (this.xwing.shields === 0 ? 5 : 0));
      this.engine.events.emitImmediate("hit", {
        xwingId: this.xwing.entityId,
        reason: "trench-wall",
        shields: this.xwing.shields,
        hull: this.xwing.hull
      }, this.currentFrame);
    }

    for (const obstacle of this.obstacles) {
      const dx = x - obstacle.position.x;
      const dy = y - obstacle.position.y;
      const dz = z - obstacle.position.z;
      const hit = dx * dx + dy * dy + dz * dz <= (obstacle.radius + 8) * (obstacle.radius + 8);
      if (hit) {
        this.xwing.shields = Math.max(0, this.xwing.shields - 12);
        this.xwing.hull = Math.max(0, this.xwing.hull - (this.xwing.shields === 0 ? 8 : 0));
        this.engine.events.emitImmediate("hit", {
          xwingId: this.xwing.entityId,
          reason: "obstacle",
          obstacleId: obstacle.entityId,
          shields: this.xwing.shields,
          hull: this.xwing.hull
        }, this.currentFrame);
      }
    }

    if (this.xwing.hull <= 0 && !this.xwing.destroyed) {
      this.xwing.destroyed = true;
      this.engine.events.emitImmediate("destroyed", {
        xwingId: this.xwing.entityId,
        type: "xwing"
      }, this.currentFrame);
    }
  }

  private resolveXWingAgentsObstacleContacts(): void {
    for (const [_id, xwing] of this.xwingAgents) {
      if (xwing.destroyed) {
        continue;
      }

      const transform = getXWingTransform(this.engine, xwing.entityId);
      if (!transform) {
        continue;
      }

      const x = transform.position.x;
      const y = transform.position.y;
      const z = transform.position.z;

      if (Math.abs(x) > 150 || y < 0 || y > 260) {
        xwing.shields = Math.max(0, xwing.shields - 8);
        xwing.hull = Math.max(0, xwing.hull - (xwing.shields === 0 ? 5 : 0));
      }

      for (const obstacle of this.obstacles) {
        const dx = x - obstacle.position.x;
        const dy = y - obstacle.position.y;
        const dz = z - obstacle.position.z;
        const hit = dx * dx + dy * dy + dz * dz <= (obstacle.radius + 8) * (obstacle.radius + 8);
        if (hit) {
          xwing.shields = Math.max(0, xwing.shields - 12);
          xwing.hull = Math.max(0, xwing.hull - (xwing.shields === 0 ? 8 : 0));
        }
      }

      if (xwing.hull <= 0 && !xwing.destroyed) {
        xwing.destroyed = true;
      }
    }
  }

  private applyRLKinematicControl(entityId: number, action: RLMotionAction, deltaTime: number, isBlueForce: boolean): void {
    const transform = this.engine.entities.getComponent<TransformComponent>(entityId, COMPONENT_TRANSFORM);
    if (!transform) {
      return;
    }

    const throttle = clampSigned(action.throttle);
    const pitch = clampSigned(action.pitch);
    const yaw = clampSigned(action.yaw);
    const roll = clampSigned(action.roll);
    const speed = isBlueForce ? 240 : 210;

    transform.position.z += throttle * speed * deltaTime;
    transform.position.x += roll * speed * 0.5 * deltaTime;
    transform.position.y += yaw * speed * 0.4 * deltaTime;
    transform.rotation.x += pitch * 0.08;
    transform.rotation.y += yaw * 0.05;
    transform.rotation.z += roll * 0.06;

    this.engine.entities.setComponent(entityId, COMPONENT_TRANSFORM, transform);
  }

  public getFrame(): number {
    return this.currentFrame;
  }

  public getEngine(): GameEngine {
    return this.engine;
  }

  public getObstacles(): ReadonlyArray<TrenchObstacle> {
    return this.obstacles;
  }

  public getExhaustPort(): TrenchObstacle | null {
    return this.exhaustPort;
  }

  private buildCommanderLiveState(): CommanderLiveState {
    const xwingPositions: Vec3[] = [];

    if (this.xwing) {
      const transform = getXWingTransform(this.engine, this.xwing.entityId);
      if (transform) {
        xwingPositions.push(transform.position);
      }
    }

    for (const [, xwing] of this.xwingAgents) {
      const transform = getXWingTransform(this.engine, xwing.entityId);
      if (transform) {
        xwingPositions.push(transform.position);
      }
    }

    const bestZ = xwingPositions.reduce((max, position) => Math.max(max, position.z), -500);
    const objectiveProgress = this.exhaustPort && xwingPositions.some((position) => {
      const dx = position.x - this.exhaustPort!.position.x;
      const dy = position.y - this.exhaustPort!.position.y;
      const dz = position.z - this.exhaustPort!.position.z;
      return dx * dx + dy * dy + dz * dz <= this.exhaustPort!.radius * this.exhaustPort!.radius;
    })
      ? 100
      : Math.max(0, Math.min(100, Math.round(((bestZ + 500) / Math.max(1, this.config.trenchLength)) * 100)));

    const destroyedEnemies = this.config.enableMultiAgent
      ? Math.max(0, (this.config.numTIEAgents ?? this.config.tieCount) - this.tieAgents.size)
      : this.ties.filter((tie) => tie.destroyed).length;

    return {
      frame: this.currentFrame,
      destroyedEnemies,
      objectiveProgress,
      formationBonus: this.isInFormation() ? 1 : 0,
      parityHash: this.computeParityHash(),
      swarmHealth: this.calculateSwarmHealth()
    };
  }

  private computeParityHash(): string {
    const snapshot = this.snapshotState();
    return crypto.createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  }

  private isInFormation(): boolean {
    const transforms: Vec3[] = [];
    for (const [, xwing] of this.xwingAgents) {
      const transform = getXWingTransform(this.engine, xwing.entityId);
      if (transform) {
        transforms.push(transform.position);
      }
    }

    if (transforms.length < 2) {
      return false;
    }

    const centroid = transforms.reduce((acc, position) => ({
      x: acc.x + position.x,
      y: acc.y + position.y,
      z: acc.z + position.z
    }), { x: 0, y: 0, z: 0 });

    centroid.x /= transforms.length;
    centroid.y /= transforms.length;
    centroid.z /= transforms.length;

    const maxDistanceSq = transforms.reduce((max, position) => {
      const dx = position.x - centroid.x;
      const dy = position.y - centroid.y;
      const dz = position.z - centroid.z;
      return Math.max(max, dx * dx + dy * dy + dz * dz);
    }, 0);

    return maxDistanceSq < 9000;
  }

  private calculateSwarmHealth(): number {
    const agents = this.config.enableMultiAgent ? Array.from(this.xwingAgents.values()) : (this.xwing ? [this.xwing] : []);
    if (agents.length === 0) {
      return 0;
    }

    const total = agents.reduce((sum, agent) => sum + Math.max(0, agent.shields) + Math.max(0, agent.hull), 0);
    return Math.round((total / (agents.length * 200)) * 100);
  }

  private getCommanderTargetPosition(agentId: number, isBlue: boolean, command: string): Vec3 | null {
    const spawn = isBlue ? { x: 0, y: 50, z: -500 } : { x: 0, y: 120, z: -1200 };
    const port = this.exhaustPort?.position ?? { x: 0, y: 40, z: this.config.trenchLength - 120 };
    const enemyPosition = this.getClosestEnemyPosition(agentId, isBlue);

    switch (command) {
      case "swarm-attack":
        return enemyPosition ?? port;
      case "capture-objective":
        return port;
      case "flank-left":
        return {
          x: (enemyPosition?.x ?? port.x) - 90,
          y: enemyPosition?.y ?? port.y,
          z: (enemyPosition?.z ?? port.z) + 40
        };
      case "defend-perimeter": {
        const angle = ((agentId ^ this.currentFrame ^ this.config.seed) % 360) * (Math.PI / 180);
        return {
          x: port.x + Math.cos(angle) * 120,
          y: port.y + Math.sin(angle * 2) * 20,
          z: port.z + Math.sin(angle) * 120
        };
      }
      case "retreat":
        return spawn;
      default:
        return enemyPosition ?? port;
    }
  }

  private getClosestEnemyPosition(agentId: number, isBlue: boolean): Vec3 | null {
    if (isBlue) {
      const enemies = Array.from(this.tieAgents.values());
      const target = this.getClosestEnemyBySeedHash(agentId, Array.from(this.xwingAgents.values()), enemies);
      if (!target) {
        return null;
      }
      const transform = this.engine.entities.getComponent<TransformComponent>(target.entityId, COMPONENT_TRANSFORM);
      return transform?.position ?? null;
    }

    const allies = Array.from(this.tieAgents.values());
    const enemies = Array.from(this.xwingAgents.values());
    const target = this.getClosestEnemyBySeedHash(agentId, allies, enemies);
    if (!target) {
      return null;
    }
    const transform = this.engine.entities.getComponent<TransformComponent>(target.entityId, COMPONENT_TRANSFORM);
    return transform?.position ?? null;
  }

  private applyCommanderCommandToAgents(cmd: string): void {
    // The per-agent steering is applied inside onTickMultiAgent / stepRL.
    // This method preserves the command for the current frame only.
    void cmd;
  }

  // ENDER'S FOUNDRY DEMO - Get closest enemy by seed-hash (deterministic targeting)
  private getClosestEnemyBySeedHash(agentId: number, allies: XWingState[] | TieFighterState[], enemies: any[]): any | null {
    if (enemies.length === 0) return null;

    // Deterministic seed-based ranking instead of pure distance
    const seedHash = (agentId ^ this.currentFrame ^ this.config.seed) >>> 0;
    let targetIndex = seedHash % enemies.length;
    
    // Bias towards non-destroyed targets
    let attempts = 0;
    while (attempts < enemies.length && enemies[targetIndex]?.destroyed) {
      targetIndex = (targetIndex + 1) % enemies.length;
      attempts++;
    }

    return enemies[targetIndex] || null;
  }

  // ENDER'S FOUNDRY DEMO - Deterministic agent steering
  private steerAgent(agent: XWingState | TieFighterState, targetPos: Vec3 | null, isXWing: boolean): void {
    const transform = this.engine.entities.getComponent<TransformComponent>(agent.entityId, COMPONENT_TRANSFORM);
    if (!transform || !targetPos) return;

    const dx = targetPos.x - transform.position.x;
    const dy = targetPos.y - transform.position.y;
    const dz = targetPos.z - transform.position.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const dist = Math.sqrt(distSq);

    if (dist > 0.1) {
      const speed = isXWing ? 250 : 200;
      transform.position.x += (dx / dist) * speed * 0.01;
      transform.position.y += (dy / dist) * speed * 0.01;
      transform.position.z += (dz / dist) * speed * 0.01;
      transform.rotation.y = Math.atan2(dx, dz);
      transform.rotation.x = Math.asin(Math.max(-1, Math.min(1, dy / Math.max(0.1, dist))));
      this.engine.entities.setComponent(agent.entityId, COMPONENT_TRANSFORM, transform);
    }
  }

  private mulberry32(seed: number): () => number {
    return () => {
      let t = (seed += 0x6d2b79f5);
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
}

export default DeathStarTrenchScene;

function clampSigned(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-1, Math.min(1, value));
}
