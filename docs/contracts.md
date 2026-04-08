# The Rend Contracts

Status: Contract Set v1
Date: 2026-04-07

## Overview
This folder defines the minimum contracts needed to mirror the analyzed engine plus renderer pattern.

Schema files:
- shared/schemas/trace-v1.schema.json
- shared/schemas/boundary-frame-v1.schema.json
- shared/schemas/world-metadata-v1.schema.json

## 1) Trace Contract v1
Purpose:
- Replay payload exchanged from engine artifacts to renderer replay mode.

Required top-level fields:
- version
- seed
- frames
- tieCount
- trace

Trace frame minimum payload:
- frame
- xwing (object or null)
- ties
- torpedoes
- obstacles

## 2) BoundaryFrame Contract v1
Purpose:
- Future-proof intermediate for deterministic projection passes.

Required fields:
- version
- worldSeed
- frameNumber
- entities
- topologySignature
- checksum

This contract should remain independent from any single renderer implementation.

## 3) World Metadata Contract v1
Purpose:
- Runtime ingest metadata from generation tools.

Required fields:
- world_id
- prompt
- seed
- mode
- boundary_controls
- topological_holographic_postprocess
- physics_bake
- generated_at

## Compatibility Policy
- Minor versions: additive only.
- Major versions: allow breaking changes with migration notes.
- Unknown fields: allowed unless explicitly rejected by strict runtime validators.

## Validation Policy
- Validate artifacts at engine ingest and at renderer replay load.
- Reject missing required fields.
- Log version and checksum details for debugging determinism drift.
