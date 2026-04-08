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
import { PhysicsStateHashProof, PhysicsStateHashProver } from "./prover";

const DEFAULT_FRAME_COUNT = 1000;
const DEFAULT_ENTITY_COUNT = 4;
const DEFAULT_REPLAY_SEED = 1337;
const DEFAULT_SECRET = "truth-engien-phase2-proof-secret";
const DEFAULT_SIGNER_ID = "truth-engien.physics-authority";
const DEFAULT_CONTEXT = "social-match-v1";
const REPLAY_MAGIC = 0x54525032; // TRP2

export interface ParityReplayOptions {
  frameCount?: number;
  entityCount?: number;
  compareTsGo?: boolean;
  signHashes?: boolean;
  manifestPath?: string;
  seed?: number;
  proofSecret?: string;
}

export interface ParityFrameRecord extends PhysicsStateHashProof {
  stateHashHex: string;
}

export interface SignedParityManifest {
  version: 1;
  frameCount: number;
  entityCount: number;
  signerId: string;
  context: string;
  algorithm: string;
  frames: ParityFrameRecord[];
}

export interface ParityReplayResult {
  frameCount: number;
  entityCount: number;
  hashes: bigint[];
  finalHash: bigint;
  proofCount: number;
  manifestPath?: string;
}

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

function toHex(hash: bigint): string {
  return hash.toString(16).padStart(16, "0");
}

