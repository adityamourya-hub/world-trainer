# world-trainer: Truth Engine & The Rend

<!-- portfolio-context -->
**Research track — Verification.** Deterministic simulation, replay and cross-runtime consistency for reproducible engineering experiments. [Research index](https://github.com/adityamourya-hub).
<!-- /portfolio-context -->


A deterministic simulation and rendering stack: the same seed and inputs always give the same
frames, every frame is hashed into a chain, hashes can be HMAC-signed, and a TypeScript runtime is
checked frame by frame against a Go physics bridge. The renderer only draws simulation state; it
never changes it. Full write-up: [PROJECT_OVERVIEW.md](PROJECT_OVERVIEW.md) ·
[docs/architecture.md](docs/architecture.md) · [docs/contracts.md](docs/contracts.md).

## Demo: what runs today

Captured on 2026-12-12 on a clean Linux machine (Node 22, Go 1.24), CPU only.

**Determinism and integrity checks**: the `engine/` trace pipeline, a 720-frame replay where the
TypeScript runtime and the Go physics bridge agree on every frame, and a signed snapshot whose
tampered copy is rejected.

![Checks](docs/demo/checks.png)

**A trace from the Go engine** (`engine/go/cmd/trace-emitter`, seed 42, 480 frames), plotted point
for point by `scripts/demo/plot_trench_trace.py`. The player weaves through the procedurally placed
obstacles. In this trace the pursuers keep their spawn positions for the whole run (see below).

![Trench trace](docs/demo/trench_trace.png)

Known gaps found while making this demo:
- In the traces written by both `engine/go/cmd/trace-emitter` and truth-engien-clone's
  `starwars:trench:trace`, the pursuers (and, in the latter, the player too) never leave their
  frame-0 positions; only damage and torpedoes change.
- `engine/` (JS) and `engine/go` produce different traces for the same seed (different chain
  hashes). Byte-level TS↔Go parity is checked in `truth-engien-clone` (`test:deterministic-replay`),
  not between these two.

## Run it

```bash
npm run check:all                                    # engine/: trace -> validate -> determinism -> benchmark
cd truth-engien-clone && npm install
npm run test:deterministic-replay                    # TS runtime vs Go physics bridge, 720 frames
npm run test:parity-signing                          # HMAC-signed hashes, tamper detection
(cd go && go test ./...)
cd ../engine/go && go run ./cmd/trace-emitter --out=/tmp/trace
python3 ../../scripts/demo/plot_trench_trace.py /tmp/trace/trench-trace.json trench_trace.png
```

## Layout

| Path | What it is |
|---|---|
| `truth-engien-clone/` | TypeScript runtime + Go physics bridge, replay, signing, parity tests |
| `engine/` | Trace / boundary-frame contracts, JS sim core, Go engine and trace emitter |
| `renderer/`, `rend/` | Browser and Godot renderers, dashboards, SDK |
| `shared/` | Runtime schemas shared by engine and renderer |
| `scripts/` | Benchmarks, data generation, demo plotting |
