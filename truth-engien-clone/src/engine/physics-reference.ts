import {
  PhysicsApplyResult,
  PhysicsInputCommand,
  PhysicsRigidBodySnapshot,
  PhysicsSimulationConfig,
  PhysicsSnapshot,
  PhysicsVec3
} from "./binary-serializer";

const HASH_SCALE = 1e9;
const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const FNV_MASK = 0xffffffffffffffffn;

interface MutableBody extends PhysicsRigidBodySnapshot {
  invMass: number;
}

export function createDefaultPhysicsConfig(): PhysicsSimulationConfig {
  return {
    dt: 1 / 60,
    gravityConstant: 0.05,
    softening: 0.01,
    restitution: 0.12,
    fractureEnergyThreshold: 1500,
    minFractureMass: 0.5,
    positionCorrectionFactor: 0.8,
    positionCorrectionSlop: 0.00001
  };
}

export function computeRigidBodyStateHash(frame: number, bodies: readonly PhysicsRigidBodySnapshot[]): bigint {
  let hash = FNV_OFFSET;

  hash = hashUint64(hash, toUint64(BigInt(Math.trunc(frame))));
  hash = hashUint64(hash, toUint64(BigInt(bodies.length)));

  const sorted = [...bodies].sort((a, b) => a.id - b.id);
  for (const body of sorted) {
    hash = hashInt64(hash, BigInt(Math.trunc(body.id)));
    hash = hashInt64(hash, quantize(body.mass));
    hash = hashInt64(hash, quantize(body.radius));
    hash = hashInt64(hash, quantize(body.position.x));
    hash = hashInt64(hash, quantize(body.position.y));
    hash = hashInt64(hash, quantize(body.position.z));
    hash = hashInt64(hash, quantize(body.velocity.x));
    hash = hashInt64(hash, quantize(body.velocity.y));
    hash = hashInt64(hash, quantize(body.velocity.z));
    hash = hashInt64(hash, quantize(body.angularVelocity.x));
    hash = hashInt64(hash, quantize(body.angularVelocity.y));
    hash = hashInt64(hash, quantize(body.angularVelocity.z));
  }

  return hash;
}

export class TypeScriptPhysicsSimulation {
  private frame = 0;
  private config: PhysicsSimulationConfig;
  private bodies: MutableBody[] = [];

  constructor(initialSnapshot?: PhysicsSnapshot) {
    if (initialSnapshot) {
      this.config = normalizeConfig(initialSnapshot.config);
      this.frame = initialSnapshot.frame;
      this.bodies = initialSnapshot.bodies.map((body) => sanitizeBody(body));
      return;
    }

    this.config = createDefaultPhysicsConfig();
    this.frame = 0;
    this.bodies = [];
  }

  public setSnapshot(snapshot: PhysicsSnapshot): void {
    this.config = normalizeConfig(snapshot.config);
    this.frame = snapshot.frame;
    this.bodies = snapshot.bodies.map((body) => sanitizeBody(body));
  }

  public getSnapshot(): PhysicsSnapshot {
    const bodies = this.bodies.map((body) => cloneBody(body));
    return {
      frame: this.frame,
      stateHash: computeRigidBodyStateHash(this.frame, bodies),
      config: { ...this.config },
      bodies
    };
  }

  public applyInput(command: PhysicsInputCommand): PhysicsApplyResult {
    let appliedImpulse = false;
    let appliedRebase = false;

    if (command.applyImpulse) {
      const body = this.bodies.find((candidate) => candidate.id === command.bodyId);
      if (body && body.invMass > 0) {
        body.velocity = add(body.velocity, scale(command.impulse, body.invMass));
        appliedImpulse = true;
      }
    }

    if (command.applyRebase && command.rebaseThreshold > 0) {
      const reference = this.bodies.find((candidate) => candidate.id === command.rebaseReferenceId);
      if (reference) {
        const shift = reference.position;
        if (lengthSq(shift) > command.rebaseThreshold * command.rebaseThreshold) {
          this.bodies = this.bodies.map((body) => ({
            ...body,
            position: sub(body.position, shift)
          }));
          appliedRebase = true;
        }
      }
    }

    return { appliedImpulse, appliedRebase };
  }

  public step(stepCount = 1, dt = 0): PhysicsSnapshot {
    const iterations = Math.max(1, Math.trunc(stepCount));
    const stepDt = dt > 0 ? dt : this.config.dt;

    for (let iteration = 0; iteration < iterations; iteration++) {
      const acc0 = this.computeAccelerations();

      for (let i = 0; i < this.bodies.length; i++) {
        const body = this.bodies[i];
        if (!body || body.invMass === 0) {
          continue;
        }

        body.velocity = add(body.velocity, scale(acc0[i] ?? zeroVec(), 0.5 * stepDt));
        body.position = add(body.position, scale(body.velocity, stepDt));
      }

      const acc1 = this.computeAccelerations();

      for (let i = 0; i < this.bodies.length; i++) {
        const body = this.bodies[i];
        if (!body || body.invMass === 0) {
          continue;
        }

        body.velocity = add(body.velocity, scale(acc1[i] ?? zeroVec(), 0.5 * stepDt));
      }

      this.frame += 1;
    }

    return this.getSnapshot();
  }

