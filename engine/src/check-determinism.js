import { traceDigest } from "../../shared/runtime/trace-hash.js";
import { runSimulation } from "./sim-core.js";

function parseArgs(argv) {
  const parsed = {
    seed: 42,
    frames: 360,
    ties: 5,
  };

  for (const arg of argv) {
    if (arg.startsWith("--seed=")) parsed.seed = Number(arg.split("=")[1]) || parsed.seed;
    if (arg.startsWith("--frames=")) parsed.frames = Number(arg.split("=")[1]) || parsed.frames;
    if (arg.startsWith("--ties=")) parsed.ties = Number(arg.split("=")[1]) || parsed.ties;
  }

  parsed.seed = Math.max(1, Math.floor(parsed.seed));
  parsed.frames = Math.max(1, Math.floor(parsed.frames));
  parsed.ties = Math.max(1, Math.floor(parsed.ties));
  return parsed;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  const first = runSimulation({ seed: args.seed, frames: args.frames, tieCount: args.ties });
  const second = runSimulation({ seed: args.seed, frames: args.frames, tieCount: args.ties });

  const firstDigest = traceDigest(first);
  const secondDigest = traceDigest(second);

  if (firstDigest.chainHash !== secondDigest.chainHash) {
    throw new Error(`Determinism drift detected: ${firstDigest.chainHash} != ${secondDigest.chainHash}`);
  }

  if (firstDigest.payloadHash !== secondDigest.payloadHash) {
    throw new Error("Determinism drift detected in payload hash");
  }

  console.log("Determinism check passed");
  console.log(`Chain hash: ${firstDigest.chainHash}`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
