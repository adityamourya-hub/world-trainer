import crypto from "node:crypto";
import { exec as execCb } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

import { GameEngine } from "../engine/game-engine";
import { COMPONENT_TRANSFORM, TransformComponent } from "../engine/types";
import DeathStarTrenchScene, { RLMotionAction } from "../scenes/trench-run";

const exec = promisify(execCb);

export type ForceSide = "blue" | "red";
export type AgentType = "quadcopter" | "fixedwing" | "ugv" | "usv";

export interface RoboticAgentConfig {
  type: AgentType;
  side: ForceSide;
}

export interface RoboticWarfareEnvConfig {
  seed?: number;
  numBlue?: number;
  numRed?: number;
  scenario?: string;
  maxFrames?: number;
  enableTruthForgeReset?: boolean;
  truthForgeProvider?: string;
  useAecMode?: boolean;
}

export interface RoboticAction {
  // Continuous controls
  thrustX: number;
  thrustY: number;
  thrustZ: number;
  torqueX: number;
  torqueY: number;
  torqueZ: number;
  headingTarget: number;
  // Discrete controls
  fireWeapon: boolean;
  switchTarget: boolean;
  requestComms: boolean;
  selfDestruct: boolean;
}

export interface AgentObservation {
  vector: Float32Array;
}

export interface ResetResult {
  observations: Record<string, AgentObservation>;
  info: {
    seed: number;
    scenario: string;
    worldArtifactPath?: string;
    mode: "parallel" | "aec";
  };
}

export interface StepResult {
  observations: Record<string, AgentObservation>;
  rewards: Record<string, number>;
  terminations: Record<string, boolean>;
  truncations: Record<string, boolean>;
  info: {
    frame: number;
    parityHash: string;
    winner: "blue" | "red" | "none";
  };
}

interface InternalAgent {
  id: string;
  entityId: number;
  side: ForceSide;
  type: AgentType;
  alive: boolean;
  ammo: number;
  lastHull: number;
  lastShields: number;
}

interface NeighborSample {
  agent: InternalAgent;
  relX: number;
  relY: number;
  relZ: number;
  dist: number;
}

const DEFAULT_CONFIG: Required<RoboticWarfareEnvConfig> = {
  seed: 42,
  numBlue: 8,
  numRed: 12,
  scenario: "urban canyon battlefield with cover",
  maxFrames: 1800,
  enableTruthForgeReset: false,
  truthForgeProvider: "mock",
  useAecMode: false
};

export class RoboticWarfareEnv {
  private config: Required<RoboticWarfareEnvConfig>;
  private scene: DeathStarTrenchScene | null = null;
  private engine: GameEngine | null = null;
  private frame = 0;
  private agents = new Map<string, InternalAgent>();
  public possible_agents: string[] = [];
  public agents_live: string[] = [];
  public readonly metadata = { name: "TruthForge-WarRL-v0" };

