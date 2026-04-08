# truth-engien Plan

Date: 2026-04-05
Status: Active

## Goal

Build a clean, deterministic engine workspace with clear layers:

1. Simulation kernel
2. Proof generation
3. Relay pipeline
4. Native acceleration

## Fresh Structure

- src/runtime/kernel.ts
- src/runtime/prover.ts
- src/runtime/relay.ts
- src/examples/
- go/core/
- go/cmd/truth-engien/
- rust/

## Commands

TypeScript:

npm install
npm run typecheck
npm run demo:kernel
npm run demo:relay

Go:

cd go
go test ./...
go run ./cmd/truth-engien

## Next Steps

1. Add CI job that runs `npm run verify:phase2` on every PR.
2. Add replay fixtures for collision/fracture-heavy scenarios.
3. Add transport adapter options (WASM/gRPC) behind the same bridge interface.
4. Expose authenticated remote bridge mode for LAN simulation shards.
5. Add a small HTTP adapter for prove-and-relay.

## Completed In This Migration

1. Moved TS runtime files into src/runtime/.
2. Moved Go core files into go/core/ and created go/go.mod.
3. Added Go loop-logic hooks for custom per-frame logic.
4. Added runnable TS and Go demos.
5. Removed stale legacy files so active development starts from a clean base.

## Completed In Phase 2 (TS <-> Go Hardening)

1. Added Go framed binary bridge endpoint in `go/cmd/physics-bridge`.
2. Added shared binary codecs for full physics snapshots and input commands.
3. Added TS bridge client process manager for deterministic local integration.
4. Added deterministic replay parity suite with per-frame TS/Go hash assertions.
5. Added per-frame physics hash proof signing/verification in `prover.ts` and network hooks.
