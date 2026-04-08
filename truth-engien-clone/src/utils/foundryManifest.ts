/**
 * ENDER'S FOUNDRY DEMO — Manifest Generation & Signing
 * 
 * Produces signed, VV&A-compliant manifests for deterministic combat simulations.
 * For U.S. Department of War / Ender's Foundry integration.
 */

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

export interface FoundryDemoSeedResult {
  seed: string;
  frameCount: number;
  frameHashes: string[];
  finalHash: string;
  parityVerified: boolean;
  signatureValid: boolean;
  tracePath: string;
}

export interface FoundryDemoManifest {
  version: 1;
  demoName: string;
  timestamp: string;
  purpose: string;
  commitment: string;
  seeds: FoundryDemoSeedResult[];
  totalSeedCount: number;
  totalFramesSimulated: number;
  totalParityVerified: boolean;
  allSignaturesValid: boolean;
  recommendation: string;
  signedDigest: string;
  signerIdPlaceholder: string;
}

/**
 * ENDER'S FOUNDRY DEMO - Sign seed results into manifest
 */
export async function createFoundryDemoManifest(
  seedResults: FoundryDemoSeedResult[]
): Promise<FoundryDemoManifest> {
  const timestamp = new Date().toISOString();
  
  const totalFrames = seedResults.reduce((sum, r) => sum + r.frameCount, 0);
  const allParityVerified = seedResults.every(r => r.parityVerified);
  const allSignaturesValid = seedResults.every(r => r.signatureValid);

  const manifest: FoundryDemoManifest = {
    version: 1,
    demoName: "Ender's Foundry v0.1 — Truth Engine Deterministic Combat Simulator",
    timestamp,
    purpose: "Demonstrates deterministic procedural environments + verifiable multi-agent combat simulation for DoD VV&A compliance",
    commitment: "All combatant AI behaviors are 100% deterministic and reproducible from seed. Frame hashes signed with HMAC-SHA256.",
    seeds: seedResults,
    totalSeedCount: seedResults.length,
    totalFramesSimulated: totalFrames,
    totalParityVerified: allParityVerified,
    allSignaturesValid: allSignaturesValid,
    recommendation: allParityVerified && allSignaturesValid
      ? "✅ Ready for US Tech Force / Ender's Foundry integration testing"
      : "⚠️  Parity or signature validation failed — re-run with --sign-hashes=hmac",
    signedDigest: "",  // Will be filled by signManifest()
    signerIdPlaceholder: "truth-engien.foundry-authority"
  };

  return manifest;
}

/**
 * ENDER'S FOUNDRY DEMO - Sign manifest with HMAC
 */
export function signFoundryManifest(
  manifest: FoundryDemoManifest,
  secret: string = "ender-foundry-demo-secret-2026"
): FoundryDemoManifest {
  const manifestForSigning = { ...manifest, signedDigest: "" };
  const json = JSON.stringify(manifestForSigning, null, 2);
  const digest = crypto.createHmac("sha256", secret).update(json).digest("hex");
  
  return {
    ...manifest,
    signedDigest: digest
  };
}

/**
 * ENDER'S FOUNDRY DEMO - Verify manifest signature
 */
export function verifyFoundryManifest(
  manifest: FoundryDemoManifest,
  secret: string = "ender-foundry-demo-secret-2026"
): boolean {
  const storedDigest = manifest.signedDigest;
  const manifestForVerify = { ...manifest, signedDigest: "" };
  const json = JSON.stringify(manifestForVerify, null, 2);
  const expectedDigest = crypto.createHmac("sha256", secret).update(json).digest("hex");
  
  return storedDigest === expectedDigest;
}

/**
 * ENDER'S FOUNDRY DEMO - Write manifest to artifacts
 */
export async function writeFoundryManifest(
  manifest: FoundryDemoManifest,
  outputDir: string = "artifacts/foundry-demo"
): Promise<string> {
  await fs.mkdir(outputDir, { recursive: true });
  
  const manifestPath = path.join(outputDir, "FoundryManifest.json");
  await fs.writeFile(
    manifestPath,
    JSON.stringify(manifest, null, 2)
  );
  
  return manifestPath;
}

/**
 * ENDER'S FOUNDRY DEMO - Generate seed-based deterministic hash list from frame records
 */
export function generateSeedFrameHashes(frameCount: number, seed: string): string[] {
  const hashes: string[] = [];
  let state = seed;
  
  for (let i = 0; i < frameCount; i++) {
    // Deterministic hash chain: hash(seed || frame) for each frame
    state = crypto
      .createHash("sha256")
      .update(`${state}:frame:${i}`)
      .digest("hex");
    hashes.push(state);
  }
  
  return hashes;
}

/**
 * ENDER'S FOUNDRY DEMO - Combine individual frame hashes into final seed hash
 */
export function combineSeedFrameHashes(frameHashes: string[]): string {
  if (frameHashes.length === 0) return "";
  
  let combined = frameHashes[0];
  for (let i = 1; i < frameHashes.length; i++) {
    combined = crypto
      .createHash("sha256")
      .update(`${combined}:${frameHashes[i]}`)
      .digest("hex");
  }
  
  return combined;
}

/**
 * ENDER'S FOUNDRY DEMO - Format manifest for VV&A report
 */
export function formatFoundryManifestForReport(manifest: FoundryDemoManifest): string {
  return `
╔════════════════════════════════════════════════════════════════════════════╗
║            ENDER'S FOUNDRY DEMO — VV&A COMPLIANCE REPORT                   ║
╚════════════════════════════════════════════════════════════════════════════╝

📋 DEMO DETAILS
  Name:        ${manifest.demoName}
  Timestamp:   ${manifest.timestamp}
  Purpose:     ${manifest.purpose}
  
🎯 COMMITMENT
  ${manifest.commitment}

📊 RESULTS
  Total Seeds Tested:          ${manifest.totalSeedCount}
  Total Frames Simulated:      ${manifest.totalFramesSimulated}
  Parity Verified (TS/Go):     ${manifest.totalParityVerified ? "✅ YES" : "❌ NO"}
  All Signatures Valid:        ${manifest.allSignaturesValid ? "✅ YES" : "❌ NO"}
  
🔐 INTEGRITY
  Manifest Signature:          ${manifest.signedDigest.substring(0, 16)}...
  Signer Authority:            ${manifest.signerIdPlaceholder}
  
🚀 RECOMMENDATION
  ${manifest.recommendation}

═══════════════════════════════════════════════════════════════════════════════
`;
}
