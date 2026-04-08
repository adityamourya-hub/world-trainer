function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function validateVec3(vec, prefix, errors) {
  if (!vec || typeof vec !== "object") {
    errors.push(`${prefix} must be an object`);
    return;
  }
  if (!isFiniteNumber(vec.x)) errors.push(`${prefix}.x must be a finite number`);
  if (!isFiniteNumber(vec.y)) errors.push(`${prefix}.y must be a finite number`);
  if (!isFiniteNumber(vec.z)) errors.push(`${prefix}.z must be a finite number`);
}

export function validateBoundaryFrame(frame) {
  const errors = [];

  if (!frame || typeof frame !== "object") {
    return { valid: false, errors: ["frame must be an object"] };
  }

  if (!Number.isInteger(frame.version) || frame.version < 1) {
    errors.push("version must be an integer >= 1");
  }
  if (!Number.isInteger(frame.worldSeed)) {
    errors.push("worldSeed must be an integer");
  }
  if (!Number.isInteger(frame.frameNumber) || frame.frameNumber < 0) {
    errors.push("frameNumber must be a non-negative integer");
  }
  if (!Array.isArray(frame.entities)) {
    errors.push("entities must be an array");
  } else {
    for (const [index, entity] of frame.entities.entries()) {
      const base = `entities[${index}]`;
      if (!Number.isInteger(entity.id)) errors.push(`${base}.id must be an integer`);
      if (typeof entity.kind !== "string" || !entity.kind) errors.push(`${base}.kind must be a non-empty string`);
      validateVec3(entity.position, `${base}.position`, errors);
      if (entity.velocity !== undefined) {
        validateVec3(entity.velocity, `${base}.velocity`, errors);
      }
      if (entity.energy !== undefined && !isFiniteNumber(entity.energy)) {
        errors.push(`${base}.energy must be a finite number when present`);
      }
    }
  }

  if (typeof frame.topologySignature !== "string" || !frame.topologySignature) {
    errors.push("topologySignature must be a non-empty string");
  }
  if (typeof frame.checksum !== "string" || !frame.checksum) {
    errors.push("checksum must be a non-empty string");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
