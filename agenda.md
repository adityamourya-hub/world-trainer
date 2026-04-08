# Truth Engine Frontier Renderer

Status: Draft v1.0  
Date: 2026-04-07  
Primary Goal: Build a deterministic, replayable renderer where visuals are generated from simulation-derived boundary rules, topological invariants, and coarse-grained field dynamics.

## Part A: Structured Design Document

## 1) Executive Summary
Truth Engine will render effects from forward simulation rules instead of hand-authored visual approximations. The renderer remains fully deterministic and replay-safe by deriving all visual outputs from simulation state, fixed-step solvers, and seeded generation.

Core principle: gameplay correctness first, visual sophistication second.

## 2) Problem Statement
Conventional rendering pipelines prioritize visual plausibility but can diverge from simulation truth, create non-reproducible effects, and increase authoring overhead.

We need a pipeline that:
- Produces physically coherent visuals from simulation state.
- Keeps deterministic parity across TS and Go paths.
- Scales to real-time gameplay budgets.
- Preserves current engine architecture with minimal breaking changes.

## 3) Scope
In scope:
- Holographic boundary projection pass.
- Topology-driven procedural geometry metadata.
- Low-resolution field simulation for plasma/shields/hyperspace-like effects.
- Deterministic asset generation path via truth-worldgen.
- Runtime integration in WebGPU/Three.js and existing Go job system.

Out of scope (for initial rollout):
- Full physically exact QFT solvers.
- Mandatory Sanskrit runtime scripting.
- Replacing existing gameplay systems.

## 4) Goals and Non-Goals
Goals:
- Deterministic rendering inputs and outputs per frame.
- Replay-perfect behavior under worldSeed + frameNumber.
- Additive integration with existing trench-run prototype.
- Mid-range GPU runtime overhead target: +1 to +4 ms/frame at 1080p.

Non-goals:
- Photorealism at any cost.
- Real-time heavy geometry reconstruction each frame.
- Toolchain lock-in to any single GenAI model vendor.

## 5) Design Principles
- Determinism is a hard constraint, not a preference.
- Game-first delivery: no renderer work blocks core playability.
- Heavy computation moves to generation or background jobs.
- Every new visual layer has a fallback mode.
- Data contracts between Go and TS are explicit and versioned.

## 6) High-Level Architecture

Simulation Bulk (Go physics + universe.ts kernel)
-> Boundary Encoder (state extraction + seed binding)
-> Projection Engine (holographic/topological/field passes)
-> Deterministic Assets + Uniform Buffers
-> Runtime Renderer (WebGPU/Three.js materials + post)
-> Final Pixels (replayable and hashable)

## 7) Component Design

### 7.1 Boundary Encoder
Responsibility:
- Extract per-frame compact rendering state from simulation entities.

Inputs:
- Entity positions, velocities, energy channels, collision/contact signals.
- worldSeed, frameNumber.

Outputs:
- BoundaryFrame payload used by projection passes.

Notes:
- Format must be stable and versioned to avoid replay drift.

### 7.2 Projection Engine
Responsibility:
- Transform boundary payload into renderable fields and controls.

Sub-passes:
- Holographic pass: geodesic-style lensing and caustic hints.
- Topological pass: invariant-driven placement/scatter metadata.
- Field pass: low-res reaction-diffusion or Klein-Gordon-like approximation.

Execution model:
- Pre-bake where possible.
- Background Go jobs for frame-window updates.
- Fixed iteration counts and deterministic stepping.

### 7.3 Asset Generation
Responsibility:
- Extend truth-worldgen fast path to emit GLTF + metadata.

Required metadata channels:
- topologicalInvariants
- holographicFieldTextureRefs
- fieldSolverParams
- fallbackProfile
- assetSeedHash

### 7.4 Runtime Renderer
Responsibility:
- Sample generated channels with lightweight shader logic.

Integration points:
- Existing asset loader for custom GLTF extras.
- New renderer uniforms for boundary/projection parameters.
- Quality tiers: Classic, Balanced, Holographic.

## 8) Data Contracts

### 8.1 BoundaryFrame (logical schema)
- version
- worldSeed
- frameNumber
- entities[]
- energyFieldGridRef
- topologySignature
- checksum

### 8.2 GLTF Metadata (logical schema)
- generatorVersion
- promptHash
- seed
- topology
- fieldTextures
- solverConfig
- fallback

Versioning policy:
- Additive fields only within a minor version.
- Breaking schema changes require major version bump and migration notes.

## 9) Determinism Contract
Rules:
- No runtime randomness in render path.
- Every iterative pass uses fixed timestep and fixed iteration count.
- Seed derivation is deterministic and auditable.
- Floating-point sensitivity is tested by parity suite.

Verification:
- Continue using compare-ts-go and sign-hashes.
- Extend parity tests to include visual metadata hashes.

## 10) Performance and Quality Targets
Runtime targets (1080p, mid-range GPU):
- Holographic pass: <= 1.5 ms
- Field pass: <= 1.5 ms
- Additional compositing/post: <= 1.0 ms
- Total added cost target: <= 4.0 ms

Memory targets:
- Added VRAM per scene: <= 256 MB for default profile.