  private computeAccelerations(): PhysicsVec3[] {
    const acc = this.bodies.map(() => zeroVec());
    const softeningSq = this.config.softening * this.config.softening;

    for (let i = 0; i < this.bodies.length; i++) {
      const bodyI = this.bodies[i];
      if (!bodyI) {
        continue;
      }

      for (let j = i + 1; j < this.bodies.length; j++) {
        const bodyJ = this.bodies[j];
        if (!bodyJ) {
          continue;
        }

        const delta = sub(bodyJ.position, bodyI.position);
        const distSq = lengthSq(delta) + softeningSq;
        const invDist = 1 / Math.sqrt(distSq);
        const invDist3 = invDist * invDist * invDist;

        if (!bodyI.isStatic && bodyJ.mass > 0) {
          const ai = scale(delta, this.config.gravityConstant * bodyJ.mass * invDist3);
          acc[i] = add(acc[i] ?? zeroVec(), ai);
        }

        if (!bodyJ.isStatic && bodyI.mass > 0) {
          const aj = scale(delta, -this.config.gravityConstant * bodyI.mass * invDist3);
          acc[j] = add(acc[j] ?? zeroVec(), aj);
        }
      }
    }

    return acc;
  }
}

function cloneBody(body: PhysicsRigidBodySnapshot): PhysicsRigidBodySnapshot {
  return {
    id: body.id,
    mass: body.mass,
    radius: body.radius,
    position: { ...body.position },
    velocity: { ...body.velocity },
    angularVelocity: { ...body.angularVelocity },
    inertiaTensorDiag: { ...body.inertiaTensorDiag },
    fracturable: body.fracturable,
    isStatic: body.isStatic
  };
}

function sanitizeBody(body: PhysicsRigidBodySnapshot): MutableBody {
  const sanitized: MutableBody = {
    ...cloneBody(body),
    invMass: 0
  };

  if (sanitized.radius <= 0) {
    sanitized.radius = 1;
  }

  if (sanitized.isStatic || sanitized.mass <= 0) {
    sanitized.isStatic = true;
    sanitized.mass = 0;
    sanitized.invMass = 0;
  } else {
    sanitized.invMass = 1 / sanitized.mass;
  }

  if (isZeroVec(sanitized.inertiaTensorDiag)) {
    if (sanitized.isStatic || sanitized.mass === 0) {
      sanitized.inertiaTensorDiag = zeroVec();
    } else {
      const inertia = 0.4 * sanitized.mass * sanitized.radius * sanitized.radius;
      sanitized.inertiaTensorDiag = { x: inertia, y: inertia, z: inertia };
    }
  }

  return sanitized;
}

function normalizeConfig(config: PhysicsSimulationConfig): PhysicsSimulationConfig {
  const defaults = createDefaultPhysicsConfig();
  return {
    dt: config.dt > 0 ? config.dt : defaults.dt,
    gravityConstant: config.gravityConstant > 0 ? config.gravityConstant : defaults.gravityConstant,
    softening: config.softening > 0 ? config.softening : defaults.softening,
    restitution: config.restitution >= 0 ? config.restitution : defaults.restitution,
    fractureEnergyThreshold: config.fractureEnergyThreshold > 0 ? config.fractureEnergyThreshold : defaults.fractureEnergyThreshold,
    minFractureMass: config.minFractureMass > 0 ? config.minFractureMass : defaults.minFractureMass,
    positionCorrectionFactor: config.positionCorrectionFactor > 0 ? config.positionCorrectionFactor : defaults.positionCorrectionFactor,
    positionCorrectionSlop: config.positionCorrectionSlop > 0 ? config.positionCorrectionSlop : defaults.positionCorrectionSlop
  };
}

function quantize(value: number): bigint {
  return BigInt(Math.round(value * HASH_SCALE));
}

function hashUint64(hash: bigint, value: bigint): bigint {
  const safeValue = toUint64(value);
  let next = hash;
  for (let i = 0n; i < 8n; i++) {
    const byte = (safeValue >> (i * 8n)) & 0xffn;
    next ^= byte;
    next = (next * FNV_PRIME) & FNV_MASK;
  }
  return next;
}

function hashInt64(hash: bigint, value: bigint): bigint {
  return hashUint64(hash, BigInt.asUintN(64, value));
}

function toUint64(value: bigint): bigint {
  return BigInt.asUintN(64, value);
}

function add(a: PhysicsVec3, b: PhysicsVec3): PhysicsVec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function sub(a: PhysicsVec3, b: PhysicsVec3): PhysicsVec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function scale(v: PhysicsVec3, s: number): PhysicsVec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

function lengthSq(v: PhysicsVec3): number {
  return v.x * v.x + v.y * v.y + v.z * v.z;
}

function zeroVec(): PhysicsVec3 {
  return { x: 0, y: 0, z: 0 };
}

function isZeroVec(v: PhysicsVec3): boolean {
  return v.x === 0 && v.y === 0 && v.z === 0;
}
