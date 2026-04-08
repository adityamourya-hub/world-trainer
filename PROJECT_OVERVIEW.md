# Truth Engine & The Rend: Project Overview

**Date:** April 7, 2026  
**Status:** Active Development (Core Simulation + Early Renderer Integration)

---

## What We Are Doing

We are building a **deterministic simulation and rendering stack** for gameplay that prioritizes:

1. **Simulation Truth** — Physics and gameplay correctness as the source of all truth
2. **Deterministic Replay** — Same seed + input sequence → identical visual output, always
3. **Verifiable Parity** — TS and Go implementations produce byte-identical results per frame
4. **Anti-Cheat & Proof** — HMAC-signed traces and hashed state chains for replay authenticity
5. **Visual Coherence** — Rendering derives from simulation state, not artist approximation

### Core Mission
**"Gameplay correctness first, visual sophistication second."**

We verify that every frame of the Star Wars trench-run simulation (X-Wing combat, TIE fighters, torpedoes, obstacles) produces the same physical state when run on TypeScript and Go implementations. The renderer then visualizes this deterministic truth without modifying engine state.

---

## What We Have Made

### 1. **Deterministic Simulation Engine** (truth-engien-clone)

#### Core Components
- **TypeScript Runtime** (`src/runtime/kernel.ts`, `src/index.ts`)
  - Universal kernel for physics, collision, and entity management
  - Relay system for inter-system communication
  - Prover subsystem for signature generation
  - CLI modes: parity checks, trench simulation, trace generation, snapshot verification

- **Go Native Physics Bridge** (`go/core/`, `go/cmd/physics-bridge/`)
  - Deterministic standalone physics simulation
  - Framed binary protocol for TS→Go communication
  - Full parity verification with per-frame hashing
  - Physics-auditor for honesty detection

- **Engine Subsystems** (Implemented & Wired)
  - Object pooling and pooled vectors (memory efficiency)
  - Spatial partitioning with octree broadphase
  - Collision manager integration
  - Binary serialization for network/storage
  - Concurrency-limited job system
  - Asset pipeline queue with lifecycle events

#### Trench Run Simulation (`src/scenes/trench-run.ts`)
- X-Wing player character with 6-DOF input control
- TIE fighter AI swarm (hostile, 5-20 per run)
- Proton torpedo ballistics and hit resolution
- Procedural obstacle generation by seed (32 dynamic obstacles)
- Exhaust-port target with completion detection
- Multi-agent support (demo: squad-based X-Wings + TIE swarms)
- Trace export for 480-frame replay sequences

### 2. **Deterministic Renderer** (the-rend)

#### Live Replay System
- Browser-based Canvas2D renderer with Three.js integration ready
- Loads signed trace artifacts from engine
- Plays back frame-by-frame with deterministic timestep
- HUD display of:
  - Current frame / total frames
  - X-Wing position and state
  - TIE fighter count and positions
  - Torpedo positions
  - Verification badges (seed, chain hash, HMAC signature, parity status)

#### Artifact Validation
- Trace schema validation (version, seed, frames, tieCount, trace array)
- Boundary frame validation (entity bounds, topology signatures)
- HMAC-SHA256 signature verification
- Chain hash auditing for integrity proof

#### Renderer Server
- Node.js Express server serving static HTML/JS/CSS
- Replay mode: loads artifacts from `engine/artifacts/`
- Live mode: connect to running simulation via bridge (future)

### 3. **Procedural World Generation**

#### TruthForge (Architecture-Aligned Path)
- **Input:** Prompt + seed, or .skt (Sanskrit boundary rule) file
- **Pipeline:**
  1. Prompt parsing + seed preparation
  2. Text-to-3D provider call (Triposr, Meshy, Luma, or mock)
  3. ComfyUI postprocessing stage (hooks ready, endpoints configurable)
  4. Deterministic metadata computation (topology, holographic refs)
  5. Blender GLTF export (or simulated output)
  6. Physics baking (or deterministic fallback metadata)
  7. Output: GLTF + metadata JSON + baked map files

#### truth-worldgen (Legacy Parallel Path)
- Deterministic world ID computation
- Seedance-compatible API adapter
- Direct text-to-3D hint mode
- Blender export scripts (functional)

### 4. **Verification & Signing Infrastructure**

#### Parity Verification (TS ↔ Go)
- Frame-by-frame state hash comparison
- Chain hashing (each frame hash includes prior frame, preventing tampering)
- Per-frame impulse and collision tracking
- Determinism tests comparing repeated runs of same seed

