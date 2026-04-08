# GoFly Web - Totally Different, Better, Easier Drone Playground

Controls = Pure Go (no Python anywhere)

Status: PyFly Web archived -> GoFly Web v1.0 Activated (2026-04-08)

## Execution Status
- [x] Target folder skeleton + contracts + JSON schemas (Trace v1, BoundaryFrame v1, World Metadata v1)
- [x] Engine trace emitter baseline (Go deterministic path)
- [x] Go WASM controls baseline added (`engine/go/cmd/gofly-wasm` + browser loader)
- [ ] Renderer replay validator
- [ ] Signed verification badge

## Team Consensus (Grok + elon + pat + pdeveloper)
Controls are Go-first. Python is removed from the product direction.

GoFly Web differentiators:
- Zero install browser runtime.
- Real Go control code.
- Deterministic Go simulation path.
- Web-native renderer and replay.
- Signed TRUTH VERIFIED workflow.

## Product Model
1. Left pane: live 3D simulation/replay view.
2. Right pane: Go editor and controls.
3. Engine + control runtime in Go (WASM in-browser for MVP).

## Current Technical Baseline
- Go emitter and artifact validation pipeline works.
- Go WASM runtime exports are available for browser control loop:
	- `goflyNew(seed)`
	- `goflyTakeoff(height)`
	- `goflyLand()`
	- `goflySetTarget(x, y, z)`
	- `goflyStep(dtMs)`
	- `goflyState()`
- JS loader for WASM runtime is available in renderer app.

## Build Commands
- Build Go trace artifacts: `npm run trace:emit:go`
- Validate artifacts: `npm run trace:validate`
- Build Go WASM control runtime: `npm run gofly:wasm:build`

## Immediate Next Step
Ship vertical path for GoFly Web MVP:
Go WASM controls -> renderer animation loop -> trace/replay validation -> signed badge.