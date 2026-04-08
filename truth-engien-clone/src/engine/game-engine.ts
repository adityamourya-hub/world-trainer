import { GameDomain, GameSimulationKernel, SensorPacket, ShipState } from "../runtime/kernel";
import { PhysicsStateHashProof, PhysicsStateHashProver, PlayerActionTrace, PlayerHonestyProver } from "../runtime/prover";
import { EdgeDeviceAIFlow, InMemoryMQTTClient, MQTTLightRelayNode } from "../runtime/relay";
import { AISystem } from "./ai-system";
import { AssetPipelineManager } from "./asset-pipeline";
import { CollisionManager } from "./collision-manager";
import { EntityManager } from "./entity-manager";
import { ErrorManager } from "./error-manager";
import { EventManager } from "./event-manager";
import { FixedStepGameLoop } from "./game-loop";
import { GUIManager } from "./gui-system";
import { JobSystem } from "./job-system";
import { NetworkManager } from "./network-manager";
import { Vec3Pool } from "./object-pool";
import { GraphicalRenderer, TacticalRenderer, AudioRenderer, RenderingPipeline } from "./rendering-system";
import { ResourceManager } from "./resource-manager";
import {
  CollisionPair,
  COMPONENT_COLLIDER,
  COMPONENT_SHIP_STATE,
  COMPONENT_TRANSFORM,
  EngineFrameSnapshot,
  EntityId,
  NetworkSnapshot,
  PlayerIntent,
  RawUserInput,
  TransformComponent,
  UserSession
} from "./types";
import { UserManager } from "./user-manager";

interface QueuedIntent {
  entityId: EntityId;
  intent: PlayerIntent;
}

export interface GameEngineConfig {
  fixedTimestepMs?: number;
  maxCatchUpSteps?: number;
  inputRateLimitMs?: number;
  workerConcurrency?: number;
  assetLoadConcurrency?: number;
  physicsProofSecret?: string;
}

export class GameEngine {
  public readonly events: EventManager;
  public readonly errors: ErrorManager;
  public readonly entities: EntityManager;
  public readonly resources: ResourceManager;
  public readonly assets: AssetPipelineManager;
  public readonly users: UserManager;
  public readonly collisions: CollisionManager;
  public readonly ai: AISystem;
  public readonly gui: GUIManager;
  public readonly rendering: RenderingPipeline;
  public readonly jobs: JobSystem;
  public readonly vec3Pool: Vec3Pool;

  private readonly kernel: GameSimulationKernel;
  private readonly loop: FixedStepGameLoop;
  private readonly network: NetworkManager;
  private readonly mqttClient: InMemoryMQTTClient;

  private readonly pendingIntents: QueuedIntent[] = [];
  private readonly userEntities = new Map<string, EntityId>();

  private latestSnapshot: EngineFrameSnapshot | undefined;

  constructor(config: GameEngineConfig = {}) {
    this.events = new EventManager();
    this.errors = new ErrorManager(this.events);
    this.entities = new EntityManager();
    this.resources = new ResourceManager();
    this.assets = new AssetPipelineManager(
      this.resources,
      this.events,
      config.assetLoadConcurrency ?? 2
    );
    this.users = new UserManager(config.inputRateLimitMs ?? 16);
    this.collisions = new CollisionManager(this.entities, this.events);
    this.ai = new AISystem(this.entities, this.events);
    this.gui = new GUIManager(this.events);
    this.jobs = config.workerConcurrency !== undefined
      ? new JobSystem(config.workerConcurrency)
      : new JobSystem();
    this.vec3Pool = new Vec3Pool(4096);
    this.rendering = new RenderingPipeline(
      new GraphicalRenderer(),
      new TacticalRenderer(),
      new AudioRenderer()
    );

    this.kernel = new GameSimulationKernel();
    this.kernel.seedDeterminism("truth-engien-default-seed");

    this.mqttClient = new InMemoryMQTTClient();
    const relay = new MQTTLightRelayNode(this.mqttClient, {
      brokerId: "engine-local-broker",
      topicPrefix: "truth/engine/proofs"
    });
    const flow = new EdgeDeviceAIFlow(new PlayerHonestyProver(), relay);
    const physicsHashProver = new PhysicsStateHashProver(
      config.physicsProofSecret ?? process.env.TRUTH_PHYSICS_PROOF_SECRET ?? "truth-engien-phase2-proof-secret"
    );
    this.network = new NetworkManager(flow, this.events, physicsHashProver);

    this.loop = new FixedStepGameLoop(
      config.fixedTimestepMs ?? 10,
      config.maxCatchUpSteps ?? 5
    );
  }

  public createUserEntity(user: Omit<UserSession, "connectedAt">): EntityId {
    const session = this.users.connect(user);
    const entityId = this.entities.createEntity();

    const transform: TransformComponent = {
      position: { x: 0, y: 0, z: 0 },
      rotation: { x: 0, y: 0, z: 0 },
      scale: { x: 1, y: 1, z: 1 }
    };

    const initialState: ShipState = {
      domain: GameDomain.AI_NAVIGATION,
      primaryValue: 0,
      secondaryValue: 0,
      thermalState: 0,
      stabilityIndex: 1,
      energeticIntensity: 0,
      timestamp: Date.now()
    };

    this.entities.setComponent(entityId, COMPONENT_TRANSFORM, transform);
    this.entities.setComponent(entityId, COMPONENT_COLLIDER, {
      halfExtents: { x: 0.5, y: 0.5, z: 0.5 },
      isTrigger: false
    });
    this.entities.setComponent(entityId, COMPONENT_SHIP_STATE, initialState);

    this.userEntities.set(session.userId, entityId);
    return entityId;
  }

