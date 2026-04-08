import assert from "node:assert/strict";

import { GameDomain, ShipState } from "../runtime/kernel";
import { GameEngine } from "../engine/game-engine";
import {
  COMPONENT_COLLIDER,
  COMPONENT_SHIP_STATE,
  COMPONENT_TRANSFORM,
  CollisionPair,
  TransformComponent,
  Vec3
} from "../engine/types";

type BallBody = {
  entityId: number;
  userId: string;
  domain: GameDomain;
  position: Vec3;
  velocity: Vec3;
  halfExtents: Vec3;
  isStatic: boolean;
};

type CollisionSummary = {
  frame: number;
  pairs: string[];
};

type TrialSummary = {
  frameCount: number;
  ballCount: number;
  assetKeys: string[];
  assetLoadedCount: number;
  assetQueuedCount: number;
  relayPublishCount: number;
  physicsUpdatedCount: number;
  renderPresentedCount: number;
  collisionEvents: {
    enter: number;
    stay: number;
    exit: number;
  };
  jobResults: number[];
  collisionFrames: CollisionSummary[];
  finalStateHash: string;
  finalWorldStateCount: number;
  maxPenetration: number;
};

const BOX = {
  minX: -5,
  maxX: 5,
  minY: 0,
  maxY: 10,
  minZ: -5,
  maxZ: 5
};

const BALL_RADIUS = 0.25;
const BALL_COUNT = 50;
const FRAME_COUNT = 8;
const SUBSTEPS = 4;
const TICK_MS = 16;
const SUBSTEP_DT = TICK_MS / 1000 / SUBSTEPS;
const GRAVITY = -9.81;

const DOMAIN_CYCLE = [
  GameDomain.STAR_HARVESTING,
  GameDomain.ASTEROID_MINING,
  GameDomain.ORBITAL_REFINERY,
  GameDomain.LIFE_SUPPORT,
  GameDomain.AI_NAVIGATION
] as const;

async function main(): Promise<void> {
  const first = await runTrial();
  const second = await runTrial();

  assert.deepEqual(second, first, "deterministic full-engine loop mismatch across repeated runs");

  console.log(JSON.stringify({
    frameCount: first.frameCount,
    balls: first.ballCount,
    relayPublishes: first.relayPublishCount,
    collisionEvents: first.collisionEvents,
    maxPenetration: first.maxPenetration,
    finalStateHash: first.finalStateHash,
    deterministicParity: true
  }, null, 2));
}

