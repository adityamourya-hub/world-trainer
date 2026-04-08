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

function validateFrame(frame, index, errors) {
  const base = `trace[${index}]`;
  if (!frame || typeof frame !== "object") {
    errors.push(`${base} must be an object`);
    return;
  }

  if (!Number.isInteger(frame.frame) || frame.frame < 0) {
    errors.push(`${base}.frame must be a non-negative integer`);
  }

  if (frame.xwing !== null) {
    if (!frame.xwing || typeof frame.xwing !== "object") {
      errors.push(`${base}.xwing must be an object or null`);
    } else {
      validateVec3(frame.xwing.position, `${base}.xwing.position`, errors);
      if (!isFiniteNumber(frame.xwing.shields)) errors.push(`${base}.xwing.shields must be a number`);
      if (!isFiniteNumber(frame.xwing.hull)) errors.push(`${base}.xwing.hull must be a number`);
      if (typeof frame.xwing.destroyed !== "boolean") errors.push(`${base}.xwing.destroyed must be boolean`);
    }
  }

  for (const [tieIndex, tie] of (frame.ties || []).entries()) {
    const tieBase = `${base}.ties[${tieIndex}]`;
    if (!Number.isInteger(tie.id)) errors.push(`${tieBase}.id must be an integer`);
    validateVec3(tie.position, `${tieBase}.position`, errors);
    if (!isFiniteNumber(tie.hull)) errors.push(`${tieBase}.hull must be a number`);
    if (typeof tie.destroyed !== "boolean") errors.push(`${tieBase}.destroyed must be boolean`);
  }

  for (const [torpIndex, torpedo] of (frame.torpedoes || []).entries()) {
    const torpBase = `${base}.torpedoes[${torpIndex}]`;
    if (!Number.isInteger(torpedo.id)) errors.push(`${torpBase}.id must be an integer`);
    if (!Number.isInteger(torpedo.ownerId)) errors.push(`${torpBase}.ownerId must be an integer`);
    validateVec3(torpedo.position, `${torpBase}.position`, errors);
  }

  for (const [obIndex, obstacle] of (frame.obstacles || []).entries()) {
    const obBase = `${base}.obstacles[${obIndex}]`;
    if (!Number.isInteger(obstacle.id)) errors.push(`${obBase}.id must be an integer`);
    validateVec3(obstacle.position, `${obBase}.position`, errors);
    if (!isFiniteNumber(obstacle.radius) || obstacle.radius < 0) {
      errors.push(`${obBase}.radius must be a non-negative number`);
    }
  }

  if (frame.e_hal !== undefined && !isFiniteNumber(frame.e_hal)) {
    errors.push(`${base}.e_hal must be a number when provided`);
  }
  if (frame.cumulative_work !== undefined && !isFiniteNumber(frame.cumulative_work)) {
    errors.push(`${base}.cumulative_work must be a number when provided`);
  }
  if (frame.baseline_work !== undefined && !isFiniteNumber(frame.baseline_work)) {
    errors.push(`${base}.baseline_work must be a number when provided`);
  }
  if (frame.energy_saved_percent !== undefined && !isFiniteNumber(frame.energy_saved_percent)) {
    errors.push(`${base}.energy_saved_percent must be a number when provided`);
  }
}

export function validateTracePayload(payload) {
  const errors = [];

  if (!payload || typeof payload !== "object") {
    return { valid: false, errors: ["payload must be an object"] };
  }

  if (!Number.isInteger(payload.version) || payload.version < 1) {
    errors.push("version must be an integer >= 1");
  }
  if (!Number.isInteger(payload.seed)) {
    errors.push("seed must be an integer");
  }
  if (!Number.isInteger(payload.frames) || payload.frames < 0) {
    errors.push("frames must be an integer >= 0");
  }
  if (!Number.isInteger(payload.tieCount) || payload.tieCount < 0) {
    errors.push("tieCount must be an integer >= 0");
  }
  if (!Array.isArray(payload.trace)) {
    errors.push("trace must be an array");
  } else {
    if (payload.frames !== payload.trace.length) {
      errors.push(`frames (${payload.frames}) must match trace.length (${payload.trace.length})`);
    }
    for (const [index, frame] of payload.trace.entries()) {
      validateFrame(frame, index, errors);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
