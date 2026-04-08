import { GameDomain, ShipState } from "../runtime/kernel";
import { PlayerActionTrace } from "../runtime/prover";
import { NetworkSnapshot } from "./types";

const DOMAIN_VALUES = Object.values(GameDomain);
const DOMAIN_TO_INDEX = new Map<GameDomain, number>(DOMAIN_VALUES.map((value, index) => [value, index]));

const SHIP_STATE_SIZE_BYTES = 62;
const NETWORK_SNAPSHOT_SIZE_BYTES = 70;
const TRACE_PACKET_SIZE_BYTES = 16;
const BRIDGE_HEADER_SIZE_BYTES = 8;
const PHYSICS_SNAPSHOT_BASE_SIZE_BYTES = 84;
const PHYSICS_BODY_SIZE_BYTES = 121;
const PHYSICS_INPUT_SIZE_BYTES = 57;
const PHYSICS_STEP_SIZE_BYTES = 12;
const PHYSICS_APPLY_RESULT_SIZE_BYTES = 1;
const MAX_BRIDGE_PAYLOAD_SIZE_BYTES = 16 * 1024 * 1024;

const MAX_SAFE_UINT64 = BigInt(Number.MAX_SAFE_INTEGER);
const MAX_SAFE_INT64 = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_INT64 = BigInt(Number.MIN_SAFE_INTEGER);

function hash32(input: string): number {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function optional(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  return value;
}

function toUint64(value: number): bigint {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Invalid uint64 value: ${value}`);
  }
  return BigInt(Math.trunc(value));
}

function toInt64(value: number): bigint {
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid int64 value: ${value}`);
  }
  return BigInt(Math.trunc(value));
}

function fromUint64(value: bigint): number {
  if (value > MAX_SAFE_UINT64) {
    throw new Error(`uint64 exceeds JS safe integer range: ${value.toString()}`);
  }
  return Number(value);
}

function fromInt64(value: bigint): number {
  if (value > MAX_SAFE_INT64 || value < MIN_SAFE_INT64) {
    throw new Error(`int64 exceeds JS safe integer range: ${value.toString()}`);
  }
  return Number(value);
}

export class ShipStateBinaryCodec {
  public serialize(state: ShipState): Uint8Array {
    const buffer = new ArrayBuffer(SHIP_STATE_SIZE_BYTES);
    const view = new DataView(buffer);

    const domainIndex = DOMAIN_TO_INDEX.get(state.domain) ?? 0;
    let flags = 0;
    if (state.energeticIntensity !== undefined) {
      flags |= 1;
    }
    if (state.coherenceScore !== undefined) {
      flags |= 2;
    }
    if (state.interactionFactor !== undefined) {
      flags |= 4;
    }

    view.setUint8(0, domainIndex);
    view.setUint8(1, flags);
    view.setFloat64(2, state.primaryValue, true);
    view.setFloat64(10, state.secondaryValue, true);
    view.setFloat64(18, state.thermalState, true);
    view.setFloat64(26, state.stabilityIndex, true);
    view.setFloat64(34, optional(state.energeticIntensity), true);
    view.setFloat64(42, optional(state.coherenceScore), true);
    view.setFloat64(50, state.timestamp, true);
    view.setFloat32(58, optional(state.interactionFactor), true);

    return new Uint8Array(buffer);
  }

  public deserialize(bytes: Uint8Array): ShipState {
    if (bytes.byteLength !== SHIP_STATE_SIZE_BYTES) {
      throw new Error(`Invalid ShipState packet size: expected ${SHIP_STATE_SIZE_BYTES}, got ${bytes.byteLength}`);
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const domain = DOMAIN_VALUES[view.getUint8(0)] ?? GameDomain.AI_NAVIGATION;
    const flags = view.getUint8(1);

    const energeticIntensity = view.getFloat64(34, true);
    const coherenceScore = view.getFloat64(42, true);
    const interactionFactor = view.getFloat32(58, true);

    return {
      domain,
      primaryValue: view.getFloat64(2, true),
      secondaryValue: view.getFloat64(10, true),
      thermalState: view.getFloat64(18, true),
      stabilityIndex: view.getFloat64(26, true),
      energeticIntensity: (flags & 1) !== 0 ? energeticIntensity : undefined,
      coherenceScore: (flags & 2) !== 0 ? coherenceScore : undefined,
      interactionFactor: (flags & 4) !== 0 ? interactionFactor : undefined,
      timestamp: view.getFloat64(50, true)
    };
  }
}

export class NetworkSnapshotBinaryCodec {
  constructor(private readonly shipStateCodec = new ShipStateBinaryCodec()) {}

