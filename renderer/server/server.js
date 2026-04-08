import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import { hmacSha256Hex } from "../../shared/runtime/hash.js";
import { traceDigest } from "../../shared/runtime/trace-hash.js";
import { validateTracePayload } from "../../shared/runtime/validate-trace.js";

const PORT = Number(process.env.PORT || 4180);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const workspaceRoot = path.resolve(__dirname, "../..");
const gameRepoRoot = path.resolve(workspaceRoot, "../game.testing/truth-engien-clone");
const appRoot = path.resolve(workspaceRoot, "renderer/app");
const tracePath = path.resolve(workspaceRoot, "engine/artifacts/trench-trace.json");
const manifestPath = path.resolve(workspaceRoot, "engine/artifacts/trench-trace.manifest.json");
const swarmCommanderStatePath = path.resolve(gameRepoRoot, "artifacts/foundry-demo/latest/SwarmCommanderState.json");
let queuedCommanderCommand = null;

function contentTypeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".js") return "text/javascript; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  return "application/octet-stream";
}

function resolveAppAsset(urlPath) {
  const cleaned = urlPath === "/" ? "/index.html" : urlPath;
  const target = cleaned.startsWith("/shared/")
    ? path.resolve(workspaceRoot, cleaned.slice(1))
    : path.resolve(appRoot, cleaned.slice(1));

  const allowed = target.startsWith(appRoot) || target.startsWith(path.resolve(workspaceRoot, "shared"));
  return allowed ? target : null;
}

async function readJson(filePath) {
  const raw = await fs.readFile(filePath, "utf8");
  return JSON.parse(raw);
}

async function readRequestBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readLatestSwarmCommanderState() {
  return readJson(swarmCommanderStatePath);
}

async function verifyReplayArtifacts() {
  let tracePayload;
  let manifest;

  try {
    const commanderState = await readLatestSwarmCommanderState();
    const commanderTracePath = path.resolve(gameRepoRoot, commanderState.tracePath);
    const commanderManifestPath = path.resolve(gameRepoRoot, commanderState.manifestPath);
    [tracePayload, manifest] = await Promise.all([
      readJson(commanderTracePath),
      readJson(commanderManifestPath),
    ]);
  } catch {
    [tracePayload, manifest] = await Promise.all([
      readJson(tracePath),
      readJson(manifestPath),
    ]);
  }

  const traceValidation = validateTracePayload(tracePayload);
  if (!traceValidation.valid) {
    return {
      verified: false,
      reason: `Trace schema validation failed: ${traceValidation.errors.join("; ")}`,
    };
  }

  const digest = traceDigest(tracePayload);
  const signingInput = `${manifest.version}:${manifest.seed}:${manifest.frameCount}:${manifest.chainHash}:${manifest.payloadHash}`;
  const usingIncrementalChain = tracePayload.checksumMode === "sha256-chain-v1";
  let expectedChainHash = digest.chainHash;
  if (usingIncrementalChain) {
    let rolling = "";
    for (const frame of tracePayload.trace) {
      if (typeof frame.frameChecksum !== "string" || !frame.frameChecksum) {
        return {
          verified: false,
          reason: "Trace frame missing frameChecksum for sha256-chain-v1 mode",
        };
      }
      rolling = crypto.createHash("sha256").update(`${rolling}:${frame.frameChecksum}`, "utf8").digest("hex");
    }
    expectedChainHash = rolling;
  }

  const signatureAlgorithm = manifest.signatureAlgorithm || "hmac-sha256";
  let signatureMatch = true;
  if (signatureAlgorithm === "hmac-sha256") {
    const signingSecret = process.env.REND_SIGNING_SECRET || "rend-local-dev-secret";
    const expectedSignature = hmacSha256Hex(signingInput, signingSecret);
    signatureMatch = manifest.signature === expectedSignature;
  } else if (signatureAlgorithm === "ed25519") {
    if (!manifest.publicKey || !manifest.signature) {
      signatureMatch = false;
    } else {
      const publicKey = Buffer.from(manifest.publicKey, "hex");
      const signature = Buffer.from(manifest.signature, "hex");
      signatureMatch = crypto.verify(null, Buffer.from(signingInput, "utf8"), publicKey, signature);
    }
  } else if (signatureAlgorithm === "none") {
    signatureMatch = true;
  } else {
    signatureMatch = false;
  }

  const checks = {
    chainHashMatch: manifest.chainHash === expectedChainHash,
    payloadHashMatch: usingIncrementalChain
      ? typeof manifest.payloadHash === "string" && manifest.payloadHash.length > 0
      : manifest.payloadHash === digest.payloadHash,
    frameCountMatch: manifest.frameCount === tracePayload.frames,
    signatureMatch,
    parityMatch: manifest.parityStatus === "MATCH",
  };

  const verified = Object.values(checks).every(Boolean);
  return {
    verified,
    checks,
    seed: manifest.seed,
    chainHash: manifest.chainHash,
    frameCount: manifest.frameCount,
    signatureAlgorithm: manifest.signatureAlgorithm,
    parityStatus: manifest.parityStatus,
    generatedAt: manifest.generatedAt,
    reason: verified ? "Replay verification passed" : "Replay verification failed",
  };
}

