import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

import { hmacSha256Hex } from "../../shared/runtime/hash.js";
import { traceDigest } from "../../shared/runtime/trace-hash.js";
import { validateBoundaryFrame } from "../../shared/runtime/validate-boundary.js";
import { validateTracePayload } from "../../shared/runtime/validate-trace.js";

async function readJson(filePath) {
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw);
}

async function main() {
  const outDir = path.resolve(process.cwd(), "engine/artifacts");
  const tracePath = path.join(outDir, "trench-trace.json");
  const boundaryPath = path.join(outDir, "boundary-frames.json");
  const manifestPath = path.join(outDir, "trench-trace.manifest.json");

  const tracePayload = await readJson(tracePath);
  const manifest = await readJson(manifestPath);

  let boundaryPayload = null;
  try {
    boundaryPayload = await readJson(boundaryPath);
  } catch {
    boundaryPayload = null;
  }

  const traceValidation = validateTracePayload(tracePayload);
  if (!traceValidation.valid) {
    throw new Error(`Trace schema validation failed: ${traceValidation.errors.join("; ")}`);
  }

  if (boundaryPayload) {
    if (!Array.isArray(boundaryPayload.frames)) {
      throw new Error("Boundary payload missing frames array");
    }

    for (const [index, frame] of boundaryPayload.frames.entries()) {
      const validation = validateBoundaryFrame(frame);
      if (!validation.valid) {
        throw new Error(`Boundary frame ${index} failed validation: ${validation.errors.join("; ")}`);
      }
    }
  }

  const digest = traceDigest(tracePayload);
  const usingIncrementalChain = tracePayload.checksumMode === "sha256-chain-v1";
  let chainHashMatch = false;
  if (usingIncrementalChain) {
    let rolling = "";
    for (const frame of tracePayload.trace) {
      if (typeof frame.frameChecksum !== "string" || !frame.frameChecksum) {
        throw new Error("Trace frame missing frameChecksum for sha256-chain-v1 mode");
      }
      rolling = crypto.createHash("sha256").update(`${rolling}:${frame.frameChecksum}`, "utf8").digest("hex");
    }
    chainHashMatch = manifest.chainHash === rolling;
  } else {
    chainHashMatch = manifest.chainHash === digest.chainHash;
  }

  if (!chainHashMatch) {
    throw new Error("Manifest chain hash does not match computed trace chain");
  }

  const payloadHashMatch = usingIncrementalChain
    ? typeof manifest.payloadHash === "string" && manifest.payloadHash.length > 0
    : manifest.payloadHash === digest.payloadHash;

  if (!payloadHashMatch) {
    throw new Error("Manifest payload hash does not match computed trace payload hash");
  }

  const signingInput = `${manifest.version}:${manifest.seed}:${manifest.frameCount}:${manifest.chainHash}:${manifest.payloadHash}`;
  const signatureAlgorithm = manifest.signatureAlgorithm || "hmac-sha256";
  if (signatureAlgorithm === "hmac-sha256") {
    const signingSecret = process.env.REND_SIGNING_SECRET || "rend-local-dev-secret";
    const expectedSignature = hmacSha256Hex(signingInput, signingSecret);
    if (manifest.signature !== expectedSignature) {
      throw new Error("Manifest signature verification failed (hmac-sha256)");
    }
  } else if (signatureAlgorithm === "ed25519") {
    if (!manifest.publicKey || !manifest.signature) {
      throw new Error("Manifest missing publicKey/signature for ed25519 verification");
    }
    const publicKey = Buffer.from(manifest.publicKey, "hex");
    const signature = Buffer.from(manifest.signature, "hex");
    const isValid = crypto.verify(null, Buffer.from(signingInput, "utf8"), publicKey, signature);
    if (!isValid) {
      throw new Error("Manifest signature verification failed (ed25519)");
    }
  } else if (signatureAlgorithm !== "none") {
    throw new Error(`Unsupported signature algorithm: ${signatureAlgorithm}`);
  }

  if (manifest.frameCount !== tracePayload.frames) {
    throw new Error("Manifest frameCount does not match trace payload");
  }

  console.log("Artifacts validated successfully");
  console.log(`Trace hash chain: ${digest.chainHash}`);
  console.log(`Boundary frames: ${boundaryPayload?.frames?.length ?? 0}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