  public serialize(snapshot: NetworkSnapshot): Uint8Array {
    const stateBytes = this.shipStateCodec.serialize(snapshot.state);
    const buffer = new ArrayBuffer(NETWORK_SNAPSHOT_SIZE_BYTES);
    const view = new DataView(buffer);

    view.setUint32(0, snapshot.entityId, true);
    view.setUint32(4, snapshot.frame, true);
    new Uint8Array(buffer, 8).set(stateBytes);

    return new Uint8Array(buffer);
  }

  public deserialize(bytes: Uint8Array): NetworkSnapshot {
    if (bytes.byteLength !== NETWORK_SNAPSHOT_SIZE_BYTES) {
      throw new Error(`Invalid snapshot packet size: expected ${NETWORK_SNAPSHOT_SIZE_BYTES}, got ${bytes.byteLength}`);
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const stateBytes = bytes.subarray(8, 8 + SHIP_STATE_SIZE_BYTES);

    return {
      entityId: view.getUint32(0, true),
      frame: view.getUint32(4, true),
      state: this.shipStateCodec.deserialize(stateBytes)
    };
  }
}

export class TraceBinaryCodec {
  public serialize(trace: PlayerActionTrace): Uint8Array {
    const buffer = new ArrayBuffer(TRACE_PACKET_SIZE_BYTES);
    const view = new DataView(buffer);

    view.setUint32(0, hash32(trace.modelHash), true);
    view.setUint32(4, Math.max(0, trace.tokenCount >>> 0), true);
    view.setFloat32(8, Math.max(0, trace.measuredKWh), true);
    view.setUint32(12, hash32(trace.deviceId), true);

    return new Uint8Array(buffer);
  }
}

export interface PhysicsVec3 {
  x: number;
  y: number;
  z: number;
}

export interface PhysicsSimulationConfig {
  dt: number;
  gravityConstant: number;
  softening: number;
  restitution: number;
  fractureEnergyThreshold: number;
  minFractureMass: number;
  positionCorrectionFactor: number;
  positionCorrectionSlop: number;
}

export interface PhysicsRigidBodySnapshot {
  id: number;
  mass: number;
  radius: number;
  position: PhysicsVec3;
  velocity: PhysicsVec3;
  angularVelocity: PhysicsVec3;
  inertiaTensorDiag: PhysicsVec3;
  fracturable: boolean;
  isStatic: boolean;
}

export interface PhysicsSnapshot {
  frame: number;
  stateHash: bigint;
  config: PhysicsSimulationConfig;
  bodies: PhysicsRigidBodySnapshot[];
}

export interface PhysicsInputCommand {
  frame: number;
  bodyId: number;
  impulse: PhysicsVec3;
  rebaseReferenceId: number;
  rebaseThreshold: number;
  applyImpulse: boolean;
  applyRebase: boolean;
}

export interface PhysicsStepRequest {
  stepCount: number;
  dt: number;
}

export interface PhysicsApplyResult {
  appliedImpulse: boolean;
  appliedRebase: boolean;
}

export enum BridgeMessageType {
  Init = 1,
  SetSnapshot = 2,
  GetSnapshot = 3,
  ApplyInput = 4,
  Step = 5,
  Ping = 6,
  Shutdown = 7
}

export enum BridgeStatus {
  OK = 0,
  Error = 1
}

export interface BridgeEnvelope {
  version: number;
  messageType: BridgeMessageType;
  status: BridgeStatus;
  requestId: number;
  body: Uint8Array;
}

export class PhysicsSnapshotBinaryCodec {
  public serialize(snapshot: PhysicsSnapshot): Uint8Array {
    const buffer = new ArrayBuffer(PHYSICS_SNAPSHOT_BASE_SIZE_BYTES + snapshot.bodies.length * PHYSICS_BODY_SIZE_BYTES);
    const view = new DataView(buffer);

    view.setBigUint64(0, toUint64(snapshot.frame), true);
    view.setBigUint64(8, snapshot.stateHash, true);
    view.setFloat64(16, snapshot.config.dt, true);
    view.setFloat64(24, snapshot.config.gravityConstant, true);
    view.setFloat64(32, snapshot.config.softening, true);
    view.setFloat64(40, snapshot.config.restitution, true);
    view.setFloat64(48, snapshot.config.fractureEnergyThreshold, true);
    view.setFloat64(56, snapshot.config.minFractureMass, true);
    view.setFloat64(64, snapshot.config.positionCorrectionFactor, true);
    view.setFloat64(72, snapshot.config.positionCorrectionSlop, true);
    view.setUint32(80, snapshot.bodies.length, true);

    let offset = PHYSICS_SNAPSHOT_BASE_SIZE_BYTES;
    for (const body of snapshot.bodies) {
      view.setBigInt64(offset, toInt64(body.id), true);
      offset += 8;
      view.setFloat64(offset, body.mass, true);
      offset += 8;
      view.setFloat64(offset, body.radius, true);
      offset += 8;

      view.setFloat64(offset, body.position.x, true);
      offset += 8;
      view.setFloat64(offset, body.position.y, true);
      offset += 8;
      view.setFloat64(offset, body.position.z, true);
      offset += 8;

      view.setFloat64(offset, body.velocity.x, true);
      offset += 8;
      view.setFloat64(offset, body.velocity.y, true);
      offset += 8;
      view.setFloat64(offset, body.velocity.z, true);
      offset += 8;

      view.setFloat64(offset, body.angularVelocity.x, true);
      offset += 8;
      view.setFloat64(offset, body.angularVelocity.y, true);
      offset += 8;
      view.setFloat64(offset, body.angularVelocity.z, true);
      offset += 8;

      view.setFloat64(offset, body.inertiaTensorDiag.x, true);
      offset += 8;
      view.setFloat64(offset, body.inertiaTensorDiag.y, true);
      offset += 8;
      view.setFloat64(offset, body.inertiaTensorDiag.z, true);
      offset += 8;

      let flags = 0;
      if (body.fracturable) {
        flags |= 1;
      }
      if (body.isStatic) {
        flags |= 2;
      }
      view.setUint8(offset, flags);
      offset += 1;
    }

    return new Uint8Array(buffer);
  }

