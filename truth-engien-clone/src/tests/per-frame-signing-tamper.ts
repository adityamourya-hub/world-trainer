import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";

import {
  runParityReplay,
  verifySignedParityManifest
} from "../runtime/parity-runner";

async function main(): Promise<void> {
  const manifestPath = path.resolve(process.cwd(), "artifacts", "tamper-test-signed-snapshot.json");
  await runParityReplay({
    frameCount: 64,
    compareTsGo: true,
    signHashes: true,
    manifestPath,
    entityCount: 4
  });

  await verifySignedParityManifest(manifestPath);

  const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8")) as { frames: Array<{ stateHashHex: string }> };
  assert.ok(manifest.frames.length > 0, "signed snapshot manifest is empty");
  manifest.frames[0]!.stateHashHex = manifest.frames[0]!.stateHashHex === "0000000000000000" ? "0000000000000001" : "0000000000000000";

  const tamperedPath = path.resolve(process.cwd(), "artifacts", "tampered-signed-snapshot.json");
  await fs.writeFile(tamperedPath, JSON.stringify(manifest, null, 2));

  await assert.rejects(
    verifySignedParityManifest(tamperedPath),
    /signature mismatch/i,
    "tampered manifest should be rejected"
  );

  console.log(JSON.stringify({
    manifestPath,
    tamperedPath,
    rejectedTamper: true
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
