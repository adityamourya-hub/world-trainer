import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";

import { GameEngine } from "../engine/game-engine";
import DeathStarTrenchScene from "../scenes/trench-run";
import XWingInputHandler from "../input/xwing-input";
import { PhysicsStateHashProof, PhysicsStateHashProver } from "./prover";

const DEFAULT_SECRET = "truth-engien-phase2-proof-secret";
const DEFAULT_SIGNER_ID = "truth-engien.physics-authority";
const DEFAULT_CONTEXT = "trench-run-v1";

export interface TrenchReplayOptions {
  frameCount: number;
  tieCount?: number;
  seed?: number;
  signHashes?: boolean;
  manifestPath?: string;
  proofSecret?: string;
}

export interface TrenchFrameRecord extends PhysicsStateHashProof {
  stateHashHex: string;
}

export interface SignedTrenchManifest {
  version: 1;
  frameCount: number;
  tieCount: number;
  signerId: string;
  context: string;
  algorithm: string;
  frames: TrenchFrameRecord[];
}

export interface TrenchReplayResult {
  frameCount: number;
  tieCount: number;
  hashes: bigint[];
  finalHash: bigint;
  manifestPath?: string;
}

function stableStateHash(state: ReturnType<DeathStarTrenchScene["snapshotState"]>): bigint {
  const canonical = {
    frame: state.frame,
    xwing: state.xwing,
    ties: state.ties.slice().sort((a, b) => a.id - b.id),
    torpedoes: state.torpedoes.slice().sort((a, b) => a.id - b.id),
    obstacles: state.obstacles.slice().sort((a, b) => a.id - b.id)
  };

  const digest = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
  return BigInt(`0x${digest.slice(0, 16)}`);
}

function toHex(hash: bigint): string {
  return hash.toString(16).padStart(16, "0");
}

async function runTrenchPass(
  frameCount: number,
  tieCount: number,
  seed: number,
  proofSecret: string
): Promise<{ hashes: bigint[]; signedFrames: TrenchFrameRecord[] }> {
  const engine = new GameEngine({ fixedTimestepMs: 16 });
  const scene = new DeathStarTrenchScene(engine, { tieCount, seed });
  const input = new XWingInputHandler();
  const prover = new PhysicsStateHashProver(proofSecret, DEFAULT_SIGNER_ID, DEFAULT_CONTEXT);

  scene.initialize();

  const hashes: bigint[] = [];
  const signedFrames: TrenchFrameRecord[] = [];

  for (let frame = 1; frame <= frameCount; frame++) {
    scene.onTick(input.sampleFrame(), 1 / 60);
    const hash = stableStateHash(scene.snapshotState());
    hashes.push(hash);

    const proof = prover.sign(frame, hash);
    if (!prover.verify(proof)) {
      throw new Error(`Trench replay proof verification failed at frame ${frame}`);
    }

    signedFrames.push({
      ...proof,
      stateHashHex: toHex(hash)
    });
  }

  return { hashes, signedFrames };
}

export async function runDeterministicTrenchReplay(options: TrenchReplayOptions): Promise<TrenchReplayResult> {
  const frameCount = Math.max(1, options.frameCount);
  const tieCount = Math.max(1, options.tieCount ?? 5);
  const seed = options.seed ?? 42;
  const signHashes = options.signHashes ?? false;
  const proofSecret = options.proofSecret ?? process.env.TRUTH_PARITY_PROOF_SECRET ?? DEFAULT_SECRET;
  const manifestPath = options.manifestPath ?? path.resolve(process.cwd(), "artifacts", "trench-signed-snapshot.json");

  const first = await runTrenchPass(frameCount, tieCount, seed, proofSecret);
  const second = await runTrenchPass(frameCount, tieCount, seed, proofSecret);

  if (first.hashes.length !== second.hashes.length) {
    throw new Error("Trench deterministic mismatch: hash length differs");
  }

  for (let i = 0; i < first.hashes.length; i++) {
    if (first.hashes[i] !== second.hashes[i]) {
      throw new Error(`Trench deterministic mismatch at frame ${i + 1}`);
    }
  }

  if (signHashes) {
    const manifest: SignedTrenchManifest = {
      version: 1,
      frameCount,
      tieCount,
      signerId: DEFAULT_SIGNER_ID,
      context: DEFAULT_CONTEXT,
      algorithm: "hmac-sha256",
      frames: first.signedFrames
    };

    await fs.mkdir(path.dirname(manifestPath), { recursive: true });
    await fs.writeFile(manifestPath, JSON.stringify(manifest, null, 2));
  }

  return {
    frameCount,
    tieCount,
    hashes: first.hashes,
    finalHash: first.hashes[first.hashes.length - 1] ?? 0n,
    manifestPath: signHashes ? manifestPath : undefined
  };
}

export async function verifySignedTrenchManifest(manifestPath: string, proofSecret?: string): Promise<SignedTrenchManifest> {
  const raw = await fs.readFile(manifestPath, "utf8");
  const manifest = JSON.parse(raw) as SignedTrenchManifest;

  if (manifest.version !== 1) {
    throw new Error(`Unsupported trench manifest version: ${manifest.version}`);
  }

  const prover = new PhysicsStateHashProver(
    proofSecret ?? process.env.TRUTH_PARITY_PROOF_SECRET ?? DEFAULT_SECRET,
    manifest.signerId,
    manifest.context
  );

  if (manifest.frames.length !== manifest.frameCount) {
    throw new Error(`Trench manifest frame count mismatch: expected ${manifest.frameCount}, got ${manifest.frames.length}`);
  }

  for (const frame of manifest.frames) {
    const proof: PhysicsStateHashProof = {
      frame: frame.frame,
      stateHashHex: frame.stateHashHex,
      signerId: frame.signerId,
      context: frame.context,
      signature: frame.signature,
      issuedAt: frame.issuedAt
    };

    if (!prover.verify(proof)) {
      throw new Error(`Trench manifest signature mismatch at frame ${frame.frame}`);
    }
  }

  return manifest;
}
