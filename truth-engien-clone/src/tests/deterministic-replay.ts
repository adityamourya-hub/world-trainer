import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

import {
  BinaryPacketSizes,
  PhysicsInputCommand,
  PhysicsInputCommandBinaryCodec,
  PhysicsRigidBodySnapshot,
  PhysicsSnapshot
} from "../engine/binary-serializer";
import { GoPhysicsBridgeClient } from "../engine/go-physics-bridge";
import {
  computeRigidBodyStateHash,
  createDefaultPhysicsConfig,
  TypeScriptPhysicsSimulation
} from "../engine/physics-reference";
import { PhysicsStateHashProver } from "../runtime/prover";

const REPLAY_MAGIC = 0x54525032; // TRP2
const FRAME_COUNT = 720;
const REPLAY_SEED = 1337;

function mulberry32(seed: number): () => number {
  return function next(): number {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function circularOrbitVelocity(g: number, centralMass: number, orbitalRadius: number): number {
  if (orbitalRadius <= 0) {
    return 0;
  }
  return Math.sqrt(g * centralMass / orbitalRadius);
}

function inertia(mass: number, radius: number): { x: number; y: number; z: number } {
  if (mass <= 0 || radius <= 0) {
    return { x: 0, y: 0, z: 0 };
  }
  const value = 0.4 * mass * radius * radius;
  return { x: value, y: value, z: value };
}

function buildInitialSnapshot(): PhysicsSnapshot {
  const config = createDefaultPhysicsConfig();
  config.dt = 1 / 60;
  config.gravityConstant = 0.05;
  config.softening = 0.05;
  config.restitution = 0.04;
  config.fractureEnergyThreshold = 8;
  config.minFractureMass = 0.2;

  const sunMass = 1_000_000;
  const earthRadius = 1200;
  const marsRadius = 1900;
  const earthSpeed = circularOrbitVelocity(config.gravityConstant, sunMass, earthRadius);
  const marsSpeed = circularOrbitVelocity(config.gravityConstant, sunMass, marsRadius);

  const bodies: PhysicsRigidBodySnapshot[] = [
    {
      id: 1,
      mass: sunMass,
      radius: 40,
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      inertiaTensorDiag: { x: 0, y: 0, z: 0 },
      fracturable: false,
      isStatic: true
    },
    {
      id: 2,
      mass: 15,
      radius: 6,
      position: { x: earthRadius, y: 0, z: 0 },
      velocity: { x: 0, y: earthSpeed, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      inertiaTensorDiag: inertia(15, 6),
      fracturable: true,
      isStatic: false
    },
    {
      id: 3,
      mass: 8,
      radius: 5,
      position: { x: marsRadius, y: 0, z: 0 },
      velocity: { x: 0, y: marsSpeed, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      inertiaTensorDiag: inertia(8, 5),
      fracturable: true,
      isStatic: false
    },
    {
      id: 4,
      mass: 1.5,
      radius: 2,
      position: { x: 1650, y: 220, z: 0 },
      velocity: { x: -0.5, y: earthSpeed * 0.92, z: 0 },
      angularVelocity: { x: 0, y: 0.02, z: 0 },
      inertiaTensorDiag: inertia(1.5, 2),
      fracturable: false,
      isStatic: false
    }
  ];

  return {
    frame: 0,
    stateHash: computeRigidBodyStateHash(0, bodies),
    config,
    bodies
  };
}

function buildReplayInputs(frameCount: number, seed: number): PhysicsInputCommand[] {
  const rng = mulberry32(seed);
  const commands: PhysicsInputCommand[] = [];

  for (let frame = 1; frame <= frameCount; frame++) {
    if (frame % 9 === 0) {
      const impulseMagnitude = (rng() - 0.5) * 0.12;
      commands.push({
        frame,
        bodyId: 2,
        impulse: { x: impulseMagnitude * 0.05, y: impulseMagnitude, z: 0 },
        rebaseReferenceId: 2,
        rebaseThreshold: 1000,
        applyImpulse: true,
        applyRebase: false
      });
    }

    if (frame % 14 === 0) {
      const impulseMagnitude = (rng() - 0.5) * 0.09;
      commands.push({
        frame,
        bodyId: 3,
        impulse: { x: -impulseMagnitude * 0.07, y: impulseMagnitude, z: 0 },
        rebaseReferenceId: 2,
        rebaseThreshold: 1000,
        applyImpulse: true,
        applyRebase: false
      });
    }

    if (frame % 300 === 0) {
      commands.push({
        frame,
        bodyId: 2,
        impulse: { x: 0, y: 0, z: 0 },
        rebaseReferenceId: 2,
        rebaseThreshold: 1000,
        applyImpulse: false,
        applyRebase: true
      });
    }
  }

  return commands;
}

function encodeReplay(commands: PhysicsInputCommand[]): Uint8Array {
  const codec = new PhysicsInputCommandBinaryCodec();
  const packetSize = BinaryPacketSizes.physicsInput;
  const bytes = new Uint8Array(8 + commands.length * packetSize);
  const view = new DataView(bytes.buffer);

  view.setUint32(0, REPLAY_MAGIC, true);
  view.setUint32(4, commands.length, true);

  let offset = 8;
  for (const command of commands) {
    const encoded = codec.serialize(command);
    bytes.set(encoded, offset);
    offset += packetSize;
  }

  return bytes;
}

function decodeReplay(bytes: Uint8Array): PhysicsInputCommand[] {
  if (bytes.byteLength < 8) {
    throw new Error("Replay blob is too small");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== REPLAY_MAGIC) {
    throw new Error(`Invalid replay magic: ${magic.toString(16)}`);
  }

  const count = view.getUint32(4, true);
  const packetSize = BinaryPacketSizes.physicsInput;
  const expectedSize = 8 + count * packetSize;
  if (bytes.byteLength !== expectedSize) {
    throw new Error(`Invalid replay size: expected ${expectedSize}, got ${bytes.byteLength}`);
  }

  const codec = new PhysicsInputCommandBinaryCodec();
  const commands: PhysicsInputCommand[] = [];
  for (let i = 0; i < count; i++) {
    const start = 8 + i * packetSize;
    const packet = bytes.subarray(start, start + packetSize);
    commands.push(codec.deserialize(packet));
  }

  return commands;
}

function groupByFrame(commands: PhysicsInputCommand[]): Map<number, PhysicsInputCommand[]> {
  const grouped = new Map<number, PhysicsInputCommand[]>();
  for (const command of commands) {
    const list = grouped.get(command.frame);
    if (list) {
      list.push(command);
      continue;
    }
    grouped.set(command.frame, [command]);
  }
  return grouped;
}

function toHex(hash: bigint): string {
  return hash.toString(16).padStart(16, "0");
}

async function runReplay(
  frameCount: number,
  initialSnapshot: PhysicsSnapshot,
  commands: PhysicsInputCommand[]
): Promise<{ hashes: bigint[]; finalHash: bigint; proofCount: number }> {
  const tsSim = new TypeScriptPhysicsSimulation(initialSnapshot);
  const bridge = new GoPhysicsBridgeClient({ requestTimeoutMs: 60000 });
  const commandMap = groupByFrame(commands);
  const hashes: bigint[] = [];

  const secret = process.env.TRUTH_PARITY_PROOF_SECRET ?? "truth-engien-phase2-proof-secret";
  const prover = new PhysicsStateHashProver(secret, "truth-engien.physics-authority", "social-match-v1");
  let proofCount = 0;

  await bridge.start(initialSnapshot);

  try {
    for (let frame = 1; frame <= frameCount; frame++) {
      const frameCommands = commandMap.get(frame) ?? [];
      for (const command of frameCommands) {
        const tsApply = tsSim.applyInput(command);
        const goApply = await bridge.applyInput(command);

        assert.equal(
          goApply.appliedImpulse,
          tsApply.appliedImpulse,
          `applyImpulse mismatch at frame ${frame} for body ${command.bodyId}`
        );
        assert.equal(
          goApply.appliedRebase,
          tsApply.appliedRebase,
          `applyRebase mismatch at frame ${frame} for body ${command.bodyId}`
        );
      }

      const tsSnapshot = tsSim.step(1, initialSnapshot.config.dt);
      const goSnapshot = await bridge.step(1, initialSnapshot.config.dt);

      assert.equal(goSnapshot.frame, tsSnapshot.frame, `frame mismatch at frame ${frame}`);
      assert.equal(goSnapshot.bodies.length, tsSnapshot.bodies.length, `body-count mismatch at frame ${frame}`);
      assert.equal(
        goSnapshot.stateHash,
        tsSnapshot.stateHash,
        `state hash mismatch at frame ${frame}: ts=${toHex(tsSnapshot.stateHash)} go=${toHex(goSnapshot.stateHash)}`
      );

      const proof = prover.sign(frame, tsSnapshot.stateHash);
      assert.equal(prover.verify(proof), true, `proof verification failed at frame ${frame}`);

      const goProof = prover.sign(frame, goSnapshot.stateHash);
      assert.equal(proof.signature, goProof.signature, `proof signature mismatch at frame ${frame}`);
      proofCount += 1;

      hashes.push(tsSnapshot.stateHash);
    }
  } finally {
    await bridge.shutdown();
  }

  const finalHash = hashes[hashes.length - 1] ?? 0n;
  return { hashes, finalHash, proofCount };
}

async function main(): Promise<void> {
  const initialSnapshot = buildInitialSnapshot();
  const commands = buildReplayInputs(FRAME_COUNT, REPLAY_SEED);

  const replayPath = path.resolve(process.cwd(), "artifacts", "replay-inputs-v1.bin");
  await fs.mkdir(path.dirname(replayPath), { recursive: true });

  const encodedReplay = encodeReplay(commands);
  await fs.writeFile(replayPath, encodedReplay);

  const loadedReplay = new Uint8Array(await fs.readFile(replayPath));
  const loadedCommands = decodeReplay(loadedReplay);

  assert.deepEqual(loadedCommands, commands, "replay load mismatch after roundtrip");

  const runA = await runReplay(FRAME_COUNT, initialSnapshot, loadedCommands);
  const runB = await runReplay(FRAME_COUNT, initialSnapshot, loadedCommands);

  assert.deepEqual(
    runA.hashes.map((hash) => hash.toString()),
    runB.hashes.map((hash) => hash.toString()),
    "deterministic replay mismatch across consecutive runs"
  );

  assert.equal(runA.finalHash, runB.finalHash, "final hash mismatch across deterministic replay runs");

  console.log(JSON.stringify({
    replayPath,
    frames: FRAME_COUNT,
    commands: commands.length,
    finalHash: toHex(runA.finalHash),
    proofsSigned: runA.proofCount,
    deterministicParity: true
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