  public deserialize(bytes: Uint8Array): PhysicsSnapshot {
    if (bytes.byteLength < PHYSICS_SNAPSHOT_BASE_SIZE_BYTES) {
      throw new Error(`Invalid physics snapshot packet size: expected at least ${PHYSICS_SNAPSHOT_BASE_SIZE_BYTES}, got ${bytes.byteLength}`);
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const bodyCount = view.getUint32(80, true);
    const expectedSize = PHYSICS_SNAPSHOT_BASE_SIZE_BYTES + bodyCount * PHYSICS_BODY_SIZE_BYTES;
    if (bytes.byteLength !== expectedSize) {
      throw new Error(`Invalid physics snapshot packet size: expected ${expectedSize}, got ${bytes.byteLength}`);
    }

    let offset = PHYSICS_SNAPSHOT_BASE_SIZE_BYTES;
    const bodies: PhysicsRigidBodySnapshot[] = [];
    for (let i = 0; i < bodyCount; i++) {
      const id = fromInt64(view.getBigInt64(offset, true));
      offset += 8;
      const mass = view.getFloat64(offset, true);
      offset += 8;
      const radius = view.getFloat64(offset, true);
      offset += 8;

      const position = {
        x: view.getFloat64(offset, true),
        y: view.getFloat64(offset + 8, true),
        z: view.getFloat64(offset + 16, true)
      };
      offset += 24;

      const velocity = {
        x: view.getFloat64(offset, true),
        y: view.getFloat64(offset + 8, true),
        z: view.getFloat64(offset + 16, true)
      };
      offset += 24;

      const angularVelocity = {
        x: view.getFloat64(offset, true),
        y: view.getFloat64(offset + 8, true),
        z: view.getFloat64(offset + 16, true)
      };
      offset += 24;

      const inertiaTensorDiag = {
        x: view.getFloat64(offset, true),
        y: view.getFloat64(offset + 8, true),
        z: view.getFloat64(offset + 16, true)
      };
      offset += 24;

      const flags = view.getUint8(offset);
      offset += 1;

      bodies.push({
        id,
        mass,
        radius,
        position,
        velocity,
        angularVelocity,
        inertiaTensorDiag,
        fracturable: (flags & 1) !== 0,
        isStatic: (flags & 2) !== 0
      });
    }

    return {
      frame: fromUint64(view.getBigUint64(0, true)),
      stateHash: view.getBigUint64(8, true),
      config: {
        dt: view.getFloat64(16, true),
        gravityConstant: view.getFloat64(24, true),
        softening: view.getFloat64(32, true),
        restitution: view.getFloat64(40, true),
        fractureEnergyThreshold: view.getFloat64(48, true),
        minFractureMass: view.getFloat64(56, true),
        positionCorrectionFactor: view.getFloat64(64, true),
        positionCorrectionSlop: view.getFloat64(72, true)
      },
      bodies
    };
  }
}

export class PhysicsInputCommandBinaryCodec {
  public serialize(command: PhysicsInputCommand): Uint8Array {
    const buffer = new ArrayBuffer(PHYSICS_INPUT_SIZE_BYTES);
    const view = new DataView(buffer);

    view.setBigUint64(0, toUint64(command.frame), true);
    view.setBigInt64(8, toInt64(command.bodyId), true);
    view.setFloat64(16, command.impulse.x, true);
    view.setFloat64(24, command.impulse.y, true);
    view.setFloat64(32, command.impulse.z, true);
    view.setBigInt64(40, toInt64(command.rebaseReferenceId), true);
    view.setFloat64(48, command.rebaseThreshold, true);

    let flags = 0;
    if (command.applyImpulse) {
      flags |= 1;
    }
    if (command.applyRebase) {
      flags |= 2;
    }
    view.setUint8(56, flags);

    return new Uint8Array(buffer);
  }

