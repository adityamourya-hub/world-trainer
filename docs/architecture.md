# The Rend Architecture

Status: Baseline v1
Date: 2026-04-07

## Objective
Build a deterministic simulation and rendering stack with clear authority boundaries:
- Engine is the source of simulation truth.
- Renderer visualizes truth and replay artifacts.
- Generation tools produce seed-stable worlds and metadata.

## Component Responsibilities

### Engine
- Own fixed-step simulation and event ordering.
- Emit replay trace artifacts for visual playback.
- Produce signed verification outputs for replay authenticity.

### Renderer
- Consume engine artifacts for replay mode.
- Avoid simulation-authoritative logic in replay path.
- Surface verification state in HUD from signed data.

### Generation Tools
- Convert prompt or skt plus seed into GLTF plus metadata.
- Emit deterministic topology and field-control metadata.
- Preserve stable metadata keys for runtime ingestion.

## Runtime Flows

### Flow 1: Live
Engine simulation tick -> state stream -> renderer view

### Flow 2: Replay
Engine trace export -> signed manifest -> renderer replay -> verification badge

### Flow 3: Generated World
Prompt or skt plus seed -> generation pipeline -> gltf plus metadata -> engine load -> renderer render

## Non-Negotiable Constraints
- No runtime randomness in deterministic replay path.
- Schema versions are explicit and additive by default.
- Feature fallback always exists for low-end hardware.
- Renderer behavior must not change engine state.

## Build Sequence
1. Implement and validate Trace Contract v1.
2. Implement BoundaryFrame Contract v1 in engine serializer path.
3. Integrate renderer replay to schema-validated trace input.
4. Add first deterministic visual effect with strict performance budget.
5. Add metadata ingestion for topology and field channels.

## Acceptance
- Same seed and input sequence reproduces same replay output.
- Replay validity can be surfaced from signed data.
- Contract validation catches malformed artifacts before runtime.
