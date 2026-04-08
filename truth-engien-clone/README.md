# truth-engien

Truth Engine is a deterministic simulation workspace with three active layers:

- TypeScript runtime and engine orchestration in `src/`
- Go native physics and deterministic loop support in `go/`
- A universal kernel implementation in `universe.ts` that now powers the main runtime path

## What This Engine Can Do

- Run deterministic sensor-to-actuation logic for multiple industrial domains.
- Execute a full game-engine loop with entities, collisions, relay publishing, jobs, and assets.
- Serialize and replay full physics snapshots and input commands across TypeScript and Go.
- Verify deterministic parity frame by frame between the TS reference simulation and the Go native simulation.
- Sign per-frame physics hashes for anti-cheat and social-match proof workflows.

## Main Kernel

The project now uses the Universal kernel as the core simulation logic.

- Main runtime adapter: [src/runtime/kernel.ts](src/runtime/kernel.ts)
- Universal kernel implementation: [universe.ts](universe.ts)

The adapter keeps the existing public API stable while routing work into the universal kernel.

## Install

```bash
npm install
```

## Common Commands

TypeScript checks and demos:

```bash
npm run typecheck
npm run build
npm run demo:kernel
npm run demo:relay
npm run demo:engine
```

Deterministic replay and TS/Go parity:

```bash
npm run test:deterministic-replay
npm run verify:phase2
```

Go validation and demos:

```bash
cd go
go test ./...
go run ./cmd/truth-engien
go run ./cmd/physics-bridge
```

Full repository verification:

```bash
npm run verify:standalone
```

Procedural world generation (truth-worldgen):

```bash
npm run worldgen:help
npm run worldgen:fast:simulate
```

TruthForge architecture flow (direct text-to-3d):

```bash
npm run truthforge:help
npm run truthforge:simulate
npm run truthforge:skt:simulate

# Deterministic multi-agent robotic warfare RL env
npm run robowar:demo
npm run robowar:bridge
```

Tool docs:

- `tools/truth-worldgen/README.md`
- `tools/truthforge/README.md`
- `tools/rl/truthforge_war_rl.py`

## TruthForge-WarRL (PettingZoo-Compatible)

`TruthForge-WarRL` is a deterministic multi-agent robotic warfare environment layered on top of the existing deterministic scene and parity infrastructure.

- TypeScript env core: `src/rl/truth_robowar_env.ts`
- JSON-over-stdio bridge: `src/rl/robowar_bridge.ts`
- Python PettingZoo wrapper: `tools/rl/truthforge_war_rl.py`

Python wrapper usage:

```python
from tools.rl.truthforge_war_rl import TruthForgeWarRLEnv

env = TruthForgeWarRLEnv()
obs, info = env.reset(seed=42)
actions = {
	agent_id: {
		"thrustX": 0.0,
		"thrustY": 0.0,
		"thrustZ": 0.2,
		"torqueX": 0.0,
		"torqueY": 0.0,
		"torqueZ": 0.0,
		"headingTarget": 0.0,
		"fireWeapon": False,
		"switchTarget": False,
		"requestComms": False,
		"selfDestruct": False,
	}
	for agent_id in env.agents
}
obs, rewards, terminations, truncations, infos = env.step(actions)
env.close()
```

## How To Use The Engine

### 1. Run the kernel directly

Use the kernel when you want domain-specific physics and actuation logic without the full engine stack.

Example:

```ts
import { GameDomain, GameSimulationKernel } from "./src/runtime/kernel";

const kernel = new GameSimulationKernel();
kernel.seedDeterminism("truth-seed-1");

const result = await kernel.actuateFromSensor(GameDomain.STAR_HARVESTING, {
	raw: { input: 420, temp: 335 },
	deviceId: "sensor-1"
});
```

### 2. Run the full engine loop

Use the engine when you want entities, input handling, AI decisions, collisions, relay output, and rendering snapshots.

Example:

```ts
import { GameDomain } from "./src/runtime/kernel";
import { GameEngine } from "./src/engine/game-engine";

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
```

### 3. Use the TS <-> Go bridge

Use the bridge when you want the TS simulation and Go native simulation to share full state snapshots and input commands.

Bridge entrypoint:

```bash
cd go
go run ./cmd/physics-bridge
```

Bridge client:

- `src/engine/go-physics-bridge.ts`

### 4. Replay and verify parity

Use the replay suite when you want deterministic regression checks.

```bash
npm run test:deterministic-replay
```

This will:

- record a binary replay file in `artifacts/replay-inputs-v1.bin`
- replay the same input sequence in the TS reference simulation and Go native simulation
- assert state hash parity at every frame
- sign a physics hash proof for each frame

## Project Layout

- `src/runtime/kernel.ts`: main runtime adapter for the Universal kernel
- `src/runtime/prover.ts`: movement proofs and physics hash signing
- `src/runtime/relay.ts`: relay envelope and publish flow
- `src/engine/`: engine subsystems, bridge client, replay helpers
- `src/examples/`: runnable demos
- `src/tests/`: deterministic replay tests
- `go/core/`: native physics, hashing, and deterministic loop helpers
- `go/cmd/truth-engien/`: standalone Go simulation demo
- `go/cmd/physics-bridge/`: framed binary bridge server
- `universe.ts`: Universal kernel implementation
- `tools/truth-worldgen/`: deterministic prompt-to-world Python CLI + Blender scripts
- `tools/truthforge/`: TruthForge direct text-to-3d + ComfyUI + topology/holographic/physics-bake pipeline

## Notes

- The engine is deterministic by design, so the same inputs should produce the same hashes.
- The existing engine API is preserved through the runtime adapter, so existing imports should keep working.
- If you add new domains or sensor fields, update both the adapter and the bridge codecs together.
