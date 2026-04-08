import { RoboticAction, RoboticWarfareEnv } from "../rl/truth_robowar_env";

function randomAction(): RoboticAction {
  return {
    thrustX: Math.random() * 2 - 1,
    thrustY: Math.random() * 2 - 1,
    thrustZ: Math.random() * 2 - 1,
    torqueX: Math.random() * 2 - 1,
    torqueY: Math.random() * 2 - 1,
    torqueZ: Math.random() * 2 - 1,
    headingTarget: Math.random() * 2 - 1,
    fireWeapon: Math.random() < 0.1,
    switchTarget: Math.random() < 0.05,
    requestComms: Math.random() < 0.03,
    selfDestruct: false
  };
}

async function run(): Promise<void> {
  const env = new RoboticWarfareEnv({
    seed: 42,
    numBlue: 8,
    numRed: 12,
    maxFrames: 300,
    enableTruthForgeReset: false
  });

  const reset = await env.reset(42);
  let activeAgents = Object.keys(reset.observations);
  let totalReward = 0;

  for (let i = 0; i < 300 && activeAgents.length > 0; i++) {
    const actions = Object.fromEntries(activeAgents.map((id) => [id, randomAction()]));
    const step = env.step(actions);

    for (const value of Object.values(step.rewards)) {
      totalReward += value;
    }

    activeAgents = activeAgents.filter((id) => !step.terminations[id] && !step.truncations[id]);

    if (step.info.winner !== "none") {
      console.log(`Winner at frame ${step.info.frame}: ${step.info.winner}`);
      break;
    }
  }

  env.close();
  console.log(`RoboticWarfareEnv demo complete. cumulativeReward=${totalReward.toFixed(3)}`);
}

void run();