export function buildInitialSnapshot(entityCount = DEFAULT_ENTITY_COUNT): PhysicsSnapshot {
  const config = createDefaultPhysicsConfig();
  config.dt = 1 / 60;
  config.gravityConstant = 0.05;
  config.softening = 0.05;
  config.restitution = 0.04;
  config.fractureEnergyThreshold = 8;
  config.minFractureMass = 0.2;

  const bodies: PhysicsRigidBodySnapshot[] = [
    {
      id: 1,
      mass: 1_000_000,
      radius: 40,
      position: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      inertiaTensorDiag: { x: 0, y: 0, z: 0 },
      fracturable: false,
      isStatic: true
    }
  ];

  const orbitingBodies: PhysicsRigidBodySnapshot[] = [
    {
      id: 2,
      mass: 15,
      radius: 6,
      position: { x: 1200, y: 0, z: 0 },
      velocity: { x: 0, y: circularOrbitVelocity(config.gravityConstant, 1_000_000, 1200), z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      inertiaTensorDiag: inertia(15, 6),
      fracturable: true,
      isStatic: false
    },
    {
      id: 3,
      mass: 8,
      radius: 5,
      position: { x: 1900, y: 0, z: 0 },
      velocity: { x: 0, y: circularOrbitVelocity(config.gravityConstant, 1_000_000, 1900), z: 0 },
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
      velocity: { x: -0.5, y: circularOrbitVelocity(config.gravityConstant, 1_000_000, 1200) * 0.92, z: 0 },
      angularVelocity: { x: 0, y: 0.02, z: 0 },
      inertiaTensorDiag: inertia(1.5, 2),
      fracturable: false,
      isStatic: false
    }
  ];

  bodies.push(...orbitingBodies);

  if (entityCount > bodies.length) {
    const rng = mulberry32(entityCount);
    for (let id = bodies.length + 1; id <= entityCount; id++) {
      const angle = rng() * Math.PI * 2;
      const ringIndex = id - bodies.length - 1;
      const gridX = ringIndex % 40;
      const gridY = Math.floor(ringIndex / 40);
      bodies.push({
        id,
        mass: 0,
        radius: 1.5,
        position: {
          x: 300 + gridX * 12 + Math.cos(angle) * 0.001,
          y: 300 + gridY * 12 + Math.sin(angle) * 0.001,
          z: ((id % 7) - 3) * 25
        },
        velocity: {
          x: 0,
          y: 0,
          z: 0
        },
        angularVelocity: { x: 0, y: 0, z: 0 },
        inertiaTensorDiag: { x: 0, y: 0, z: 0 },
        fracturable: false,
        isStatic: true
      });
    }
  }

  return {
    frame: 0,
    stateHash: computeRigidBodyStateHash(0, bodies),
    config,
    bodies
  };
}

export function buildReplayInputs(frameCount: number, seed: number): PhysicsInputCommand[] {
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

async function runReplay(
  frameCount: number,
  initialSnapshot: PhysicsSnapshot,
  commands: PhysicsInputCommand[],
  compareTsGo: boolean,
  proofSecret: string
): Promise<{ hashes: bigint[]; finalHash: bigint; proofCount: number; signedFrames: ParityFrameRecord[] }> {
  const tsSim = new TypeScriptPhysicsSimulation(initialSnapshot);
  const bridge = compareTsGo ? new GoPhysicsBridgeClient({ requestTimeoutMs: 60000 }) : undefined;
  const commandMap = groupByFrame(commands);
  const hashes: bigint[] = [];
  const signedFrames: ParityFrameRecord[] = [];

  const prover = new PhysicsStateHashProver(proofSecret, DEFAULT_SIGNER_ID, DEFAULT_CONTEXT);
  let proofCount = 0;

  if (bridge) {
    await bridge.start(initialSnapshot);
  }

  try {
    for (let frame = 1; frame <= frameCount; frame++) {
      const frameCommands = commandMap.get(frame) ?? [];
      for (const command of frameCommands) {
        const tsApply = tsSim.applyInput(command);
        if (bridge) {
          const goApply = await bridge.applyInput(command);

          if (goApply.appliedImpulse !== tsApply.appliedImpulse) {
            throw new Error(`applyImpulse mismatch at frame ${frame} for body ${command.bodyId}`);
          }

          if (goApply.appliedRebase !== tsApply.appliedRebase) {
            throw new Error(`applyRebase mismatch at frame ${frame} for body ${command.bodyId}`);
          }
        }
      }

      const tsSnapshot = tsSim.step(1, initialSnapshot.config.dt);
      const goSnapshot = bridge ? await bridge.step(1, initialSnapshot.config.dt) : tsSnapshot;

      if (bridge) {
        if (goSnapshot.frame !== tsSnapshot.frame) {
          throw new Error(`frame mismatch at frame ${frame}`);
        }

        if (goSnapshot.bodies.length !== tsSnapshot.bodies.length) {
          throw new Error(`body-count mismatch at frame ${frame}`);
        }

        if (goSnapshot.stateHash !== tsSnapshot.stateHash) {
          throw new Error(`state hash mismatch at frame ${frame}: ts=${toHex(tsSnapshot.stateHash)} go=${toHex(goSnapshot.stateHash)}`);
        }
      }

      const proof = prover.sign(frame, tsSnapshot.stateHash);
      if (!prover.verify(proof)) {
        throw new Error(`proof verification failed at frame ${frame}`);
      }

      const goProof = prover.sign(frame, goSnapshot.stateHash);
      if (proof.signature !== goProof.signature) {
        throw new Error(`proof signature mismatch at frame ${frame}`);
      }

      signedFrames.push({
        ...proof,
        stateHashHex: proof.stateHashHex
      });
      proofCount += 1;
      hashes.push(tsSnapshot.stateHash);
    }
  } finally {
    if (bridge) {
      await bridge.shutdown();
    }
  }

  const finalHash = hashes[hashes.length - 1] ?? 0n;
  return { hashes, finalHash, proofCount, signedFrames };
}

export async function runParityReplay(options: ParityReplayOptions): Promise<ParityReplayResult> {
  const frameCount = options.frameCount ?? DEFAULT_FRAME_COUNT;
  const entityCount = options.entityCount ?? DEFAULT_ENTITY_COUNT;
  const compareTsGo = options.compareTsGo ?? true;
  const signHashes = options.signHashes ?? false;
  const proofSecret = options.proofSecret ?? process.env.TRUTH_PARITY_PROOF_SECRET ?? DEFAULT_SECRET;
  const manifestPath = options.manifestPath ?? path.resolve(process.cwd(), "artifacts", "parity-signed-snapshot.json");

  const initialSnapshot = buildInitialSnapshot(entityCount);
  const commands = buildReplayInputs(frameCount, DEFAULT_REPLAY_SEED);
  const replayPath = path.resolve(process.cwd(), "artifacts", "replay-inputs-v1.bin");

  await fs.mkdir(path.dirname(replayPath), { recursive: true });
  await fs.writeFile(replayPath, encodeReplay(commands));

  const loadedCommands = decodeReplay(new Uint8Array(await fs.readFile(replayPath)));
  if (loadedCommands.length !== commands.length) {
    throw new Error("replay load mismatch after roundtrip");
  }

  const run = await runReplay(frameCount, initialSnapshot, loadedCommands, compareTsGo, proofSecret);
  const runRepeat = await runReplay(frameCount, initialSnapshot, loadedCommands, compareTsGo, proofSecret);

  const hashesA = run.hashes.map((hash) => hash.toString());
  const hashesB = runRepeat.hashes.map((hash) => hash.toString());
  if (hashesA.length !== hashesB.length || hashesA.some((value, index) => value !== hashesB[index])) {
    throw new Error("deterministic replay mismatch across consecutive runs");
  }

  if (run.finalHash !== runRepeat.finalHash) {
    throw new Error("final hash mismatch across deterministic replay runs");
  }

  if (signHashes) {
    const manifest: SignedParityManifest = {
      version: 1,
      frameCount,
      entityCount,
      signerId: DEFAULT_SIGNER_ID,
      context: DEFAULT_CONTEXT,
      algorithm: "hmac-sha256",
      frames: run.signedFrames
    };

    await fs.mkdir(path.dirname(manifestPath), { recursive: true });
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  }

  return {
    frameCount,
    entityCount,
    hashes: run.hashes,
    finalHash: run.finalHash,
    proofCount: run.proofCount,
    manifestPath: signHashes ? manifestPath : undefined
  };
}

export async function verifySignedParityManifest(manifestPath: string, proofSecret?: string): Promise<SignedParityManifest> {
  const raw = await fs.readFile(manifestPath, "utf8");
  const manifest = JSON.parse(raw) as SignedParityManifest;

  if (manifest.version !== 1) {
    throw new Error(`Unsupported signed parity manifest version: ${manifest.version}`);
  }

  const prover = new PhysicsStateHashProver(
    proofSecret ?? process.env.TRUTH_PARITY_PROOF_SECRET ?? DEFAULT_SECRET,
    manifest.signerId,
    manifest.context
  );

  if (manifest.frames.length !== manifest.frameCount) {
    throw new Error(`Frame count mismatch in signed parity manifest: expected ${manifest.frameCount}, got ${manifest.frames.length}`);
  }

  for (const record of manifest.frames) {
    const proof: PhysicsStateHashProof = {
      frame: record.frame,
      stateHashHex: record.stateHashHex,
      signerId: record.signerId,
      context: record.context,
      signature: record.signature,
      issuedAt: record.issuedAt
    };

    if (!prover.verify(proof)) {
      throw new Error(`signature mismatch at frame ${record.frame}`);
    }
  }

  return manifest;
}

export function formatParitySuccess(frameCount: number): string {
  return `Parity verified: ${frameCount}/${frameCount} frames identical`;
}

export function formatParityHashMessage(): string {
  return "Per-frame physics hashes match";
}
