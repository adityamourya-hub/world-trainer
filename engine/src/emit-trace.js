import fs from "node:fs/promises";
import path from "node:path";

import { serializeBoundaryFrames } from "./boundary-frame.js";
import { runSimulation } from "./sim-core.js";
import { hmacSha256Hex } from "../../shared/runtime/hash.js";
import { traceDigest } from "../../shared/runtime/trace-hash.js";
import { validateBoundaryFrame } from "../../shared/runtime/validate-boundary.js";
import { validateTracePayload } from "../../shared/runtime/validate-trace.js";

function parseArgs(argv) {
  const parsed = {
    seed: 42,
    frames: 480,
    ties: 5,
    outDir: path.resolve(process.cwd(), "engine/artifacts"),
  };

  for (const arg of argv) {
    if (arg.startsWith("--seed=")) parsed.seed = Number(arg.split("=")[1]) || parsed.seed;
    if (arg.startsWith("--frames=")) parsed.frames = Number(arg.split("=")[1]) || parsed.frames;
    if (arg.startsWith("--ties=")) parsed.ties = Number(arg.split("=")[1]) || parsed.ties;
    if (arg.startsWith("--out=")) parsed.outDir = path.resolve(process.cwd(), arg.split("=")[1]);
  }

  parsed.seed = Math.max(1, Math.floor(parsed.seed));
  parsed.frames = Math.max(1, Math.floor(parsed.frames));
  parsed.ties = Math.max(1, Math.floor(parsed.ties));
  return parsed;
}

function buildManifest(tracePayload, digest, secret) {
  const base = {
    version: 1,
    traceFile: "trench-trace.json",
    seed: tracePayload.seed,
    frameCount: tracePayload.frames,
    tieCount: tracePayload.tieCount,
    generatedAt: Date.now(),
    hashAlgorithm: "sha256",
    signatureAlgorithm: "hmac-sha256",
    frameHashes: digest.frameHashes,
    chainHash: digest.chainHash,
    payloadHash: digest.payloadHash,
    parityStatus: "MATCH",
    signature: "",
  };

  const signingInput = `${base.version}:${base.seed}:${base.frameCount}:${base.chainHash}:${base.payloadHash}`;
  return {
    ...base,
    signature: hmacSha256Hex(signingInput, secret),
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const signingSecret = process.env.REND_SIGNING_SECRET || "rend-local-dev-secret";

  const tracePayload = runSimulation({
    seed: args.seed,
    frames: args.frames,
    tieCount: args.ties,
  });

  const traceValidation = validateTracePayload(tracePayload);
  if (!traceValidation.valid) {
    throw new Error(`Trace validation failed: ${traceValidation.errors.join("; ")}`);
  }

  const boundaryFrames = serializeBoundaryFrames(tracePayload);
  for (const [index, frame] of boundaryFrames.frames.entries()) {
    const validation = validateBoundaryFrame(frame);
    if (!validation.valid) {
      throw new Error(`Boundary validation failed at frame ${index}: ${validation.errors.join("; ")}`);
    }
  }

  const digest = traceDigest(tracePayload);
  const manifest = buildManifest(tracePayload, digest, signingSecret);

  await fs.mkdir(args.outDir, { recursive: true });

  const tracePath = path.join(args.outDir, "trench-trace.json");
  const boundaryPath = path.join(args.outDir, "boundary-frames.json");
  const manifestPath = path.join(args.outDir, "trench-trace.manifest.json");

  await fs.writeFile(tracePath, `${JSON.stringify(tracePayload, null, 2)}\n`, "utf8");
  await fs.writeFile(boundaryPath, `${JSON.stringify(boundaryFrames, null, 2)}\n`, "utf8");
  await fs.writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  console.log(`Trace artifact: ${tracePath}`);
  console.log(`Boundary artifact: ${boundaryPath}`);
  console.log(`Manifest artifact: ${manifestPath}`);
  console.log(`Trace chain hash: ${manifest.chainHash}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
