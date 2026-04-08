# Renderer Workspace

## Role
Replay-first visualization client.

## Rules
- Replay mode consumes engine artifacts only.
- Renderer must not mutate authoritative simulation state.
- Verification HUD is driven by signed manifest data.

## First Implementation Tasks
1. Load and validate trace payload against shared schema.
2. Render deterministic replay frames.
3. Surface signature and parity status in HUD.