Fallback behavior:
- If budget exceeded, downgrade profile automatically in order:
  1. Holographic -> Balanced
  2. Balanced -> Classic

## 11) Risks and Mitigations
Risk: Runtime budget overrun on lower-end GPUs.  
Mitigation: Pre-bake aggressively, enforce tiered quality profiles.

Risk: Determinism drift across platforms.  
Mitigation: strict fixed-step kernels, hash-gated CI checks.

Risk: Authoring complexity for new effects.  
Mitigation: preview tooling + metadata inspector.

Risk: Scope growth from optional Sanskrit layer.  
Mitigation: keep Sanskrit opt-in and generation-time first.

## 12) Success Metrics
- Playable trench-run remains stable and unaffected.
- Replay parity passes with new visual pipeline enabled.
- Visual mode switch works with no crash and no state corruption.
- At least one flagship effect (torpedo lensing or shield interference) shipped.

---

## Part B: Implementation Plan (Milestones and Tasks)

Cadence: 10 weeks, game-first, additive rollout.

## Milestone 0 (Week 0-1): Gameplay Baseline Lock
Objective: Protect core gameplay loop before renderer expansion.

Tasks:
- [ ] Freeze trench-run playable baseline and input handling.
- [ ] Capture deterministic replay golden files.
- [ ] Add CI guard that fails on replay hash drift.

Exit criteria:
- Trench-run is fully playable.
- Replay hash matches baseline across at least 3 runs.

## Milestone 1 (Week 1-2): Deterministic Worldgen Fast Path
Objective: Ship truth-worldgen fast deterministic metadata export.

Tasks:
- [ ] Implement truth-worldgen --fast without MP4 pipeline.
- [ ] Add topology extraction (gudhi/giotto-tda) into generation step.
- [ ] Export GLTF with new metadata channels.
- [ ] Add assetSeedHash and promptHash to metadata.
- [ ] Create one sample generated trench asset pack.

Exit criteria:
- Same prompt + seed yields byte-stable metadata outputs.
- Engine can load generated GLTF extras without regression.

## Milestone 2 (Week 3-4): Boundary Encoder and Holographic MVP
Objective: First deterministic holographic effect in runtime.

Tasks:
- [ ] Implement BoundaryFrame schema and serializer.
- [ ] Add TS/Go adapter for boundary payload generation.
- [ ] Build WebGPU compute shader MVP for lensing (fixed 8-16 steps).
- [ ] Pass boundary uniforms to renderer materials.
- [ ] Add debug overlay for boundary visualization.

Exit criteria:
- Torpedo/laser lensing visible and deterministic.
- Added frame cost stays within +2.0 ms in Balanced profile.

## Milestone 3 (Week 5-6): Field Simulation Effects
Objective: Add deterministic low-res field dynamics.

Tasks:
- [ ] Implement field grid solver pass (fixed-step).
- [ ] Add shield/plasma visual integration shaders.
- [ ] Pre-bake option for low-end profile.
- [ ] Extend replay hash checks to include field state fingerprints.

Exit criteria:
- Shield/plasma effects reproduce exactly in replay mode.
- Balanced profile remains within +3.5 ms total added cost.

## Milestone 4 (Week 7-8): Tooling and Authoring Support
Objective: Make pipeline usable by non-engine contributors.

Tasks:
- [ ] Add metadata inspector panel/debug view.
- [ ] Add quality profile toggles and fallback test coverage.
- [ ] Create authoring guide for prompt + seed workflow.
- [ ] Optional: add generation-time Sanskrit parser hook (disabled by default).

Exit criteria:
- Contributors can generate, inspect, and load assets end-to-end.
- Fallback profiles validated on at least two hardware tiers.

## Milestone 5 (Week 9-10): Hardening and Demo Package
Objective: Produce stable showcase build and documentation.

Tasks:
- [ ] Run performance sweeps and lock default quality thresholds.
- [ ] Add regression test pack for deterministic visuals.
- [ ] Prepare spectator replay mode for showcase.
- [ ] Publish internal release notes and known limitations.

Exit criteria:
- Demo build is stable for live showcase.
- Test suite passes including determinism, performance, and loading.

## Cross-Stream Task Board

Engine:
- [ ] Maintain fixed-step and deterministic ordering guarantees.
- [ ] Keep render additions isolated from gameplay simulation state.

Rendering:
- [ ] Implement tiered shader variants (Classic/Balanced/Holographic).
- [ ] Enforce per-pass GPU timing instrumentation.

Tooling:
- [ ] Automate metadata validation in CI.
- [ ] Add one-command generation and ingest workflow.

QA:
- [ ] Golden replay coverage for each new renderer feature.
- [ ] Hardware matrix test for fallback behavior.

## Delivery Checklist (Before Public Demo)
- [ ] Playable trench-run core loop.
- [ ] Deterministic replay and signed hash verification.
- [ ] At least two frontier effects active in Holographic mode.
- [ ] Balanced mode viable on mid-range GPU.
- [ ] Classic mode fallback verified on low-end hardware.

## Immediate Next Action
Start Milestone 0 and Milestone 1 in parallel, but do not allow renderer work to block gameplay completion.
