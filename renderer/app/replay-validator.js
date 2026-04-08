function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function validateVec3(vec, label, errors) {
  if (!vec || typeof vec !== "object") {
    errors.push(`${label} must be an object`);
    return;
  }
  if (!isFiniteNumber(vec.x)) errors.push(`${label}.x must be a finite number`);
  if (!isFiniteNumber(vec.y)) errors.push(`${label}.y must be a finite number`);
  if (!isFiniteNumber(vec.z)) errors.push(`${label}.z must be a finite number`);
}

export function validateReplayPayload(payload) {
  const errors = [];

  if (!payload || typeof payload !== "object") {
    return { valid: false, errors: ["Payload must be an object"] };
  }

  if (!Number.isInteger(payload.version) || payload.version < 1) {
    errors.push("version must be an integer >= 1");
  }
  if (!Number.isInteger(payload.seed)) {
    errors.push("seed must be an integer");
  }
  if (!Number.isInteger(payload.frames) || payload.frames < 0) {
    errors.push("frames must be a non-negative integer");
  }
  if (!Number.isInteger(payload.tieCount) || payload.tieCount < 0) {
    errors.push("tieCount must be a non-negative integer");
  }
  if (!Array.isArray(payload.trace)) {
    errors.push("trace must be an array");
  }

  if (Array.isArray(payload.trace)) {
    if (payload.trace.length !== payload.frames) {
      errors.push(`frames (${payload.frames}) must equal trace.length (${payload.trace.length})`);
    }

    for (const [index, frame] of payload.trace.entries()) {
      const base = `trace[${index}]`;
      if (!frame || typeof frame !== "object") {
        errors.push(`${base} must be an object`);
        continue;
      }

      if (!Number.isInteger(frame.frame) || frame.frame < 0) {
        errors.push(`${base}.frame must be a non-negative integer`);
      }

      if (!Array.isArray(frame.ties)) errors.push(`${base}.ties must be an array`);
      if (!Array.isArray(frame.torpedoes)) errors.push(`${base}.torpedoes must be an array`);
      if (!Array.isArray(frame.obstacles)) errors.push(`${base}.obstacles must be an array`);

      if (frame.xwing !== null) {
        if (!frame.xwing || typeof frame.xwing !== "object") {
          errors.push(`${base}.xwing must be an object or null`);
        } else {
          validateVec3(frame.xwing.position, `${base}.xwing.position`, errors);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