  public enqueueUserInput(userId: string, input: RawUserInput, nowMs = Date.now()): boolean {
    const intent = this.users.consumeInput(userId, input, nowMs);
    if (!intent) {
      this.errors.report({
        subsystem: "input",
        code: "INPUT_REJECTED",
        severity: "info",
        message: "Input rejected due to missing session or rate limit",
        context: { userId, nowMs }
      });
      return false;
    }

    const entityId = this.userEntities.get(userId);
    if (!entityId) {
      this.errors.report({
        subsystem: "entity",
        code: "ENTITY_NOT_FOUND",
        severity: "warning",
        message: "No entity bound to user session",
        context: { userId }
      });
      return false;
    }

    this.pendingIntents.push({ entityId, intent });
    this.events.emitDeferred("input.intent.queued", { entityId, intent }, this.loop.getFrame());
    return true;
  }

  public async runDeterministicFrames(frameCount: number): Promise<void> {
    await this.loop.runDeterministicFrames(frameCount, {
      fixedUpdate: async (frame, dtSeconds) => this.fixedUpdate(frame, dtSeconds),
      render: async (frame, alpha) => this.renderUpdate(frame, alpha)
    });
  }

  public getSnapshot(): EngineFrameSnapshot | undefined {
    return this.latestSnapshot;
  }

  public getRelayPublishCount(): number {
    return this.mqttClient.messages.length;
  }

  public signPhysicsStateHash(frame: number, stateHash: bigint | number | string): PhysicsStateHashProof {
    return this.network.signPhysicsStateHash(frame, stateHash);
  }

  public verifyPhysicsStateHash(proof: PhysicsStateHashProof): boolean {
    return this.network.verifyPhysicsStateProof(proof);
  }

  private async fixedUpdate(frame: number, dtSeconds: number): Promise<void> {
    if (dtSeconds <= 0) {
      this.errors.report({
        subsystem: "loop",
        code: "INVALID_DT",
        severity: "recoverable",
        message: "Fixed timestep must be positive",
        frame
      });
    }

    const intents = this.pendingIntents.splice(0, this.pendingIntents.length);
    if (intents.length > 0) {
      await this.jobs.dispatchBatch(
        intents.map((queued) => async () => this.applyIntent(frame, queued.entityId, queued.intent))
      );
    }

    const decisions = this.ai.tick(frame);
    if (decisions.length > 0) {
      await this.jobs.dispatchBatch(
        decisions.map((decision) => async () => this.applyIntent(frame, decision.entityId, {
          userId: `ai:${decision.entityId}`,
          domain: decision.domain,
          inputPower: decision.inputPower,
          thermalInput: decision.thermalInput,
          deviceId: `ai-device-${decision.entityId}`,
          createdAt: Date.now()
        }))
      );
    }

    const collisions = this.collisions.detect(frame);
    this.latestSnapshot = this.buildSnapshot(frame, collisions);

    await this.events.flushDeferred(frame);
  }

  private async renderUpdate(frame: number, alpha: number): Promise<void> {
    if (!this.latestSnapshot) {
      this.latestSnapshot = this.buildSnapshot(frame, []);
    }

    const output = this.rendering.render(this.latestSnapshot);
    this.events.emitImmediate("render.presented", { frame, alpha, output }, frame);
  }

  private async applyIntent(frame: number, entityId: EntityId, intent: PlayerIntent): Promise<void> {
    const sensorPacket: SensorPacket = {
      raw: {
        input: intent.inputPower,
        temp: intent.thermalInput
      },
      deviceId: intent.deviceId
    };

    const result = await this.kernel.actuateFromSensor(intent.domain, sensorPacket);
    this.entities.setComponent(entityId, COMPONENT_SHIP_STATE, result.state);
    this.events.emitDeferred("physics.updated", { entityId, result }, frame);

    const trace: PlayerActionTrace = {
      modelHash: "truth-engien:model-v1",
      tokenCount: Math.max(1, Math.round(intent.inputPower / 10)),
      measuredKWh: Math.max(0, Number((intent.inputPower / 100).toFixed(6))),
      userWallet: this.users.getWalletForUser(intent.userId) ?? `ai-wallet-${entityId}`,
      deviceId: intent.deviceId
    };

    const proof = await this.network.submitTrace(trace, entityId, frame);
    const snapshot: NetworkSnapshot = {
      entityId,
      state: result.state,
      frame
    };
    this.network.setAuthoritative(snapshot);

    if (!proof.accepted) {
      this.errors.report({
        subsystem: "network",
        code: "PROOF_REJECTED",
        severity: "warning",
        message: "Proof was rejected by physically-real validation",
        frame,
        context: { entityId, deviceId: intent.deviceId }
      });
    }
  }

  private buildSnapshot(frame: number, collisions: CollisionPair[]): EngineFrameSnapshot {
    const worldStates = new Map<EntityId, ShipState>();
    const ids = this.entities.query([COMPONENT_SHIP_STATE]);
    for (const entityId of ids) {
      const state = this.entities.getComponent<ShipState>(entityId, COMPONENT_SHIP_STATE);
      if (state) {
        worldStates.set(entityId, state);
      }
    }

    return {
      frame,
      worldStates,
      collisions,
      uiState: this.gui.getState()
    };
  }
}
