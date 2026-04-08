# truth-worldgen

Deterministic prompt-to-world generator for Truth Engine.

## What It Produces

- GLTF world asset
- metadata JSON with world id, prompt, seed, physics tags, and spawn points

## Modes

- standard: Prompt + seed -> Seedance-style video reference -> Blender export
- fast: Prompt + seed -> direct text-to-3d hint -> Blender export (no MP4 dependency)

## Quick Start

From the repository root:

```bash
python3 tools/truth-worldgen/truth_worldgen.py \
  --fast \
  --simulate \
  --prompt "Death Star trench at night with red laser fire" \
  --seed 4201337 \
  --output artifacts/worlds
```

This writes:

- artifacts/worlds/<world_id>.gltf
- artifacts/worlds/<world_id>.json

## Real Pipeline Setup

1. Install Blender and ensure it is on PATH or pass --blender-bin.
2. Set API keys as needed:

```bash
export SEEDANCE_API_KEY="..."
export T3D_API_KEY="..."
```

3. Run fast mode:

```bash
python3 tools/truth-worldgen/truth_worldgen.py \
  --fast \
  --prompt "Death Star trench at night with red laser fire and exploding TIEs" \
  --seed 4201337 \
  --output artifacts/worlds
```

4. Run standard mode:

```bash
python3 tools/truth-worldgen/truth_worldgen.py \
  --mode standard \
  --prompt "Death Star trench cinematic flythrough" \
  --seed 4201337 \
  --api-key "$SEEDANCE_API_KEY" \
  --output artifacts/worlds
```

## Useful Flags

- --simulate: skips external APIs and Blender, writes deterministic placeholder files
- --blender-bin: explicit Blender executable path
- --physics-tags: comma-separated metadata tags
- --spawn-point: x,y,z (repeatable)
- --output: output folder or explicit .gltf path

## Blender Scripts

- tools/truth-worldgen/blender_export.py
- tools/truth-worldgen/blender_fast_export.py

These scripts generate a deterministic trench-style scene from seed and export GLTF.
