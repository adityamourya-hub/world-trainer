import { GameDomain, ShipState } from './kernel';
import { createHmac, timingSafeEqual } from "node:crypto";

function mulberry32(seed: number): () => number {
  return function next(): number {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class BigIntFixed {
  private static readonly SCALE = 1000000000000n;
  private static readonly FNV_OFFSET = 0xcbf29ce484222325n;
  private static readonly FNV_PRIME = 0x100000001b3n;
  private static readonly FNV_MASK = 0xffffffffffffffffn;

  public static fromNumber(value: number): bigint {
    const safe = Number.isFinite(value) ? value : 0;
    return BigInt(Math.round(safe * Number(this.SCALE)));
  }

  public static hashString(input: string): string {
    let hash = this.FNV_OFFSET;
    for (let i = 0; i < input.length; i++) {
      hash ^= BigInt(input.charCodeAt(i));
      hash = (hash * this.FNV_PRIME) & this.FNV_MASK;
    }
    return hash.toString(16).padStart(16, '0');
  }
}

export type IntegratorMethod = 'Verlet' | 'SymplecticEuler';

export class SymplecticIntegrator {
  constructor(public readonly dt: number, public readonly type: IntegratorMethod = 'Verlet') {}

  public step(p: number, q: number, mass = 1): [number, number] {
    const safeMass = mass === 0 ? 1 : mass;
    if (this.type === 'Verlet') {
      const halfP = p + 0.5 * (-q) * this.dt;
      const nextQ = q + (halfP / safeMass) * this.dt;
      const nextP = halfP + 0.5 * (-nextQ) * this.dt;
      return [nextP, nextQ];
    }
    const nextP = p - q * this.dt;
    const nextQ = q + (nextP / safeMass) * this.dt;
    return [nextP, nextQ];
  }

  public energy(p: number, q: number, mass = 1): number {
    const safeMass = mass === 0 ? 1 : mass;
    return ((p * p) / safeMass + q * q) / 2;
  }
}

export interface AuditResult {
  residual: number;
  isHonest: boolean;
  tWarn: number;
}

export class Auditor {
  constructor(private readonly threshold: number) {}

  public audit(predictedMovementVector: number, actualMovement: number): AuditResult {
    const residual = Math.abs(Math.abs(predictedMovementVector) - Math.abs(actualMovement));
    const isHonest = residual < this.threshold;
    const tWarn = isHonest ? 0 : this.threshold / (residual + 1e-9);
    return { residual, isHonest, tWarn };
  }
}

export interface GateResult {
  allowed: boolean;
  honesty: AuditResult;
}

export class SafetyGate {
  constructor(private readonly auditor: Auditor, private readonly integrator: SymplecticIntegrator) {}

  public async gate(physicsState: ShipState, predictedMovementVector: number, actualMovement: number): Promise<GateResult> {
    const honesty = this.auditor.audit(predictedMovementVector, actualMovement);
    const baselineEnergy = this.integrator.energy(
      physicsState.energeticIntensity ?? physicsState.primaryValue,
      physicsState.thermalState,
      1
    );
    const finiteEnergy = Number.isFinite(predictedMovementVector) && Number.isFinite(actualMovement);
    const stabilityFloor = physicsState.stabilityIndex >= 0.2;
    const conservedEnough = Math.abs(predictedMovementVector - baselineEnergy) / (Math.abs(baselineEnergy) + 1e-9) < 0.25;
    const allowed = honesty.isHonest && finiteEnergy && stabilityFloor && conservedEnough;
    return { allowed, honesty };
  }
}

export interface PlayerMovementProof {
  entityId: string;
  domain: GameDomain;
  stateHash: string;
  symplecticTrajectory: { p: number; q: number; energy: number };
  antiCheatResidual: number;
  isPhysicallyReal: boolean;
  tWarn: number;
  zkSignature: string;
  timestamp: number;
}

export class MovementVerifier {
  private integrator: SymplecticIntegrator;
  private auditor: Auditor;
  private safetyGate: SafetyGate;
  private rng: () => number;

  constructor(seed = 42, dt = 0.001, threshold = 0.001) {
    this.rng = mulberry32(seed);
    this.integrator = new SymplecticIntegrator(dt, 'Verlet');
    this.auditor = new Auditor(threshold);
    this.safetyGate = new SafetyGate(this.auditor, this.integrator);
  }

  public async proveExistence(
    entityId: string,
    domain: GameDomain,
    physicsState: ShipState,
    actualMovement: number = physicsState.primaryValue * physicsState.secondaryValue
  ): Promise<PlayerMovementProof> {
    const trajectory =
      domain === GameDomain.STAR_HARVESTING || domain === GameDomain.ASTEROID_MINING
        ? this.runAstrophysicalTrajectory(physicsState)
        : this.runSymplecticTrajectory(physicsState);

    const honesty = this.auditor.audit(trajectory.predictedMovementVector, trajectory.actualMovement);
    const gate = await this.safetyGate.gate(physicsState, trajectory.predictedMovementVector, trajectory.actualMovement);
    const stateHash = this.computeStateHash(physicsState);
    const zkSignature = this.signPlayerMovementProof(entityId, stateHash, honesty.residual);

    return {
      entityId,
      domain,
      stateHash,
      symplecticTrajectory: {
        p: trajectory.finalP,
        q: trajectory.finalQ,
        energy: trajectory.predictedMovementVector
      },
      antiCheatResidual: honesty.residual,
      isPhysicallyReal: gate.allowed && honesty.isHonest,
      tWarn: honesty.tWarn,
      zkSignature,
      timestamp: Date.now()
    };
  }

  private runSymplecticTrajectory(state: ShipState): {
    predictedMovementVector: number;
    actualMovement: number;
    finalP: number;
    finalQ: number;
  } {
    let p = state.energeticIntensity ?? state.primaryValue;
    let q = state.thermalState ?? 0;
    for (let i = 0; i < 50; i++) {
      [p, q] = this.integrator.step(p, q, 1);
    }
    return {
      predictedMovementVector: this.integrator.energy(p, q, 1),
      actualMovement: state.primaryValue * state.secondaryValue,
      finalP: p,
      finalQ: q
    };
  }

  private runAstrophysicalTrajectory(state: ShipState): {
    predictedMovementVector: number;
    actualMovement: number;
    finalP: number;
    finalQ: number;
  } {
    const G = 6.67430e-11;
    const solarMass = 1.989e30;
    const AU = 1.496e11;

    let p = state.energeticIntensity ?? state.primaryValue;
    let q = state.thermalState ?? 0;

    const gravitationalPotential = -G * solarMass / (AU + Math.abs(q) + 1);

    for (let i = 0; i < 30; i++) {
      const force = -q + gravitationalPotential * 1e-6;
      [p, q] = this.integrator.step(p, force, 1);
    }

    return {
      predictedMovementVector: this.integrator.energy(p, q, 1) + gravitationalPotential * 1e-6,
      actualMovement: state.primaryValue * state.secondaryValue,
      finalP: p,
      finalQ: q
    };
  }

  private computeStateHash(state: ShipState): string {
    const parts = [
      state.domain,
      BigIntFixed.fromNumber(state.primaryValue).toString(),
      BigIntFixed.fromNumber(state.secondaryValue).toString(),
      BigIntFixed.fromNumber(state.thermalState).toString(),
      BigIntFixed.fromNumber(state.stabilityIndex).toString(),
      BigIntFixed.fromNumber(state.energeticIntensity ?? 0).toString()
    ];
    return BigIntFixed.hashString(parts.join('|'));
  }

  private signPlayerMovementProof(entityId: string, stateHash: string, residual: number): string {
    const nonce = this.rng().toFixed(8);
    return `zk-proof:${entityId}:${stateHash}:${residual.toFixed(12)}:${nonce}`;
  }
}

export interface PlayerActionTrace {
  modelHash: string;
  tokenCount: number;
  measuredKWh: number;
  userWallet: string;
  deviceId: string;
}

export interface UserProof {
  isValid: boolean;
  rttProof: string;
  walletSignature: string;
}

export interface AIPlayerMovementProof extends PlayerMovementProof {
  energyTaxChi: number;
  userProof: UserProof;
  zkReceipt: ZKReceipt;
}

export interface ZKReceipt {
  receiptId: string;
  signature: string;
  stateHash: string;
  issuedAt: number;
  verifierHint: string;
}

export class PlayerHonestyProver {
  private baseProver: MovementVerifier;
  private integrator: SymplecticIntegrator;
  private auditor: Auditor;

  constructor() {
    this.baseProver = new MovementVerifier(42, 0.001, 0.001);
    this.integrator = new SymplecticIntegrator(0.001, 'Verlet');
    this.auditor = new Auditor(0.001);
  }

  public async proveAI(trace: PlayerActionTrace): Promise<AIPlayerMovementProof> {
    let p = trace.measuredKWh;
    let q = trace.tokenCount;
    for (let i = 0; i < 30; i++) {
      [p, q] = this.integrator.step(p, q, 1);
    }
    const predictedMovementVector = this.integrator.energy(p, q, 1);

    const honesty = this.auditor.audit(predictedMovementVector, trace.measuredKWh);
    const userProof = await this.verifyUser(trace.userWallet, trace.deviceId);

    const baseProof = await this.baseProver.proveExistence(
      trace.deviceId,
      GameDomain.AI_NAVIGATION,
      {
        domain: GameDomain.AI_NAVIGATION,
        primaryValue: trace.measuredKWh,
        secondaryValue: trace.tokenCount,
        thermalState: 0,
        stabilityIndex: honesty.isHonest ? 0.98 : 0.3,
        energeticIntensity: trace.measuredKWh,
        timestamp: Date.now()
      },
      trace.measuredKWh
    );

    const energyTaxChi = honesty.isHonest && userProof.isValid
      ? this.calculateEnergyTax(trace.measuredKWh)
      : 0;

    const zkReceipt: ZKReceipt = {
      receiptId: BigIntFixed.hashString(`${trace.deviceId}|${baseProof.stateHash}|${baseProof.timestamp}`),
      signature: baseProof.zkSignature,
      stateHash: baseProof.stateHash,
      issuedAt: Date.now(),
      verifierHint: 'validate zkSignature against stateHash and E_hal threshold'
    };

    return {
      ...baseProof,
      energyTaxChi,
      userProof,
      zkReceipt,
      isPhysicallyReal: baseProof.isPhysicallyReal && honesty.isHonest && userProof.isValid
    };
  }

  private calculateEnergyTax(kWh: number): number {
    const chi = 0.99 * 0.92 * (kWh / 100);
    return Math.max(0, Number(chi.toFixed(12)));
  }

  private async verifyUser(userWallet: string, deviceId: string): Promise<UserProof> {
    const wallet = userWallet.trim().toLowerCase();
    const device = deviceId.trim().toLowerCase();
    const isValid = wallet.length > 15 && device.length > 2;
    const digest = BigIntFixed.hashString(`${wallet}|${device}`);

    return {
      isValid,
      rttProof: `rtt:${digest.slice(0, 12)}`,
      walletSignature: `sig:${digest}`
    };
  }
}

export interface PhysicsStateHashProof {
  frame: number;
  stateHashHex: string;
  signerId: string;
  context: string;
  signature: string;
  issuedAt: number;
}

export class PhysicsStateHashProver {
  constructor(
    private readonly secret: string,
    private readonly signerId = "truth-engien.physics-authority",
    private readonly defaultContext = "social-match-v1"
  ) {
    if (secret.trim().length < 16) {
      throw new Error("PhysicsStateHashProver secret must be at least 16 characters.");
    }
  }

  public sign(frame: number, stateHash: bigint | number | string, context = this.defaultContext): PhysicsStateHashProof {
    const stateHashHex = PhysicsStateHashProver.normalizeStateHashHex(stateHash);
    const payload = this.payload(frame, stateHashHex, context);
    const signature = this.signPayload(payload);

    return {
      frame,
      stateHashHex,
      signerId: this.signerId,
      context,
      signature,
      issuedAt: Date.now()
    };
  }

  public verify(proof: PhysicsStateHashProof): boolean {
    if (proof.signerId !== this.signerId) {
      return false;
    }

    const normalizedHash = PhysicsStateHashProver.normalizeStateHashHex(proof.stateHashHex);
    const payload = this.payload(proof.frame, normalizedHash, proof.context);
    const expected = this.signPayload(payload);

    const expectedBytes = Buffer.from(expected, "hex");
    const actualBytes = Buffer.from(proof.signature, "hex");

    if (expectedBytes.length !== actualBytes.length) {
      return false;
    }

    return timingSafeEqual(expectedBytes, actualBytes);
  }

  public static normalizeStateHashHex(hash: bigint | number | string): string {
    if (typeof hash === "bigint") {
      return hash.toString(16).padStart(16, "0");
    }

    if (typeof hash === "number") {
      if (!Number.isFinite(hash) || hash < 0) {
        throw new Error(`Invalid numeric state hash: ${hash}`);
      }
      return BigInt(Math.trunc(hash)).toString(16).padStart(16, "0");
    }

    const normalized = hash.trim().toLowerCase().replace(/^0x/, "");
    if (!/^[0-9a-f]+$/.test(normalized)) {
      throw new Error(`Invalid state hash string: ${hash}`);
    }
    return normalized.padStart(16, "0");
  }

  private payload(frame: number, stateHashHex: string, context: string): string {
    return `${this.signerId}|${context}|${Math.trunc(frame)}|${stateHashHex}`;
  }

  private signPayload(payload: string): string {
    return createHmac("sha256", this.secret).update(payload).digest("hex");
  }
}