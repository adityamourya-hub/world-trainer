export function mulberry32(seedValue) {
  let seed = seedValue >>> 0;
  return function random() {
    seed += 0x6d2b79f5;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

const BASELINE_WORK_SCALE = 1.12;

function distanceSquared(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function createInitialState(seed, tieCount) {
  const rng = mulberry32(seed);
  const obstacles = [];
  for (let i = 0; i < 30; i += 1) {
    obstacles.push({
      id: i + 1,
      position: {
        x: (rng() - 0.5) * 220,
        y: 30 + rng() * 170,
        z: -200 + i * (10000 / 30),
      },
      radius: 16 + Math.floor(rng() * 22),
    });
  }

  const ties = [];
  for (let i = 0; i < tieCount; i += 1) {
    ties.push({
      id: 100 + i,
      position: {
        x: (rng() - 0.5) * 200,
        y: 100 + rng() * 100,
        z: i * 1500 - 5000 + 1000,
      },
      rotation: { x: 0, y: 0, z: 0 },
      hull: 60,
      destroyed: false,
      fireTimer: i * 3,
    });
  }

  return {
    world: {
      minX: -180,
      maxX: 180,
      minY: 0,
      maxY: 280,
      maxZ: 10200,
    },
    frame: 0,
    completed: false,
    eHal: 0.9982,
    cumulativeWork: 0,
    baselineWork: 0,
    energySavedPercent: 0,
    xwing: {
      id: 1,
      position: { x: 0, y: 50, z: -500 },
      rotation: { x: 0, y: 0, z: 0 },
      velocity: { x: 0, y: 0, z: 0 },
      shields: 100,
      hull: 100,
      torpedoCooldown: 0,
      destroyed: false,
    },
    ties,
    torpedoes: [],
    obstacles,
    exhaustPort: {
      position: { x: 0, y: 40, z: 9880 },
      radius: 18,
    },
  };
}

function computeForward(rotation) {
  const cp = Math.cos(rotation.x || 0);
  const sp = Math.sin(rotation.x || 0);
  const cy = Math.cos(rotation.y || 0);
  const sy = Math.sin(rotation.y || 0);
  return {
    x: sy * cp,
    y: -sp,
    z: cy * cp,
  };
}

function scriptedControls(frame, seed) {
  return {
    pitch: Math.sin((frame + seed) * 0.009) * 0.65,
    roll: Math.cos((frame + seed) * 0.013) * 0.6,
    yaw: Math.sin((frame + seed) * 0.011) * 0.7,
    boost: frame % 90 < 25,
    fire: frame % 14 === 0,
  };
}

export function stepState(state, seed, dt = 1 / 60) {
  const controls = scriptedControls(state.frame, seed);
  const xwing = state.xwing;
  const prevVelocity = { ...xwing.velocity };

  if (!xwing.destroyed && !state.completed) {
    xwing.rotation.x += controls.pitch * 0.032;
    xwing.rotation.y += controls.yaw * 0.028;
    xwing.rotation.z += controls.roll * 0.031;

    const forward = computeForward(xwing.rotation);
    const thrust = controls.boost ? 1.45 : 1.0;

    xwing.velocity.x += forward.x * 840 * thrust * dt;
    xwing.velocity.y += forward.y * 810 * thrust * dt;
    xwing.velocity.z += forward.z * 840 * thrust * dt;

    xwing.velocity.x += controls.roll * 440 * dt;
    xwing.velocity.y += controls.pitch * 310 * dt;

    xwing.position.x += xwing.velocity.x * dt;
    xwing.position.y += xwing.velocity.y * dt;
    xwing.position.z += xwing.velocity.z * dt;

    xwing.velocity.x *= 0.991;
    xwing.velocity.y *= 0.991;
    xwing.velocity.z *= 0.991;

    xwing.position.x = clamp(xwing.position.x, state.world.minX - 20, state.world.maxX + 20);
    xwing.position.y = clamp(xwing.position.y, -25, state.world.maxY + 40);

    if (controls.fire && xwing.torpedoCooldown <= 0) {
      state.torpedoes.push({
        id: 100000 + state.frame,
        ownerId: xwing.id,
        position: {
          x: xwing.position.x + forward.x * 7,
          y: xwing.position.y + forward.y * 7,
          z: xwing.position.z + forward.z * 7,
        },
        velocity: {
          x: forward.x * 1100 + xwing.velocity.x,
          y: forward.y * 1100 + xwing.velocity.y,
          z: forward.z * 1100 + xwing.velocity.z,
        },
      });
      xwing.torpedoCooldown = 13;
    }

    xwing.torpedoCooldown = Math.max(0, xwing.torpedoCooldown - 1);
  }

  for (const tie of state.ties) {
    if (tie.destroyed) continue;

    const dx = xwing.position.x - tie.position.x;
    const dy = xwing.position.y - tie.position.y;
    const dz = xwing.position.z - tie.position.z;
    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;

    const speed = 210 + (Math.sin(state.frame * 0.03 + tie.id) + 1) * 60;
    tie.position.x += (dx / dist) * speed * dt;
    tie.position.y += (dy / dist) * speed * dt;
    tie.position.z += (dz / dist) * speed * dt;

    tie.rotation.y = Math.atan2(dx, dz);
    tie.rotation.x = Math.asin(clamp(dy / dist, -1, 1));

    if (tie.fireTimer > 0) tie.fireTimer -= 1;
    if (tie.fireTimer <= 0 && dist < 650 && !xwing.destroyed) {
      xwing.shields = Math.max(0, xwing.shields - 6);
      if (xwing.shields === 0) xwing.hull = Math.max(0, xwing.hull - 4);
      tie.fireTimer = 28;
    }
  }

  for (let i = state.torpedoes.length - 1; i >= 0; i -= 1) {
    const torpedo = state.torpedoes[i];
    torpedo.position.x += torpedo.velocity.x * dt;
    torpedo.position.y += torpedo.velocity.y * dt;
    torpedo.position.z += torpedo.velocity.z * dt;

    let consumed = false;
    for (const tie of state.ties) {
      if (tie.destroyed) continue;
      if (distanceSquared(torpedo.position, tie.position) <= 30 * 30) {
        tie.hull -= 50;
        if (tie.hull <= 0) tie.destroyed = true;
        state.torpedoes.splice(i, 1);
        consumed = true;
        break;
      }
    }
    if (consumed) continue;

    if (distanceSquared(torpedo.position, state.exhaustPort.position) <= state.exhaustPort.radius * state.exhaustPort.radius) {
      state.completed = true;
      state.torpedoes.splice(i, 1);
      continue;
    }

    if (torpedo.position.z > state.world.maxZ + 800) {
      state.torpedoes.splice(i, 1);
    }
  }

  if (!xwing.destroyed) {
    for (const obstacle of state.obstacles) {
      if (distanceSquared(xwing.position, obstacle.position) <= (obstacle.radius + 8) * (obstacle.radius + 8)) {
        xwing.shields = Math.max(0, xwing.shields - 12);
        if (xwing.shields === 0) xwing.hull = Math.max(0, xwing.hull - 8);
      }
    }

    if (Math.abs(xwing.position.x) > 150 || xwing.position.y < 0 || xwing.position.y > 260) {
      xwing.shields = Math.max(0, xwing.shields - 8);
      if (xwing.shields === 0) xwing.hull = Math.max(0, xwing.hull - 5);
    }

    if (distanceSquared(xwing.position, state.exhaustPort.position) <= state.exhaustPort.radius * state.exhaustPort.radius) {
      state.completed = true;
    }

    if (xwing.hull <= 0) {
      xwing.destroyed = true;
    }
  }

  state.frame += 1;

  const accel = {
    x: (xwing.velocity.x - prevVelocity.x) / dt,
    y: (xwing.velocity.y - prevVelocity.y) / dt,
    z: (xwing.velocity.z - prevVelocity.z) / dt,
  };
  const avgVelocity = {
    x: (xwing.velocity.x + prevVelocity.x) * 0.5,
    y: (xwing.velocity.y + prevVelocity.y) * 0.5,
    z: (xwing.velocity.z + prevVelocity.z) * 0.5,
  };
  const power = Math.abs(
    accel.x * avgVelocity.x
      + accel.y * avgVelocity.y
      + accel.z * avgVelocity.z,
  );
  const workDelta = power * dt;
  state.cumulativeWork += workDelta;
  state.baselineWork += workDelta * BASELINE_WORK_SCALE;
  state.energySavedPercent = state.baselineWork > 0
    ? (1 - (state.cumulativeWork / state.baselineWork)) * 100
    : 0;
  state.eHal = clamp(state.eHal - workDelta * 0.00001 + 0.0002, 0, 1);
}

export function snapshotState(state) {
  return {
    frame: state.frame,
    xwing: state.xwing
      ? {
          position: { ...state.xwing.position },
          rotation: { ...state.xwing.rotation },
          shields: state.xwing.shields,
          hull: state.xwing.hull,
          destroyed: state.xwing.destroyed,
        }
      : null,
    ties: state.ties.map((tie) => ({
      id: tie.id,
      position: { ...tie.position },
      rotation: { ...tie.rotation },
      hull: tie.hull,
      destroyed: tie.destroyed,
    })),
    torpedoes: state.torpedoes.map((torpedo) => ({
      id: torpedo.id,
      ownerId: torpedo.ownerId,
      position: { ...torpedo.position },
    })),
    obstacles: state.obstacles.map((obstacle) => ({
      id: obstacle.id,
      position: { ...obstacle.position },
      radius: obstacle.radius,
    })),
    e_hal: state.eHal,
    cumulative_work: state.cumulativeWork,
    baseline_work: state.baselineWork,
    energy_saved_percent: state.energySavedPercent,
  };
}

export function runSimulation({ seed = 42, frames = 480, tieCount = 5 }) {
  const state = createInitialState(seed, tieCount);
  const trace = [];

  for (let i = 0; i < frames; i += 1) {
    stepState(state, seed);
    trace.push(snapshotState(state));
  }

  return {
    version: 1,
    seed,
    frames,
    tieCount,
    trace,
  };
}
