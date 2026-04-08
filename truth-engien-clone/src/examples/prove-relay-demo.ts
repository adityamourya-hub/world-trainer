import { EdgeDeviceAIFlow, InMemoryMQTTClient, MQTTLightRelayNode } from "../runtime/relay";
import { PlayerHonestyProver } from "../runtime/prover";

async function main(): Promise<void> {
  const prover = new PlayerHonestyProver();
  const mqtt = new InMemoryMQTTClient();
  const relay = new MQTTLightRelayNode(mqtt, {
    brokerId: "local-broker",
    topicPrefix: "truth/ai/proofs"
  });

  const flow = new EdgeDeviceAIFlow(prover, relay);

  const envelope = await flow.proveAndRelay({
    modelHash: "model-1",
    tokenCount: 42,
    measuredKWh: 1.23,
    userWallet: "wallet-xyz",
    deviceId: "device-7"
  });

  console.log(
    JSON.stringify(
      {
        topic: envelope.topic,
        networkPath: envelope.networkPath,
        physicallyReal: envelope.payload.proof.isPhysicallyReal,
        receiptId: envelope.payload.proof.zkReceipt.receiptId,
        publishedMessages: mqtt.messages.length
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