  public deserialize(bytes: Uint8Array): PhysicsInputCommand {
    if (bytes.byteLength !== PHYSICS_INPUT_SIZE_BYTES) {
      throw new Error(`Invalid physics input packet size: expected ${PHYSICS_INPUT_SIZE_BYTES}, got ${bytes.byteLength}`);
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const flags = view.getUint8(56);

    return {
      frame: fromUint64(view.getBigUint64(0, true)),
      bodyId: fromInt64(view.getBigInt64(8, true)),
      impulse: {
        x: view.getFloat64(16, true),
        y: view.getFloat64(24, true),
        z: view.getFloat64(32, true)
      },
      rebaseReferenceId: fromInt64(view.getBigInt64(40, true)),
      rebaseThreshold: view.getFloat64(48, true),
      applyImpulse: (flags & 1) !== 0,
      applyRebase: (flags & 2) !== 0
    };
  }
}

export class PhysicsStepRequestBinaryCodec {
  public serialize(request: PhysicsStepRequest): Uint8Array {
    const buffer = new ArrayBuffer(PHYSICS_STEP_SIZE_BYTES);
    const view = new DataView(buffer);
    view.setUint32(0, Math.max(1, request.stepCount >>> 0), true);
    view.setFloat64(4, request.dt, true);
    return new Uint8Array(buffer);
  }

