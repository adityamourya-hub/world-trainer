import { AIPlayerMovementProof, PlayerHonestyProver, PlayerActionTrace } from './prover';

export type RelayNetworkPath = 'starlink' | '5g' | 'public-internet';

export interface MQTTPublishClient {
  publish(topic: string, payload: string, options?: { qos?: 0 | 1 | 2; retain?: boolean }): Promise<void>;
}

export interface MQTTTransportConfig {
  brokerId: string;
  topicPrefix?: string;
  qos?: 0 | 1 | 2;
  retain?: boolean;
  networkPath?: RelayNetworkPath;
}

export interface RelayEnvelope {
  protocol: 'mqtt';
  brokerId: string;
  topic: string;
  sentAt: number;
  networkPath: RelayNetworkPath;
  deviceId: string;
  payload: {
    trace: Pick<PlayerActionTrace, 'modelHash' | 'tokenCount' | 'measuredKWh' | 'deviceId'>;
    proof: AIPlayerMovementProof;
  };
}

export class MQTTLightRelayNode {
  private readonly config: Required<Pick<MQTTTransportConfig, 'topicPrefix' | 'qos' | 'retain' | 'networkPath'>> & Pick<MQTTTransportConfig, 'brokerId'>;

  constructor(private readonly client: MQTTPublishClient, config: MQTTTransportConfig) {
    this.config = {
      brokerId: config.brokerId,
      topicPrefix: config.topicPrefix ?? 'truth/ai/proofs',
      qos: config.qos ?? 1,
      retain: config.retain ?? false,
      networkPath: config.networkPath ?? 'public-internet'
    };
  }

  public topicFor(deviceId: string): string {
    return `${this.config.topicPrefix}/${deviceId}`;
  }

  public async publishProof(trace: PlayerActionTrace, proof: AIPlayerMovementProof): Promise<RelayEnvelope> {
    const topic = this.topicFor(trace.deviceId);
    const envelope: RelayEnvelope = {
      protocol: 'mqtt',
      brokerId: this.config.brokerId,
      topic,
      sentAt: Date.now(),
      networkPath: this.config.networkPath,
      deviceId: trace.deviceId,
      payload: {
        trace: {
          modelHash: trace.modelHash,
          tokenCount: trace.tokenCount,
          measuredKWh: trace.measuredKWh,
          deviceId: trace.deviceId
        },
        proof
      }
    };

    await this.client.publish(
      topic,
      JSON.stringify(envelope),
      { qos: this.config.qos, retain: this.config.retain }
    );

    return envelope;
  }
}

export class EdgeDeviceAIFlow {
  constructor(
    private readonly prover: PlayerHonestyProver,
    private readonly relay: MQTTLightRelayNode
  ) {}

  public async proveAndRelay(trace: PlayerActionTrace): Promise<RelayEnvelope> {
    const proof = await this.prover.proveAI(trace);
    return this.relay.publishProof(trace, proof);
  }
}

export class InMemoryMQTTClient implements MQTTPublishClient {
  public readonly messages: Array<{ topic: string; payload: string; options?: { qos?: 0 | 1 | 2; retain?: boolean } }> = [];

  public async publish(topic: string, payload: string, options?: { qos?: 0 | 1 | 2; retain?: boolean }): Promise<void> {
    this.messages.push({ topic, payload, options });
  }
}
