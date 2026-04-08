import { GameDomain } from "../runtime/kernel";
import { GameEngine } from "../engine/game-engine";

async function main(): Promise<void> {
  const engine = new GameEngine({ fixedTimestepMs: 10 });
  engine.createUserEntity({
    userId: "player-1",
    wallet: "wallet-very-long-address-001",
    deviceId: "device-player-1",
    role: "player"
  });

  engine.enqueueUserInput("player-1", {
    throttle: 0.72,
    pitch: 0.15,
    yaw: -0.1,
    roll: 0.05,
    domain: GameDomain.STAR_HARVESTING
  });

  await engine.runDeterministicFrames(4);
  const snapshot = engine.getSnapshot();

  console.log(JSON.stringify({
    frame: snapshot?.frame ?? 0,
    worldEntities: snapshot?.worldStates.size ?? 0,
    collisionCount: snapshot?.collisions.length ?? 0,
    relayPublishes: engine.getRelayPublishCount(),
    uiScreen: snapshot?.uiState.activeScreen ?? "n/a"
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