  public deserialize(bytes: Uint8Array): PhysicsStepRequest {
    if (bytes.byteLength !== PHYSICS_STEP_SIZE_BYTES) {
      throw new Error(`Invalid physics step packet size: expected ${PHYSICS_STEP_SIZE_BYTES}, got ${bytes.byteLength}`);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
      stepCount: Math.max(1, view.getUint32(0, true)),
      dt: view.getFloat64(4, true)
    };
  }
}

export class PhysicsApplyResultBinaryCodec {
  public serialize(result: PhysicsApplyResult): Uint8Array {
    const buffer = new ArrayBuffer(PHYSICS_APPLY_RESULT_SIZE_BYTES);
    const view = new DataView(buffer);

    let flags = 0;
    if (result.appliedImpulse) {
      flags |= 1;
    }
    if (result.appliedRebase) {
      flags |= 2;
    }
    view.setUint8(0, flags);

    return new Uint8Array(buffer);
  }

  public deserialize(bytes: Uint8Array): PhysicsApplyResult {
    if (bytes.byteLength !== PHYSICS_APPLY_RESULT_SIZE_BYTES) {
      throw new Error(`Invalid physics apply-result packet size: expected ${PHYSICS_APPLY_RESULT_SIZE_BYTES}, got ${bytes.byteLength}`);
    }
    const flags = bytes[0] ?? 0;
    return {
      appliedImpulse: (flags & 1) !== 0,
      appliedRebase: (flags & 2) !== 0
    };
  }
}

export class BridgeEnvelopeCodec {
  public serialize(envelope: BridgeEnvelope): Uint8Array {
    const buffer = new ArrayBuffer(BRIDGE_HEADER_SIZE_BYTES + envelope.body.byteLength);
    const view = new DataView(buffer);

    view.setUint8(0, envelope.version);
    view.setUint8(1, envelope.messageType);
    view.setUint8(2, envelope.status);
    view.setUint8(3, 0);
    view.setUint32(4, envelope.requestId >>> 0, true);

    new Uint8Array(buffer, BRIDGE_HEADER_SIZE_BYTES).set(envelope.body);
    return new Uint8Array(buffer);
  }

  public deserialize(bytes: Uint8Array): BridgeEnvelope {
    if (bytes.byteLength < BRIDGE_HEADER_SIZE_BYTES) {
      throw new Error(`Invalid bridge envelope size: expected at least ${BRIDGE_HEADER_SIZE_BYTES}, got ${bytes.byteLength}`);
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const version = view.getUint8(0);
    if (version !== 1) {
      throw new Error(`Unsupported bridge protocol version: ${version}`);
    }

    return {
      version,
      messageType: view.getUint8(1) as BridgeMessageType,
      status: view.getUint8(2) as BridgeStatus,
      requestId: view.getUint32(4, true),
      body: bytes.subarray(BRIDGE_HEADER_SIZE_BYTES)
    };
  }
}

export function encodeLengthPrefixedPayload(payload: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + payload.byteLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, payload.byteLength, true);
  out.set(payload, 4);
  return out;
}

export function decodeLengthPrefixedPayload(buffer: Uint8Array): { payload: Uint8Array; bytesConsumed: number } | undefined {
  if (buffer.byteLength < 4) {
    return undefined;
  }

  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const payloadLength = view.getUint32(0, true);
  if (payloadLength <= 0 || payloadLength > MAX_BRIDGE_PAYLOAD_SIZE_BYTES) {
    throw new Error(`Invalid bridge payload length: ${payloadLength}`);
  }
  const total = 4 + payloadLength;

  if (buffer.byteLength < total) {
    return undefined;
  }

  return {
    payload: buffer.subarray(4, total),
    bytesConsumed: total
  };
}

export const BinaryPacketSizes = {
  shipState: SHIP_STATE_SIZE_BYTES,
  snapshot: NETWORK_SNAPSHOT_SIZE_BYTES,
  trace: TRACE_PACKET_SIZE_BYTES,
  bridgeHeader: BRIDGE_HEADER_SIZE_BYTES,
  physicsSnapshotBase: PHYSICS_SNAPSHOT_BASE_SIZE_BYTES,
  physicsBody: PHYSICS_BODY_SIZE_BYTES,
  physicsInput: PHYSICS_INPUT_SIZE_BYTES,
  physicsStep: PHYSICS_STEP_SIZE_BYTES,
  physicsApplyResult: PHYSICS_APPLY_RESULT_SIZE_BYTES
} as const;
