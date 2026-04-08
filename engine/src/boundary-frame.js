import { checksumObject, sha256Hex } from "../../shared/runtime/hash.js";

function entityEnergy(kind, entity) {
  if (kind === "xwing") {
    return Math.max(0, (entity.shields || 0) * 0.6 + (entity.hull || 0) * 0.4);
  }
  if (kind === "tie") {
    return Math.max(0, entity.hull || 0);
  }
  if (kind === "torpedo") {
    return 95;
  }
  if (kind === "obstacle") {
    return Math.max(1, entity.radius || 1);
  }
  return 0;
}

function mapEntity(kind, entity) {
  return {
    id: entity.id,
    kind,
    position: { ...entity.position },
    energy: entityEnergy(kind, entity),
    topologyTag: kind === "obstacle" ? "trench-obstacle" : "dynamic",
  };
}

function topologySignatureFromFrame(frame, seed) {
  const signatureInput = {
    seed,
    frame: frame.frame,
    tieAlive: frame.ties.filter((tie) => !tie.destroyed).length,
    torpedoCount: frame.torpedoes.length,
    obstacleCount: frame.obstacles.length,
  };
  return sha256Hex(JSON.stringify(signatureInput)).slice(0, 16);
}

export function serializeBoundaryFrame(frame, worldSeed) {
  const entities = [];

  if (frame.xwing) {
    entities.push(mapEntity("xwing", { id: 1, ...frame.xwing }));
  }

  for (const tie of frame.ties) {
    entities.push(mapEntity("tie", tie));
  }

  for (const torpedo of frame.torpedoes) {
    entities.push(mapEntity("torpedo", torpedo));
  }

  for (const obstacle of frame.obstacles) {
    entities.push(mapEntity("obstacle", obstacle));
  }

  const boundary = {
    version: 1,
    worldSeed,
    frameNumber: frame.frame,
    entities,
    energyFieldGridRef: null,
    topologySignature: topologySignatureFromFrame(frame, worldSeed),
    checksum: "",
  };

  boundary.checksum = checksumObject({ ...boundary, checksum: "" });
  return boundary;
}

export function serializeBoundaryFrames(tracePayload) {
  return {
    version: 1,
    worldSeed: tracePayload.seed,
    frameCount: tracePayload.frames,
    frames: tracePayload.trace.map((frame) => serializeBoundaryFrame(frame, tracePayload.seed)),
  };
}
