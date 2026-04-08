# TruthForge

TruthForge is the direct text-to-3D pipeline aligned with your architecture:

1. Prompt + Seed or .skt file
2. Direct Text-to-3D provider call (TripoSR, Meshy, Luma, or mock)
3. Seeded ComfyUI stage
4. Topological + holographic post-process metadata
5. Physics bake stage
6. GLTF + metadata export

## Quick Start

From repository root:

```bash
python3 tools/truthforge/truthforge.py \
  --prompt "Death Star trench at night with red laser fire" \
  --seed 4201337 \
  --provider mock \
  --simulate \
  --output artifacts/worlds
```

## Sanskrit Rules Input

Create a .skt file:

```text
अवस्था(लेंस: 0.8)
विभाग(संख्या: 12)
मापन(excitation: 0.35)
```

Run:

```bash
python3 tools/truthforge/truthforge.py \
  --skt-file tools/truthforge/sample.skt \
  --seed 4201337 \
  --provider mock \
  --simulate \
  --output artifacts/worlds
```

## Provider Integration

- `--provider triposr|meshy|luma|mock`
- `--t3d-url` and `--api-key` for real provider endpoint
- `--comfyui-url` and `--comfyui-workflow` for ComfyUI stage

## Blender Export

For real mesh output, install Blender and run without `--simulate`.

Script used:
- `tools/truthforge/blender_truthforge_export.py`