  constructor(config: RoboticWarfareEnvConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  public async reset(seed?: number): Promise<ResetResult> {
    const episodeSeed = Number.isFinite(seed) ? Number(seed) : this.config.seed;
    this.frame = 0;

    const worldArtifactPath = this.config.enableTruthForgeReset
      ? await this.tryGenerateTruthForgeWorld(episodeSeed, this.config.scenario)
      : undefined;

    this.engine = new GameEngine({ fixedTimestepMs: 16 });
    this.scene = new DeathStarTrenchScene(this.engine, {
      seed: episodeSeed,
      tieCount: this.config.numRed,
      enableMultiAgent: true,
      numXWingAgents: this.config.numBlue,
      numTIEAgents: this.config.numRed
    });
    this.scene.initialize();

    this.buildAgentIndex();

    return {
      observations: this.collectObservations(),
      info: {
        seed: episodeSeed,
        scenario: this.config.scenario,
        worldArtifactPath,
        mode: this.config.useAecMode ? "aec" : "parallel"
      }
    };
  }

  public step(actions: Record<string, RoboticAction>): StepResult {
    if (!this.scene || !this.engine) {
      throw new Error("Environment not initialized. Call reset() first.");
    }

    const rlActions = new Map<number, RLMotionAction>();

    for (const [agentId, internal] of this.agents.entries()) {
      if (!internal.alive) {
        continue;
      }
      const action = actions[agentId] ?? zeroAction();
      if (action.selfDestruct) {
        internal.alive = false;
      }

      const mapped = mapRobotActionToSceneMotion(action, internal.side, internal.type);
      rlActions.set(internal.entityId, mapped);

      if (action.fireWeapon && internal.ammo > 0) {
        internal.ammo -= 1;
      }
    }

    const step = this.scene.stepRL(rlActions, 1 / 60);
    this.frame = step.frame;
    this.updateLivenessFromScene();

    const observations = this.collectObservations();
    const rewards = this.computeRewards(step.winner);
    const terminations: Record<string, boolean> = {};
    const truncations: Record<string, boolean> = {};

    const isTruncated = this.frame >= this.config.maxFrames;
    for (const id of this.possible_agents) {
      const alive = this.agents.get(id)?.alive ?? false;
      terminations[id] = !alive || step.done;
      truncations[id] = isTruncated;
    }

    const parityHash = this.computeParityHash();

    this.agents_live = this.possible_agents.filter((id) => {
      const terminated = terminations[id];
      const truncated = truncations[id];
      return !(terminated || truncated);
    });

    return {
      observations,
      rewards,
      terminations,
      truncations,
      info: {
        frame: this.frame,
        parityHash,
        winner: step.winner
      }
    };
  }

  public close(): void {
    this.scene = null;
    this.engine = null;
    this.agents.clear();
    this.possible_agents = [];
    this.agents_live = [];
  }

  private buildAgentIndex(): void {
    if (!this.scene) {
      return;
    }

    this.agents.clear();

    let blueIndex = 0;
    for (const [, x] of this.scene.getXWingAgents()) {
      const type: AgentType = blueIndex % 3 === 0 ? "quadcopter" : blueIndex % 3 === 1 ? "fixedwing" : "ugv";
      const id = `blue_${type}_${blueIndex}`;
      this.agents.set(id, {
        id,
        entityId: x.entityId,
        side: "blue",
        type,
        alive: !x.destroyed,
        ammo: 16,
        lastHull: x.hull,
        lastShields: x.shields
      });
      blueIndex += 1;
    }

    let redIndex = 0;
    for (const [, t] of this.scene.getTIEAgents()) {
      const type: AgentType = redIndex % 2 === 0 ? "quadcopter" : "usv";
      const id = `red_${type}_${redIndex}`;
      this.agents.set(id, {
        id,
        entityId: t.entityId,
        side: "red",
        type,
        alive: !t.destroyed,
        ammo: 20,
        lastHull: t.hull,
        lastShields: 0
      });
      redIndex += 1;
    }

    this.possible_agents = Array.from(this.agents.keys());
    this.agents_live = [...this.possible_agents];
  }

  private updateLivenessFromScene(): void {
    if (!this.scene) {
      return;
    }

    const xMap = this.scene.getXWingAgents();
    const tMap = this.scene.getTIEAgents();

    for (const [id, agent] of this.agents.entries()) {
      if (agent.side === "blue") {
        const x = xMap.get(agent.entityId);
        if (!x || x.destroyed || x.hull <= 0 || !agent.alive) {
          agent.alive = false;
        }
      } else {
        const t = tMap.get(agent.entityId);
        if (!t || t.destroyed || t.hull <= 0 || !agent.alive) {
          agent.alive = false;
        }
      }
      this.agents.set(id, agent);
    }
  }

  private collectObservations(): Record<string, AgentObservation> {
    const observations: Record<string, AgentObservation> = {};
    for (const [id, agent] of this.agents.entries()) {
      observations[id] = {
        vector: this.buildObservationVector(agent)
      };
    }
    return observations;
  }

  private buildObservationVector(agent: InternalAgent): Float32Array {
    if (!this.scene || !this.engine) {
      return new Float32Array(128);
    }

    const vec = new Float32Array(160);
    const selfTransform = this.engine.entities.getComponent<TransformComponent>(agent.entityId, COMPONENT_TRANSFORM);
    if (!selfTransform) {
      return vec;
    }

    let i = 0;
    vec[i++] = normalize(selfTransform.position.x, -200, 200);
    vec[i++] = normalize(selfTransform.position.y, 0, 300);
    vec[i++] = normalize(selfTransform.position.z, -700, 10200);
    vec[i++] = normalize(selfTransform.rotation.x, -Math.PI, Math.PI);
    vec[i++] = normalize(selfTransform.rotation.y, -Math.PI, Math.PI);
    vec[i++] = normalize(selfTransform.rotation.z, -Math.PI, Math.PI);
    vec[i++] = agent.alive ? 1 : 0;
    vec[i++] = normalize(agent.ammo, 0, 32);

    const same = this.getNearestAgents(agent, agent.side, 8);
    const enemySide: ForceSide = agent.side === "blue" ? "red" : "blue";
    const enemies = this.getNearestAgents(agent, enemySide, 8);

    i = writeNeighborBlock(vec, i, same);
    i = writeNeighborBlock(vec, i, enemies);

    const rays = this.computeSimpleLidar(selfTransform.position.x, selfTransform.position.y, selfTransform.position.z);
    for (const d of rays) {
      if (i >= vec.length) {
        break;
      }
      vec[i++] = d;
    }

    return vec;
  }

  private getNearestAgents(source: InternalAgent, side: ForceSide, limit: number): NeighborSample[] {
    if (!this.engine) {
      return [];
    }

    const sourceT = this.engine.entities.getComponent<TransformComponent>(source.entityId, COMPONENT_TRANSFORM);
    if (!sourceT) {
      return [];
    }

    const all = Array.from(this.agents.values())
      .filter((a) => a.side === side && a.id !== source.id)
      .map((a) => {
        const t = this.engine!.entities.getComponent<TransformComponent>(a.entityId, COMPONENT_TRANSFORM);
        if (!t) {
          return null;
        }
        const dx = t.position.x - sourceT.position.x;
        const dy = t.position.y - sourceT.position.y;
        const dz = t.position.z - sourceT.position.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        return {
          agent: a,
          relX: dx,
          relY: dy,
          relZ: dz,
          dist: Math.sqrt(distSq),
          distSq
        };
      })
      .filter((x): x is NeighborSample & { distSq: number } => x !== null)
      .sort((a, b) => a.distSq - b.distSq)
      .slice(0, limit)
      .map(({ distSq: _discard, ...sample }) => sample);

    return all;
  }

  private computeSimpleLidar(x: number, y: number, z: number): number[] {
    const rays: number[] = [];
    const obstacles = this.scene?.getObstacles() ?? [];
    const maxRange = 500;
    const directions = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [1, 0, 1],
      [-1, 0, 1]
    ];

    for (const [dx, dy, dz] of directions) {
      let closest = maxRange;
      for (const o of obstacles) {
        const ox = o.position.x - x;
        const oy = o.position.y - y;
        const oz = o.position.z - z;
        const proj = ox * dx + oy * dy + oz * dz;
        if (proj <= 0) {
          continue;
        }
        const lateralSq = ox * ox + oy * oy + oz * oz - proj * proj;
        if (lateralSq <= o.radius * o.radius) {
          closest = Math.min(closest, proj);
        }
      }
      rays.push(normalize(closest, 0, maxRange));
    }

    return rays;
  }