async function runTrial(): Promise<TrialSummary> {
  const engine = new GameEngine({
    fixedTimestepMs: TICK_MS,
    maxCatchUpSteps: 1,
    workerConcurrency: 4,
    assetLoadConcurrency: 2,
    inputRateLimitMs: 0,
    physicsProofSecret: "truth-engien-phase2-proof-secret"
  });

  const eventCounts = {
    assetsQueued: 0,
    assetsLoading: 0,
    assetsLoaded: 0,
    collisionEnter: 0,
    collisionStay: 0,
    collisionExit: 0,
    physicsUpdated: 0,
    renderPresented: 0
  };

  engine.events.on("assets.queued", () => { eventCounts.assetsQueued += 1; });
  engine.events.on("assets.loading", () => { eventCounts.assetsLoading += 1; });
  engine.events.on("assets.loaded", () => { eventCounts.assetsLoaded += 1; });
  engine.events.on("collision.enter", () => { eventCounts.collisionEnter += 1; });
  engine.events.on("collision.stay", () => { eventCounts.collisionStay += 1; });
  engine.events.on("collision.exit", () => { eventCounts.collisionExit += 1; });
  engine.events.on("physics.updated", () => { eventCounts.physicsUpdated += 1; });
  engine.events.on("render.presented", () => { eventCounts.renderPresented += 1; });

  const assetKeys = [
    "asset-bundle:materials",
    "asset-bundle:geometry"
  ];

  const assetLoads = assetKeys.map((key, index) =>
    engine.assets.enqueue(key, async () => ({
      key,
      version: index + 1,
      contents: key === assetKeys[0]
        ? { albedo: [0.2, 0.5, 0.8], roughness: 0.18 }
        : { mesh: "box", lod: [0, 1, 2] }
    }))
  );

  const bodies = createBodies(engine);
  const pathfindingJobs = scheduleJobs(engine, bodies);

  const collisionFrames: CollisionSummary[] = [];
  let maxPenetration = 0;

  for (let frame = 1; frame <= FRAME_COUNT; frame++) {
    const frameNowMs = 1_000 + frame * 33;

    for (const body of bodies) {
      engine.enqueueUserInput(body.userId, {
        throttle: 0.35 + ((body.entityId % 7) * 0.08),
        pitch: ((frame + body.entityId) % 3 - 1) * 0.05,
        yaw: ((body.entityId % 5) - 2) * 0.04,
        roll: ((frame + body.entityId) % 4 - 1.5) * 0.03,
        domain: body.domain
      }, frameNowMs);
    }

    advancePhysics(bodies);
    syncBodiesToEngine(engine, bodies);

    const framePenetration = measurePenetration(bodies);
    maxPenetration = Math.max(maxPenetration, framePenetration);

    await engine.runDeterministicFrames(1);

    const snapshot = engine.getSnapshot();
    const actualPairs = sortPairs(snapshot?.collisions ?? []);
    collisionFrames.push({ frame, pairs: actualPairs });
  }

  const assetResults = await Promise.all(assetLoads);
  const jobResults = await pathfindingJobs;

  const snapshot = engine.getSnapshot();
  const finalStateHash = snapshot ? summarizeWorldState(snapshot.worldStates) : "empty";

  assert.equal(eventCounts.assetsQueued, assetKeys.length, "asset queued count mismatch");
  assert.equal(eventCounts.assetsLoading, assetKeys.length, "asset loading count mismatch");
  assert.equal(eventCounts.assetsLoaded, assetKeys.length, "asset loaded count mismatch");
  assert.equal(engine.assets.stats().loaded, assetKeys.length, "asset pipeline loaded count mismatch");
  assert.equal(engine.assets.stats().queued, 0, "asset pipeline queue should be empty");
  assert.equal(engine.assets.stats().loading, 0, "asset pipeline should be idle");

  assert.equal(engine.getRelayPublishCount(), BALL_COUNT * FRAME_COUNT, "relay publish count mismatch");
  assert.equal(eventCounts.physicsUpdated, BALL_COUNT * FRAME_COUNT, "physics updated event count mismatch");
  assert.equal(eventCounts.renderPresented, FRAME_COUNT, "render count mismatch");
  assert.equal(maxPenetration <= 1e-9, true, `tunneling/penetration exceeded tolerance: ${maxPenetration}`);
  assert.equal(snapshot?.worldStates.size ?? 0, BALL_COUNT, "world state count mismatch");
  assert.equal(collisionFrames.some((entry) => entry.pairs.length > 0), true, "expected at least one collision frame");

  assert.equal(assetResults.length, assetKeys.length, "asset load result count mismatch");
  assert.equal(jobResults.length, 3, "job result count mismatch");

  return {
    frameCount: FRAME_COUNT,
    ballCount: BALL_COUNT,
    assetKeys,
    assetLoadedCount: eventCounts.assetsLoaded,
    assetQueuedCount: eventCounts.assetsQueued,
    relayPublishCount: engine.getRelayPublishCount(),
    physicsUpdatedCount: eventCounts.physicsUpdated,
    renderPresentedCount: eventCounts.renderPresented,
    collisionEvents: {
      enter: eventCounts.collisionEnter,
      stay: eventCounts.collisionStay,
      exit: eventCounts.collisionExit
    },
    jobResults,
    collisionFrames,
    finalStateHash,
    finalWorldStateCount: snapshot?.worldStates.size ?? 0,
    maxPenetration: Number(maxPenetration.toFixed(12))
  };
}

