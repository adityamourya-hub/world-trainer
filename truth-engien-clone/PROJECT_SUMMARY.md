# Truth Engine Project Summary (Actual Current Behavior)

Date: 2026-04-07
Scope: What the codebase currently does in practice, not roadmap intent.

## 1. What This Project Is

Truth Engine is a deterministic simulation workspace focused on:

- TypeScript simulation/runtime orchestration.
- Go native simulation and deterministic stepping.
- Deterministic replay, parity verification, and hash signing.
- A Star Wars trench-run gameplay simulation path.
- Experimental procedural world generation pipelines (truth-worldgen and TruthForge).

Primary workspace folders:

- truth-engien-clone: core engine/runtime/tooling code.
- renderer: standalone visualizer app used for live/replay trench rendering.

## 2. Core Runtime: What Is Running Today

### TypeScript Runtime and Engine

The TypeScript runtime provides:

- Kernel and relay/prover runtime exports.
- A game engine with entity/component systems.
- Deterministic parity and trench replay runners.
- CLI modes for parity checks and trench simulation.

Main entry points:

- src/index.ts
- src/cli.ts

Implemented CLI flows in src/cli.ts:

- parity mode: deterministic replay and optional signing.
- kernel-test mode: deterministic parity smoke path.
- starwars-trench mode: runs trench simulation loop and can emit trace JSON.
- verify-signed-snapshot / verify-signed-trench: signature verification commands.

### Engine Subsystems (Implemented)

From the internal checklist, these are implemented and wired:

- Object pooling and pooled vectors.
- Spatial partitioning (octree broadphase) + collision manager integration.
- Binary serializer and network packing hooks.
- Concurrency-limited job system.
- Asset pipeline queue with priority and lifecycle events.

Checklist source:

- check.md

### Go Native Layer

Go code currently provides:

- Deterministic standalone simulation demo.
- Framed binary physics bridge server.
- Core deterministic physics loop utilities.

Go command examples:

- go run ./cmd/truth-engien
- go run ./cmd/physics-bridge
- go test ./...

## 3. Determinism and Verification: Actual Status

Determinism verification is a real implemented concern, not a placeholder claim.

Current capabilities:

- TS deterministic replay tests.
- TS/Go parity verification at frame level.
- Signed snapshot/trench manifests.
- Go standalone determinism check comparing repeated runs.

Key scripts:

- npm run test:deterministic-replay
- npm run verify:phase2
- npm run verify:standalone
- npm run starwars:trench:parity
- npm run test:trench-parity-signing

## 4. Trench Gameplay Path: Actual Behavior

The trench scene simulation currently includes:

- X-Wing state update loop.
- TIE fighter updates and attacks.
- Proton torpedo updates and hit resolution.
- Procedural obstacle generation by seed.
- Exhaust-port objective and completion events.
- Snapshot-state export for trace/replay visualization.

Main scene file:

- src/scenes/trench-run.ts

Trace generation script:

- npm run starwars:trench:trace

Output artifact example:

- artifacts/trench-trace.json

## 5. Renderer Folder (Standalone Visual Layer)

The separate renderer folder contains a complete standalone browser renderer.

What it does now:

- Serves an interactive Three.js trench renderer.
- Supports live simulation mode.
- Supports replay mode by loading trench trace JSON from truth-engien-clone/artifacts.
- Includes keyboard controls and HUD.

Files:

- ../renderer/index.html
- ../renderer/app.js
- ../renderer/styles.css
- ../renderer/server.js
- ../renderer/README.md

This renderer is currently external to the main TS engine runtime process (it is a separate local app/server).

## 6. Procedural World Tools: Current Reality

There are two tools:

### A) truth-worldgen (legacy/parallel path)

Folder:

- tools/truth-worldgen

What it does:

- Deterministic world ID from prompt + seed.
- Standard mode with Seedance-style API adapter.
- Fast mode with direct text-to-3d hint path.
- Blender export scripts.
- Metadata JSON output.

Important reality:

- This path exists and runs.
- It has simulation mode and fallback behavior.
- It is not the final TruthForge architecture endpoint.

### B) TruthForge (new architecture-aligned path)

Folder:

- tools/truthforge

What it does now:

1. Accepts prompt+seed or .skt rule file.
2. Parses optional Sanskrit/transliteration boundary rules.
3. Runs direct text-to-3d provider stage (triposr/meshy/luma/mock interface).
4. Runs ComfyUI stage hook.
5. Computes deterministic topology/holographic postprocess metadata.
6. Runs Blender exporter (or placeholder path in simulate mode).
7. Runs physics-bake hook (or deterministic fallback metadata).
8. Writes GLTF + metadata JSON + baked map outputs.

Key files:

- tools/truthforge/truthforge.py
- tools/truthforge/sanskrit_parser.py
- tools/truthforge/blender_truthforge_export.py
- tools/truthforge/sample.skt

NPM scripts:

- npm run truthforge:help
- npm run truthforge:simulate
- npm run truthforge:skt:simulate

## 7. What Is Simulated vs Fully Wired

### Fully Implemented in Code

- Deterministic simulation and parity infrastructure.
- Trench simulation gameplay loop and trace generation.
- Standalone renderer app (live + replay modes).
- TruthForge pipeline scaffolding and deterministic metadata pipeline.
- Sanskrit parser baseline for boundary-rule extraction.

### Implemented as Interfaces/Hooks (Needs provider wiring)

- Direct text-to-3d provider adapter calls (real endpoint required).
- ComfyUI execution stage (real endpoint/workflow required).
- Optional physics bake command integration.

### Not Yet Fully Integrated Into Main Runtime Loop

- Automatic invocation of TruthForge from main TS runtime CLI modes.
- In-engine GLTF ingestion + runtime procedural world attachment path.
- Full cinematic holographic WebGPU runtime shader stack inside engine loop.
- Complete production topological pipeline with full gudhi workflow (current behavior uses deterministic fallback and optional gudhi detection).

## 8. Actual Output Artifacts Being Produced

Current generated artifacts include:

- Deterministic replay and signed snapshots in artifacts/.
- Trench trace JSON for visual replay.
- TruthForge/truth-worldgen generated world GLTF files and metadata in artifacts/worlds/.
- Simulated baked map files in world-specific maps folders when running simulate flows.

## 9. How To Run the Real Current System

From truth-engien-clone:

1) Install and verify runtime

- npm install
- npm run verify:standalone

2) Run trench sim and generate trace

- npm run starwars:trench:trace

3) Run standalone renderer (from ../renderer)

- node server.js
- Open http://localhost:4180/
- Open http://localhost:4180/?replay=1

4) Run TruthForge architecture path (simulate)

- npm run truthforge:simulate
- npm run truthforge:skt:simulate

## 10. Bottom Line

This repository is already a deterministic simulation engine with working TS+Go parity, signing, and trench gameplay simulation. It also contains two generation pipelines, with TruthForge now representing the architecture-aligned path for direct text-to-3d + optional Sanskrit boundary control + staged export metadata.

The biggest remaining work is integration depth: wiring real external provider endpoints/workflows and attaching generated worlds directly into the runtime game loop without manual hops.