  private computeRewards(winner: "blue" | "red" | "none"): Record<string, number> {
    if (!this.scene) {
      return {};
    }

    const rewards: Record<string, number> = {};
    const xMap = this.scene.getXWingAgents();
    const tMap = this.scene.getTIEAgents();

    for (const [id, agent] of this.agents.entries()) {
      let reward = 0.01; // survive
      reward -= 0.001; // baseline energy usage

      if (!agent.alive) {
        reward -= 20;
      }

      if (agent.side === "blue") {
        const x = xMap.get(agent.entityId);
        if (x) {
          const hullDelta = agent.lastHull - x.hull;
          reward -= Math.max(0, hullDelta) * 0.02;
          agent.lastHull = x.hull;
          agent.lastShields = x.shields;
        }
      } else {
        const t = tMap.get(agent.entityId);
        if (t) {
          const hullDelta = agent.lastHull - t.hull;
          reward -= Math.max(0, hullDelta) * 0.03;
          agent.lastHull = t.hull;
        }
      }

      if (winner !== "none") {
        reward += winner === agent.side ? 100 : -50;
      }

      this.agents.set(id, agent);
      rewards[id] = reward;
    }

    return rewards;
  }

  private computeParityHash(): string {
    if (!this.scene) {
      return "";
    }
    const snapshot = this.scene.snapshotState();
    const json = JSON.stringify(snapshot);
    return crypto.createHash("sha256").update(json).digest("hex");
  }

