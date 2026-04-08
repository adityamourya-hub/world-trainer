import fs from "node:fs/promises";
import path from "node:path";

import {
  runDeterministicTrenchReplay,
  verifySignedTrenchManifest,
  SignedTrenchManifest
} from "../runtime/trench-replay";

async function main(): Promise<void> {
  const manifestPath = path.resolve(process.cwd(), "artifacts", "trench-parity-signing-test.json");

  const replay = await runDeterministicTrenchReplay({
    frameCount: 360,
    tieCount: 4,
    seed: 77,
    signHashes: true,
    manifestPath
  });

  if (!replay.manifestPath) {
    throw new Error("Expected signed trench manifest path");
  }

  await verifySignedTrenchManifest(replay.manifestPath);

  const raw = await fs.readFile(replay.manifestPath, "utf8");
  const manifest = JSON.parse(raw) as SignedTrenchManifest;
  manifest.frames[0].stateHashHex = manifest.frames[0].stateHashHex === "0" ? "1" : "0";

  const tamperedPath = path.resolve(process.cwd(), "artifacts", "trench-parity-signing-test-tampered.json");
  await fs.writeFile(tamperedPath, JSON.stringify(manifest, null, 2));

  let rejectedTamper = false;
  try {
    await verifySignedTrenchManifest(tamperedPath);
  } catch {
    rejectedTamper = true;
  }

  if (!rejectedTamper) {
    throw new Error("Expected tampered trench manifest to be rejected");
  }

  console.log("✅ Trench replay deterministic parity + signing test passed");
  console.log(`Manifest: ${replay.manifestPath}`);
}

void main().catch((error: unknown) => {
  console.error("❌ Trench parity signing test failed");
  console.error(error);
  process.exitCode = 1;
});