function createBodies(engine: GameEngine): BallBody[] {
  const bodies: BallBody[] = [];
  const columns = 5;
  const rows = 5;
  const layers = 2;
  const spacingX = 0.45;
  const spacingY = 0.45;
  const spacingZ = 0.45;

  let index = 0;
  for (let layer = 0; layer < layers; layer++) {
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const entityId = engine.createUserEntity({
          userId: `user-${index + 1}`,
          wallet: `wallet-${index + 1}`,
          deviceId: `device-${index + 1}`,
          role: "player"
        });

        const domain = DOMAIN_CYCLE[index % DOMAIN_CYCLE.length];
        const x = -0.9 + column * spacingX;
        const y = 1.0 + row * spacingY + layer * 0.18;
        const z = -0.45 + layer * spacingZ + (row % 2 === 0 ? 0.08 : -0.08);
        const velocity: Vec3 = {
          x: 0.18 * ((index % 3) - 1),
          y: -0.08 * layer,
          z: 0.12 * (((index + 1) % 4) - 1.5)
        };

        const body: BallBody = {
          entityId,
          userId: `user-${index + 1}`,
          domain,
          position: { x, y, z },
          velocity,
          halfExtents: { x: BALL_RADIUS, y: BALL_RADIUS, z: BALL_RADIUS },
          isStatic: false
        };

        engine.entities.setComponent(entityId, COMPONENT_TRANSFORM, {
          position: { ...body.position },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 }
        } satisfies TransformComponent);

        engine.entities.setComponent(entityId, COMPONENT_COLLIDER, {
          halfExtents: { ...body.halfExtents },
          isTrigger: false
        });

        engine.entities.setComponent(entityId, COMPONENT_SHIP_STATE, {
          domain,
          primaryValue: 0,
          secondaryValue: 0,
          thermalState: 0,
          stabilityIndex: 1,
          timestamp: 0
        });

        bodies.push(body);
        index += 1;
      }
    }
  }

  return bodies;
}

function scheduleJobs(engine: GameEngine, bodies: BallBody[]): Promise<number[]> {
  const anchors = [0, Math.floor(bodies.length / 2), bodies.length - 1];
  return engine.jobs.dispatchBatch(anchors.map((index) => async () => {
    const body = bodies[index];
    if (!body) {
      return 0;
    }

    const target = { x: 0, y: 5, z: 0 };
    const dx = body.position.x - target.x;
    const dy = body.position.y - target.y;
    const dz = body.position.z - target.z;
    return Number(Math.sqrt(dx * dx + dy * dy + dz * dz).toFixed(6));
  }));
}

function advancePhysics(bodies: BallBody[]): void {
  for (let substep = 0; substep < SUBSTEPS; substep++) {
    for (const body of bodies) {
      body.velocity.y += GRAVITY * SUBSTEP_DT;
      body.position.x += body.velocity.x * SUBSTEP_DT;
      body.position.y += body.velocity.y * SUBSTEP_DT;
      body.position.z += body.velocity.z * SUBSTEP_DT;
      resolveWalls(body);
    }

    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        resolvePair(bodies[i], bodies[j]);
      }
    }
  }
}

function resolveWalls(body: BallBody): void {
  const minX = BOX.minX + BALL_RADIUS;
  const maxX = BOX.maxX - BALL_RADIUS;
  const minY = BOX.minY + BALL_RADIUS;
  const maxY = BOX.maxY - BALL_RADIUS;
  const minZ = BOX.minZ + BALL_RADIUS;
  const maxZ = BOX.maxZ - BALL_RADIUS;

  if (body.position.x < minX) {
    body.position.x = minX;
    body.velocity.x = Math.abs(body.velocity.x) * 0.88;
  } else if (body.position.x > maxX) {
    body.position.x = maxX;
    body.velocity.x = -Math.abs(body.velocity.x) * 0.88;
  }

  if (body.position.y < minY) {
    body.position.y = minY;
    body.velocity.y = Math.abs(body.velocity.y) * 0.84;
  } else if (body.position.y > maxY) {
    body.position.y = maxY;
    body.velocity.y = -Math.abs(body.velocity.y) * 0.84;
  }

  if (body.position.z < minZ) {
    body.position.z = minZ;
    body.velocity.z = Math.abs(body.velocity.z) * 0.88;
  } else if (body.position.z > maxZ) {
    body.position.z = maxZ;
    body.velocity.z = -Math.abs(body.velocity.z) * 0.88;
  }
}

