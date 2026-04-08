import { PhysicsStateHashProof, PhysicsStateHashProver, PlayerActionTrace } from "../runtime/prover";
import { EdgeDeviceAIFlow, RelayEnvelope } from "../runtime/relay";
import { BinaryPacketSizes, NetworkSnapshotBinaryCodec, TraceBinaryCodec } from "./binary-serializer";
import { EventManager } from "./event-manager";
import { EntityId, NetworkSnapshot } from "./types";

export interface ProofSubmitResult {
  accepted: boolean;
  envelope: RelayEnvelope;
}

export class NetworkManager {
  private readonly authoritative = new Map<EntityId, NetworkSnapshot>();
  private readonly physicsCommitments = new Map<number, PhysicsStateHashProof>();
  private readonly traceCodec = new TraceBinaryCodec();
  private readonly snapshotCodec = new NetworkSnapshotBinaryCodec();

  constructor(
    private readonly flow: EdgeDeviceAIFlow,
    private readonly events: EventManager,
    private readonly physicsHashProver?: PhysicsStateHashProver
  ) {}

  public async submitTrace(trace: PlayerActionTrace, entityId: EntityId, frame: number): Promise<ProofSubmitResult> {
    const packedTrace = this.traceCodec.serialize(trace);
    this.events.emitDeferred("network.trace.packed", {
      entityId,
      byteLength: packedTrace.byteLength,
      targetBytes: BinaryPacketSizes.trace
    }, frame);

    const envelope = await this.flow.proveAndRelay(trace);
    const accepted = envelope.payload.proof.isPhysicallyReal;

    this.events.emitDeferred(
      accepted ? "network.proof.accepted" : "network.proof.rejected",
      { entityId, envelope },
      frame
    );

    return { accepted, envelope };
  }

  public setAuthoritative(snapshot: NetworkSnapshot): void {
    this.authoritative.set(snapshot.entityId, snapshot);

    const packedSnapshot = this.snapshotCodec.serialize(snapshot);
    this.events.emitDeferred("network.snapshot.packed", {
      entityId: snapshot.entityId,
      frame: snapshot.frame,
      byteLength: packedSnapshot.byteLength,
      targetBytes: BinaryPacketSizes.snapshot
    }, snapshot.frame);
  }

  public getAuthoritative(entityId: EntityId): NetworkSnapshot | undefined {
    return this.authoritative.get(entityId);
  }

  public reconcilePrediction(predicted: NetworkSnapshot): NetworkSnapshot {
    const authoritative = this.authoritative.get(predicted.entityId);
    if (!authoritative) {
      return predicted;
    }

    const delta = Math.abs(predicted.state.primaryValue - authoritative.state.primaryValue);
    if (delta > 1e-3) {
      this.events.emitDeferred("network.rollback", {
        entityId: predicted.entityId,
        predicted,
        authoritative
      }, predicted.frame);
      return authoritative;
    }

    return predicted;
  }

  public serializeSnapshot(snapshot: NetworkSnapshot): Uint8Array {
    return this.snapshotCodec.serialize(snapshot);
  }

  public deserializeSnapshot(bytes: Uint8Array): NetworkSnapshot {
    return this.snapshotCodec.deserialize(bytes);
  }

  public signPhysicsStateHash(frame: number, stateHash: bigint | number | string, context = "social-match-v1"): PhysicsStateHashProof {
    if (!this.physicsHashProver) {
      throw new Error("Physics hash prover is not configured for NetworkManager.");
    }

    const proof = this.physicsHashProver.sign(frame, stateHash, context);
    this.physicsCommitments.set(frame, proof);

    this.events.emitDeferred("network.physics.hash.signed", {
      frame,
      stateHashHex: proof.stateHashHex,
      signerId: proof.signerId
    }, frame);

    return proof;
  }

  public verifyPhysicsStateProof(proof: PhysicsStateHashProof): boolean {
    if (!this.physicsHashProver) {
      return false;
    }

    const valid = this.physicsHashProver.verify(proof);
    this.events.emitImmediate(
      valid ? "network.physics.hash.verified" : "network.physics.hash.invalid",
      {
        frame: proof.frame,
        stateHashHex: proof.stateHashHex,
        signerId: proof.signerId
      },
      proof.frame
    );
    return valid;
  }

  public getPhysicsStateProof(frame: number): PhysicsStateHashProof | undefined {
    return this.physicsCommitments.get(frame);
  }
}
