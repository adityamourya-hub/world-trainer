import { ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import path from "node:path";
import {
  BridgeEnvelope,
  BridgeEnvelopeCodec,
  BridgeMessageType,
  BridgeStatus,
  decodeLengthPrefixedPayload,
  encodeLengthPrefixedPayload,
  PhysicsApplyResult,
  PhysicsApplyResultBinaryCodec,
  PhysicsInputCommand,
  PhysicsInputCommandBinaryCodec,
  PhysicsSnapshot,
  PhysicsSnapshotBinaryCodec,
  PhysicsStepRequestBinaryCodec
} from "./binary-serializer";

interface PendingRequest {
  resolve: (value: Uint8Array) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
  expectedType: BridgeMessageType;
}

export interface GoPhysicsBridgeOptions {
  goExecutable?: string;
  goArgs?: string[];
  goWorkingDirectory?: string;
  requestTimeoutMs?: number;
}

export class GoPhysicsBridgeClient {
  private child: ChildProcessWithoutNullStreams | undefined;
  private readonly envelopeCodec = new BridgeEnvelopeCodec();
  private readonly snapshotCodec = new PhysicsSnapshotBinaryCodec();
  private readonly inputCodec = new PhysicsInputCommandBinaryCodec();
  private readonly stepCodec = new PhysicsStepRequestBinaryCodec();
  private readonly applyCodec = new PhysicsApplyResultBinaryCodec();

  private requestCounter = 1;
  private readBuffer: Uint8Array = new Uint8Array(0);
  private readonly pending = new Map<number, PendingRequest>();
  private readonly stderrLines: string[] = [];

  constructor(private readonly options: GoPhysicsBridgeOptions = {}) {}

  public async start(initialSnapshot?: PhysicsSnapshot): Promise<void> {
    if (this.child) {
      return;
    }

    const goExecutable = this.options.goExecutable ?? "go";
    const goArgs = this.options.goArgs ?? ["run", "./cmd/physics-bridge"];
    const goWorkingDirectory = this.options.goWorkingDirectory ?? path.resolve(process.cwd(), "go");
    const goFlags = process.env.GOFLAGS ?? "-tags=deterministic";

    this.child = spawn(goExecutable, goArgs, {
      cwd: goWorkingDirectory,
      env: {
        ...process.env,
        GOFLAGS: goFlags
      },
      stdio: ["pipe", "pipe", "pipe"]
    });

    this.child.stdout.on("data", (chunk: Buffer) => {
      this.onStdoutChunk(Uint8Array.from(chunk));
    });

    this.child.stderr.on("data", (chunk: Buffer) => {
      this.stderrLines.push(chunk.toString("utf8"));
      if (this.stderrLines.length > 200) {
        this.stderrLines.shift();
      }
    });

    this.child.on("error", (error) => {
      this.failAllPending(new Error(`Go bridge process error: ${error.message}`));
    });

    this.child.on("exit", (code, signal) => {
      this.child = undefined;
      const details = this.stderrLines.join("").trim();
      const suffix = details.length > 0 ? `\n${details}` : "";
      this.failAllPending(new Error(`Go bridge exited (code=${code ?? -1}, signal=${signal ?? "none"})${suffix}`));
    });

    await this.initialize(initialSnapshot);
  }

  public isRunning(): boolean {
    return Boolean(this.child && !this.child.killed);
  }

  public async initialize(initialSnapshot?: PhysicsSnapshot): Promise<PhysicsSnapshot> {
    const body = initialSnapshot ? this.snapshotCodec.serialize(initialSnapshot) : new Uint8Array(0);
    const responseBody = await this.send(BridgeMessageType.Init, body);
    return this.snapshotCodec.deserialize(responseBody);
  }

  public async setSnapshot(snapshot: PhysicsSnapshot): Promise<PhysicsSnapshot> {
    const body = this.snapshotCodec.serialize(snapshot);
    const responseBody = await this.send(BridgeMessageType.SetSnapshot, body);
    return this.snapshotCodec.deserialize(responseBody);
  }

  public async getSnapshot(): Promise<PhysicsSnapshot> {
    const responseBody = await this.send(BridgeMessageType.GetSnapshot, new Uint8Array(0));
    return this.snapshotCodec.deserialize(responseBody);
  }

  public async applyInput(command: PhysicsInputCommand): Promise<PhysicsApplyResult> {
    const body = this.inputCodec.serialize(command);
    const responseBody = await this.send(BridgeMessageType.ApplyInput, body);
    return this.applyCodec.deserialize(responseBody);
  }

  public async step(stepCount = 1, dt = 0): Promise<PhysicsSnapshot> {
    const body = this.stepCodec.serialize({ stepCount, dt });
    const responseBody = await this.send(BridgeMessageType.Step, body);
    return this.snapshotCodec.deserialize(responseBody);
  }

  public async ping(): Promise<PhysicsSnapshot> {
    const responseBody = await this.send(BridgeMessageType.Ping, new Uint8Array(0));
    return this.snapshotCodec.deserialize(responseBody);
  }

  public async shutdown(): Promise<void> {
    if (!this.child) {
      return;
    }

    try {
      await this.send(BridgeMessageType.Shutdown, new Uint8Array(0));
    } catch {
      // Ignore request failure and force stop below.
    }

    this.child.kill();
    this.child = undefined;
    this.readBuffer = new Uint8Array(0);
  }

  private async send(messageType: BridgeMessageType, body: Uint8Array): Promise<Uint8Array> {
    if (!this.child) {
      throw new Error("Go bridge process is not running. Call start() first.");
    }

    const requestId = this.requestCounter++;
    const envelope: BridgeEnvelope = {
      version: 1,
      messageType,
      status: BridgeStatus.OK,
      requestId,
      body
    };

    const payload = encodeLengthPrefixedPayload(this.envelopeCodec.serialize(envelope));
    const timeoutMs = this.options.requestTimeoutMs ?? 15000;

    const responsePromise = new Promise<Uint8Array>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`Go bridge request timed out (${timeoutMs}ms), messageType=${messageType}`));
      }, timeoutMs);

      this.pending.set(requestId, {
        resolve,
        reject,
        timeout,
        expectedType: messageType
      });
    });

    await new Promise<void>((resolve, reject) => {
      this.child!.stdin.write(payload, (error) => {
        if (error) {
          const pending = this.pending.get(requestId);
          if (pending) {
            clearTimeout(pending.timeout);
            this.pending.delete(requestId);
          }
          reject(new Error(`Failed to write request to Go bridge: ${error.message}`));
          return;
        }
        resolve();
      });
    });

    return responsePromise;
  }

  private onStdoutChunk(chunk: Uint8Array): void {
    this.readBuffer = concatBytes(this.readBuffer, chunk);

    while (true) {
      let decoded;
      try {
        decoded = decodeLengthPrefixedPayload(this.readBuffer);
      } catch (error) {
        this.readBuffer = new Uint8Array(0);
        this.failAllPending(new Error(`Malformed bridge frame: ${(error as Error).message}`));
        return;
      }
      if (!decoded) {
        break;
      }

      this.readBuffer = this.readBuffer.subarray(decoded.bytesConsumed);

      let envelope: BridgeEnvelope;
      try {
        envelope = this.envelopeCodec.deserialize(decoded.payload);
      } catch (error) {
        this.failAllPending(new Error(`Invalid bridge envelope: ${(error as Error).message}`));
        return;
      }

      const pending = this.pending.get(envelope.requestId);
      if (!pending) {
        continue;
      }
      clearTimeout(pending.timeout);
      this.pending.delete(envelope.requestId);

      if (envelope.messageType !== pending.expectedType) {
        pending.reject(new Error(`Unexpected bridge response type: expected=${pending.expectedType} got=${envelope.messageType}`));
        continue;
      }

      if (envelope.status === BridgeStatus.Error) {
        const details = Buffer.from(envelope.body).toString("utf8");
        pending.reject(new Error(`Go bridge error for message ${envelope.messageType}: ${details}`));
        continue;
      }

      pending.resolve(envelope.body);
    }
  }

  private failAllPending(error: Error): void {
    for (const [requestId, pending] of this.pending) {
      clearTimeout(pending.timeout);
      pending.reject(new Error(`${error.message} (requestId=${requestId})`));
    }
    this.pending.clear();
  }
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}