function resolvePair(a: BallBody, b: BallBody): void {
  const overlapX = BALL_RADIUS * 2 - Math.abs(a.position.x - b.position.x);
  const overlapY = BALL_RADIUS * 2 - Math.abs(a.position.y - b.position.y);
  const overlapZ = BALL_RADIUS * 2 - Math.abs(a.position.z - b.position.z);

  if (overlapX <= 0 || overlapY <= 0 || overlapZ <= 0) {
    return;
  }

  const axis = smallestAxis(overlapX, overlapY, overlapZ);
  const sign = axis === "x"
    ? Math.sign(a.position.x - b.position.x) || 1
    : axis === "y"
      ? Math.sign(a.position.y - b.position.y) || 1
      : Math.sign(a.position.z - b.position.z) || 1;

  if (axis === "x") {
    const correction = overlapX / 2;
    a.position.x += correction * sign;
    b.position.x -= correction * sign;
    const relative = a.velocity.x - b.velocity.x;
    if (relative * sign < 0) {
      const swap = a.velocity.x;
      a.velocity.x = b.velocity.x * 0.88;
      b.velocity.x = swap * 0.88;
    }
  } else if (axis === "y") {
    const correction = overlapY / 2;
    a.position.y += correction * sign;
    b.position.y -= correction * sign;
    const relative = a.velocity.y - b.velocity.y;
    if (relative * sign < 0) {
      const swap = a.velocity.y;
      a.velocity.y = b.velocity.y * 0.84;
      b.velocity.y = swap * 0.84;
    }
  } else {
    const correction = overlapZ / 2;
    a.position.z += correction * sign;
    b.position.z -= correction * sign;
    const relative = a.velocity.z - b.velocity.z;
    if (relative * sign < 0) {
      const swap = a.velocity.z;
      a.velocity.z = b.velocity.z * 0.88;
      b.velocity.z = swap * 0.88;
    }
  }
}

function smallestAxis(x: number, y: number, z: number): "x" | "y" | "z" {
  if (x <= y && x <= z) {
    return "x";
  }
  if (y <= z) {
    return "y";
  }
  return "z";
}

function detectPairs(bodies: BallBody[]): string[] {
  const pairs: string[] = [];
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      if (!a || !b) {
        continue;
      }

      if (overlaps(a, b)) {
        pairs.push(pairKey(a.entityId, b.entityId));
      }
    }
  }

  return pairs.sort();
}

function overlaps(a: BallBody, b: BallBody): boolean {
  return (
    Math.abs(a.position.x - b.position.x) <= BALL_RADIUS * 2 &&
    Math.abs(a.position.y - b.position.y) <= BALL_RADIUS * 2 &&
    Math.abs(a.position.z - b.position.z) <= BALL_RADIUS * 2
  );
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function sortPairs(collisions: readonly CollisionPair[]): string[] {
  return collisions.map((collision) => pairKey(collision.a, collision.b)).sort();
}

function syncBodiesToEngine(engine: GameEngine, bodies: BallBody[]): void {
  for (const body of bodies) {
    const transform = engine.entities.getComponent<TransformComponent>(body.entityId, COMPONENT_TRANSFORM);
    if (!transform) {
      continue;
    }
    transform.position = { ...body.position };
  }
}

function measurePenetration(bodies: BallBody[]): number {
  let maxPenetration = 0;
  for (const body of bodies) {
    const wallPenetration = Math.max(
      BOX.minX + BALL_RADIUS - body.position.x,
      body.position.x - (BOX.maxX - BALL_RADIUS),
      BOX.minY + BALL_RADIUS - body.position.y,
      body.position.y - (BOX.maxY - BALL_RADIUS),
      BOX.minZ + BALL_RADIUS - body.position.z,
      body.position.z - (BOX.maxZ - BALL_RADIUS),
      0
    );
    maxPenetration = Math.max(maxPenetration, wallPenetration);
  }

  return maxPenetration;
}

function summarizeWorldState(states: ReadonlyMap<number, ShipState>): string {
  const entries = Array.from(states.entries()).sort(([a], [b]) => a - b);
  return entries
    .map(([entityId, state]) => [
      entityId,
      state.domain,
      state.primaryValue.toFixed(6),
      state.secondaryValue.toFixed(6),
      state.thermalState.toFixed(6),
      state.stabilityIndex.toFixed(6),
      (state.energeticIntensity ?? 0).toFixed(6)
    ].join(":"))
    .join("|");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});