const server = http.createServer(async (req, res) => {
  const rawUrl = req.url || "/";

  if (rawUrl === "/api/commander-command") {
    if ((req.method || "GET").toUpperCase() === "POST") {
      try {
        const body = await readRequestBody(req);
        const payload = body.length > 0 ? JSON.parse(body) : {};
        queuedCommanderCommand = typeof payload.command === "string" && payload.command.trim().length > 0
          ? payload.command.trim()
          : null;
        res.writeHead(204, { "cache-control": "no-store" });
        res.end();
      } catch (error) {
        res.writeHead(400, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false, reason: error.message || "Invalid command payload" }));
      }
      return;
    }

    const command = queuedCommanderCommand;
    queuedCommanderCommand = null;
    res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
    res.end(JSON.stringify({ command }, null, 2));
    return;
  }

  if (rawUrl === "/data/trench-trace.json") {
    try {
      const json = await fs.readFile(tracePath);
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(json);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Trace not found. Run: npm run trace:emit");
    }
    return;
  }

  if (rawUrl === "/data/trench-trace.manifest.json") {
    try {
      const json = await fs.readFile(manifestPath);
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(json);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Manifest not found. Run: npm run trace:emit");
    }
    return;
  }

  if (rawUrl === "/api/verify-replay") {
    try {
      const verification = await verifyReplayArtifacts();
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(`${JSON.stringify(verification, null, 2)}\n`);
    } catch (error) {
      res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ verified: false, reason: error.message || "Unknown verification error" }));
    }
    return;
  }

  if (rawUrl === "/data/swarm-commander-state.json") {
    try {
      const json = await fs.readFile(swarmCommanderStatePath);
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(json);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Swarm Commander state not found. Run: npm run game:swarm-commander");
    }
    return;
  }

  if (rawUrl === "/data/swarm-commander-trace.json") {
    try {
      const state = await readLatestSwarmCommanderState();
      const traceFilePath = path.resolve(gameRepoRoot, state.tracePath);
      const json = await fs.readFile(traceFilePath);
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(json);
    } catch {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Swarm Commander trace not found. Run: npm run game:swarm-commander");
    }
    return;
  }

  if (rawUrl === "/data/latest-trace.json") {
    try {
      const state = await readLatestSwarmCommanderState();
      const traceFilePath = path.resolve(gameRepoRoot, state.tracePath);
      const json = await fs.readFile(traceFilePath);
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(json);
    } catch {
      try {
        const json = await fs.readFile(tracePath);
        res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        res.end(json);
      } catch {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
        res.end("No trace available. Run: npm run game:swarm-commander or npm run trace:emit");
      }
    }
    return;
  }

  const filePath = resolveAppAsset(rawUrl);
  if (!filePath) {
    res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
    res.end("Forbidden");
    return;
  }

  try {
    const body = await fs.readFile(filePath);
    res.writeHead(200, {
      "content-type": contentTypeFor(filePath),
      "cache-control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
});

server.listen(PORT, () => {
  console.log(`Renderer server listening on http://localhost:${PORT}`);
  console.log(`Replay trace source: ${tracePath}`);
  console.log(`Replay manifest source: ${manifestPath}`);
});
