export * from "./runtime/kernel";
export * from "./runtime/relay";
export * as ProverRuntime from "./runtime/prover";
export * as EngineRuntime from "./engine";
export * as RoboticWarfareRuntime from "./rl";

import { runCli } from "./cli";

if (require.main === module) {
	void runCli(process.argv.slice(2));
}
