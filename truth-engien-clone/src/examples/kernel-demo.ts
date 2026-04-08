import { GameDomain, GameSimulationKernel } from "../runtime/kernel";

async function main(): Promise<void> {
  const kernel = new GameSimulationKernel();
  kernel.seedDeterminism("truth-seed-1");

  const result = await kernel.actuateFromSensor(GameDomain.STAR_HARVESTING, {
    raw: {
      input: 420,
      temp: 335
    },
    deviceId: "sensor-1"
  });

  console.log(
    JSON.stringify(
      {
        domain: result.state.domain,
        stabilityIndex: Number(result.state.stabilityIndex.toFixed(4)),
        chiCredits: Number(result.chiCredits.toFixed(4)),
        isHonest: result.honesty.isHonest,
        commandIssued: Boolean(result.command)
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