#### Signing & Anti-Cheat
- HMAC-SHA256 signing with configurable secret (`REND_SIGNING_SECRET`)
- Manifest generation with:
  - Version, seed, frame count, TIE count
  - Chain hash + payload hash
  - Frame-level hashes array
  - Signature over versioned signing input
  - Parity status field
- Signature verification on replay (badge shows PASS/FAIL)

#### Hashing Algorithm (FNV-64a + Quantization)
- Bodies sorted by ID (deterministic ordering)
- Position/velocity/angular-velocity quantized to int64
- Float→int64 quantization uses fixed scaling (1e9)
- Per-frame hashes chained into global chain hash
- Replay validator can detect tampered traces

---

## What Core Physics We Use

### Physics Simulation Model

#### Framework & Solver
- **Integrator:** Leapfrog (half-step velocity method)
  - Two acceleration passes per timestep: `v_mid = v_0 + 0.5*a_0*dt`, then `x = x + v_mid*dt`, then `v = v_mid + 0.5*a_1*dt`
  - Stable for gravity and rigid-body systems
  - Fixed timestep: 60 Hz (dt = 1/60 s)
  - Deterministic via quantized intermediate values

#### Force Model: N-Body Gravitational + Softening
- **Gravitational Acceleration:**
  ```
  a_i = sum_j ( gravityConstant * m_j * delta_ij / (r_ij^3 + softening^2)^0.5 )
  ```
- **Softening Parameter:** Prevents singularity at close range
  - Smooths potential near point masses
  - Default softening = 0.01 scale units
  - Softening² added to distance² before sqrt

#### Rigid Body State
- **Per-Body Attributes:**
  - id (unique entity identifier)
  - mass (kg equivalent, or static: invMass = 0)
  - radius (collision extent, stored but not used in force calculation)
  - position (Vec3: x, y, z)
  - velocity (Vec3: dx/dt, dy/dt, dz/dt)
  - angularVelocity (Vec3: rotation rates, currently not coupled to translation)
  - inertiaTensorDiag (Vec3: diagonal inertia tensor, infrastructure present)
  - fracturable (bool: subject to fracture during high-energy collisions)
  - isStatic (bool: immobile, infinite mass)

#### Collision & Contact Handling
- **Collision Detection:** Sphere-sphere (radius-based)
  - Octree broadphase spatial partitioning
  - Narrow-phase: distance ≤ r_i + r_j threshold
  - Collision pairs tracked with frame onset

- **Collision Response:** Kinetic restitution model (not fully coupled yet)
  - Restitution coefficient (default 0.12, low bounce)
  - Infrastructure for impulse application exists
  - Currently: impulses can be applied via commands, but auto-response incomplete

- **Fracture Model** (Procedural)
  - Fracture energy threshold: 1500 (configurable)
  - Minimum fracture mass: 0.5 scale units
  - When collision kinetic energy > threshold, fracturable bodies may splinter
  - Fragmentary bodies become new entities in next frame

#### Position Correction (Warmstart)
- **Penetration Slop:** 0.00001 (small allowed overlap)
- **Position Correction Factor:** 0.8
- Infrastructure in place; not active in current trench sim (relies on soft softening)

#### Simulation Configuration (Tunable Parameters)
```javascript
{
  dt: 1/60,                           // Timestep (seconds)
  gravityConstant: 0.05,              // Gravity coupling
  softening: 0.01,                    // Softening length scale
  restitution: 0.12,                  // Bounce coefficient
  fractureEnergyThreshold: 1500,      // Energy for fracture trigger
  minFractureMass: 0.5,               // Minimum mass to fragment
  positionCorrectionFactor: 0.8,      // Overlap correction blend
  positionCorrectionSlop: 0.00001     // Allowed penetration
}
```

### Determinism Contract

#### Key Guarantees
1. **Frame Determinism:** Same input sequence + same seed → identical frame state
2. **Parity Preservation:** TS and Go produce identical floating-point results
3. **Quantization Consistency:** Hashing uses 64-bit quantized floats (no lossy transcoding)
4. **Order Independence:** All accumulations sorted by entity ID before hashing
5. **Fixed-Step Only:** No variable timesteps; no mid-frame interpolation

#### Why Determinism Matters
- **Anti-Cheat:** Replay traces are cryptographically signed; tampering detectable
- **Replayability:** Match replays can be archived and replayed 10 years later identically
- **Verification:** Player disputes settled by re-running trace with public seed/inputs
- **Testing:** Determinism test suite catches floating-point divergence early

### Example: Trench Run Physics

