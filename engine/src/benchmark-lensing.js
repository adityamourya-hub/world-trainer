import { performance } from "node:perf_hooks";

import { lensingDistortion, lensingRings } from "../../shared/runtime/lensing.js";
import { checksumObject } from "../../shared/runtime/hash.js";

function runBenchmark() {
  const seed = 42;
  const torpedoCount = 24;
  const frameCount = 720;

  const start = performance.now();
  let accumulator = 0;
  const signatures = [];

  for (let frame = 0; frame < frameCount; frame += 1) {
    for (let torpedoId = 1; torpedoId <= torpedoCount; torpedoId += 1) {
      const rings = lensingRings(torpedoId, frame, seed);
      signatures.push(checksumObject(rings));
      for (let distance = 1; distance <= 30; distance += 1) {
        accumulator += lensingDistortion(torpedoId, frame, distance, seed);
      }
    }
  }

  const elapsed = performance.now() - start;
  const avgFrameMs = elapsed / frameCount;
  const signature = checksumObject({ signatures: signatures.slice(0, 120), accumulator: Math.round(accumulator * 10000) / 10000 });

  return {
    elapsed,
    avgFrameMs,
    signature,
  };
}

async function main() {
  const result = runBenchmark();
  const budgetMs = 4.0;

  console.log(`Lensing benchmark total: ${result.elapsed.toFixed(3)} ms`);
  console.log(`Lensing benchmark avg/frame: ${result.avgFrameMs.toFixed(5)} ms`);
  console.log(`Deterministic lensing signature: ${result.signature}`);

  if (result.avgFrameMs > budgetMs) {
    throw new Error(`Lensing benchmark exceeded frame budget (${result.avgFrameMs.toFixed(4)}ms > ${budgetMs}ms)`);
  }
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
