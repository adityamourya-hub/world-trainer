import readline from "node:readline";

import { RoboticAction, RoboticWarfareEnv, RoboticWarfareEnvConfig } from "./truth_robowar_env";

interface BridgeMessage {
  cmd: "init" | "reset" | "step" | "close";
  config?: RoboticWarfareEnvConfig;
  seed?: number;
  actions?: Record<string, RoboticAction>;
}

let env: RoboticWarfareEnv | null = null;

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity
});

rl.on("line", async (line: string) => {
  if (!line.trim()) {
    return;
  }

  try {
    const msg = JSON.parse(line) as BridgeMessage;

    if (msg.cmd === "init") {
      env = new RoboticWarfareEnv(msg.config ?? {});
      process.stdout.write(JSON.stringify({ ok: true, event: "initialized" }) + "\n");
      return;
    }

    if (!env) {
      process.stdout.write(JSON.stringify({ ok: false, error: "env-not-initialized" }) + "\n");
      return;
    }

    if (msg.cmd === "reset") {
      const out = await env.reset(msg.seed);
      process.stdout.write(JSON.stringify({
        ok: true,
        event: "reset",
        observations: serializeObservations(out.observations),
        info: out.info,
        possible_agents: env.possible_agents
      }) + "\n");
      return;
    }

    if (msg.cmd === "step") {
      const out = env.step(msg.actions ?? {});
      process.stdout.write(JSON.stringify({
        ok: true,
        event: "step",
        observations: serializeObservations(out.observations),
        rewards: out.rewards,
        terminations: out.terminations,
        truncations: out.truncations,
        info: out.info,
        agents: env.agents_live
      }) + "\n");
      return;
    }

    if (msg.cmd === "close") {
      env.close();
      process.stdout.write(JSON.stringify({ ok: true, event: "closed" }) + "\n");
      rl.close();
      return;
    }

    process.stdout.write(JSON.stringify({ ok: false, error: "unknown-command" }) + "\n");
  } catch (error) {
    process.stdout.write(JSON.stringify({
      ok: false,
      error: (error as Error).message
    }) + "\n");
  }
});

function serializeObservations(observations: Record<string, { vector: Float32Array }>): Record<string, { vector: number[] }> {
  const out: Record<string, { vector: number[] }> = {};
  for (const [k, v] of Object.entries(observations)) {
    out[k] = { vector: Array.from(v.vector) };
  }
  return out;
}
