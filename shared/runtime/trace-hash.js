import { checksumObject, sha256Hex, stableStringify } from "./hash.js";

export function frameHash(frame) {
  return checksumObject(frame);
}

export function hashChain(frameHashes) {
  let chain = "seed";
  for (const hash of frameHashes) {
    chain = sha256Hex(`${chain}:${hash}`);
  }
  return chain;
}

export function traceDigest(tracePayload) {
  const frameHashes = tracePayload.trace.map((frame) => frameHash(frame));
  return {
    frameHashes,
    chainHash: hashChain(frameHashes),
    payloadHash: sha256Hex(stableStringify(tracePayload)),
  };
}