  private async tryGenerateTruthForgeWorld(seed: number, scenario: string): Promise<string | undefined> {
    const prompt = `robotic warfare battlefield: ${scenario}`;
    const cmd = [
      "python3",
      "tools/truthforge/truthforge.py",
      "--prompt",
      quoteArg(prompt),
      "--seed",
      String(seed),
      "--provider",
      this.config.truthForgeProvider,
      "--simulate",
      "--output",
      "artifacts/worlds"
    ].join(" ");

    try {
      await exec(cmd, { cwd: process.cwd() });
      const suffix = crypto.createHash("sha256").update(`${prompt}:${seed}`).digest("hex").slice(0, 16);
      return path.join("artifacts", "worlds", `${suffix}.gltf`);
    } catch {
      return undefined;
    }
  }
}

function mapRobotActionToSceneMotion(action: RoboticAction, side: ForceSide, type: AgentType): RLMotionAction {
  const mobility = type === "ugv" || type === "usv" ? 0.6 : type === "fixedwing" ? 1.1 : 1.0;
  const sideBias = side === "blue" ? 1 : -1;
  const throttleRaw = action.thrustZ * mobility;
  const rollRaw = action.torqueZ * mobility;
  const yawRaw = action.headingTarget * 0.2 + action.torqueY * 0.8 * sideBias;
  const pitchRaw = action.torqueX * mobility;

  return {
    throttle: clamp(throttleRaw),
    roll: clamp(rollRaw),
    yaw: clamp(yawRaw),
    pitch: clamp(pitchRaw),
    fire: Boolean(action.fireWeapon)
  };
}

function writeNeighborBlock(
  vec: Float32Array,
  index: number,
  neighbors: NeighborSample[]
): number {
  for (let slot = 0; slot < 8; slot++) {
    const n = neighbors[slot];
    if (!n) {
      index += 6;
      continue;
    }

    vec[index++] = n.agent.alive ? 1 : 0;
    vec[index++] = normalize(n.agent.ammo, 0, 32);
    vec[index++] = normalize(n.dist, 0, 2000);
    vec[index++] = normalize(n.relX, -1500, 1500);
    vec[index++] = normalize(n.relY, -1500, 1500);
    vec[index++] = normalize(n.relZ, -1500, 1500);
  }

  return index;
}

function normalize(value: number, min: number, max: number): number {
  if (max <= min) {
    return 0;
  }
  const t = (value - min) / (max - min);
  return Math.max(-1, Math.min(1, t * 2 - 1));
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-1, Math.min(1, value));
}

function zeroAction(): RoboticAction {
  return {
    thrustX: 0,
    thrustY: 0,
    thrustZ: 0,
    torqueX: 0,
    torqueY: 0,
    torqueZ: 0,
    headingTarget: 0,
    fireWeapon: false,
    switchTarget: false,
    requestComms: false,
    selfDestruct: false
  };
}

function quoteArg(value: string): string {
  return JSON.stringify(value);
}