#### Entities in Play
- **X-Wing (player):** mass ≈ 1.0, controllable, linear impulses from input
- **TIE Fighters:** mass ≈ 0.8, procedurally spawned, AI-driven, attacked by torpedoes
- **Proton Torpedoes:** mass ≈ 0.1, fast (high velocity), short lifespan, collision-triggered
- **Obstacles:** mass ≈ 5.0 (static or heavy), procedurally placed, collision geometry
- **Exhaust Port:** target volume, collision-triggers victory condition

#### Physics Loop Each Frame (60 Hz)
1. **Input Processing:** Player command → impulse on X-Wing velocity
2. **Acceleration Compute:** N-body gravity + softening
3. **Leapfrog Integration:**
   - Half-velocity update: `v_mid = v + 0.5*a*dt`
   - Position update: `x = x + v_mid*dt`
   - Re-compute accelerations
   - Half-velocity update: `v = v_mid + 0.5*a_new*dt`
4. **Collision Detection:** Broadphase (octree) → Narrow phase (sphere tests)
5. **State Hashing:** Sort bodies by ID, quantize, FNV-64a accumulation
6. **Frame Increment:** frame counter, snapshot storage for replay

#### Typical Metric
- Frame time budget: ~16.67 ms (60 Hz)
- Physics step: ~2-3 ms (N-body, collision, hash)
- Rendering (Canvas2D): ~5-8 ms
- Headroom: ~5 ms for tools/debugging

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    Deterministic Simulation                 │
│  TS (reference) ↔ Go (native) parity verification           │
├─────────────────────────────────────────────────────────────┤
│                                                               │
│  Trench Run Scene:                                           │
│  • X-Wing + TIE swarms                                       │
│  • Torpedoes, obstacles, exhaust port                        │
│  • N-body gravity + softening                                │
│  • Leapfrog integration (fixed 60 Hz timestep)               │
│                                                               │
├─────────────────────────────────────────────────────────────┤
│              Deterministic Trace Export                      │
│  trench-trace.json + boundary-frames.json                   │
│      + signed manifest (HMAC-SHA256, chain hash)             │
│                                                               │
├─────────────────────────────────────────────────────────────┤
│                   Replay Artifacts                           │
│  Schema-validated, checksum-verified inputs                 │
│                                                               │
├─────────────────────────────────────────────────────────────┤
│                    Renderer (Browser)                        │
│  • Canvas2D trench visualization                             │
│  • Frame-by-frame replay from trace                          │
│  • Verification badges (seed, hash, signature, parity)      │
│  • Ready for WebGPU/Three.js visual effects                   │
│                                                               │
└─────────────────────────────────────────────────────────────┘

     ↓ Future: TruthForge Generated Worlds

┌─────────────────────────────────────────────────────────────┐
│            Procedural World Generation                       │
│  Prompt + seed → Text-to-3D → ComfyUI → GLTF + metadata     │
│  Deterministic topology & holographic metadata injection    │
└─────────────────────────────────────────────────────────────┘
```

---

## Key Scripts & Running the System

### Generate Trench Trace
```bash
cd truth-engien-clone
npm install
npm run starwars:trench:trace -- --seed=42 --frames=480 --ties=5
# Output: engine/artifacts/trench-trace.json (+ manifest, boundary frames)
```

### Verify Parity (TS ↔ Go)
```bash
npm run verify:phase2
# Output: Frame-by-frame hash comparison, parity PASS/FAIL
```

### Run Standalone Renderer
```bash
cd ../the-rend
npm run renderer:serve
# Open http://localhost:4180
# Click "Replay Mode" to load and play trench-trace.json
```

### Generate Procedural World
```bash
cd truth-engien-clone
npm run truthforge:simulate -- --seed=123 --prompt="derelict space station"
# Output: artifacts/worlds/[world-id]/ (GLTF + metadata)
```

---

## Next Priorities

1. **Renderer Visual Integration**
   - Wire boundary encoder output into WebGPU/Three.js materials
   - Implement holographic pass (lensing caustics, 1.5ms budget)
   - Implement field simulation pass (reaction-diffusion, 1.5ms budget)

2. **World Generation Integration**
   - Connect TruthForge outputs to engine runtime loader
   - Auto-ingest GLTF + metadata on scene initialization

3. **Provider Wiring**
   - Real Triposr/Meshy/Luma text-to-3D endpoint connection
   - ComfyUI workflow integration (currently mocked)
   - Physics baking hooks (deterministic fallback ready)

4. **Anti-Cheat Hardening**
   - Extend trace signing to include visual metadata hashes
   - Client-side signature verification on replay badge
   - Tamper detection + reporting pipeline

---

**Built with:** TypeScript, Go, Canvas2D, Node.js, FNV-64a hashing, HMAC-SHA256 signing, deterministic N-body simulation

**Last Updated:** 2026-04-07








