#!/usr/bin/env python3
"""Seedance-oriented Blender export script for standard truth-worldgen mode."""

from __future__ import annotations

import hashlib
import importlib
import sys
from pathlib import Path

bpy = importlib.import_module("bpy")

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.append(str(SCRIPT_DIR))

from blender_fast_export import build_seeded_trench_scene, clear_scene, export_scene  # noqa: E402


def parse_blender_args(argv: list[str]) -> tuple[str, str, Path, int, str]:
    if "--" not in argv:
        raise SystemExit("Expected arguments after '--'")

    user_args = argv[argv.index("--") + 1 :]
    if len(user_args) < 3:
        raise SystemExit(
            "Usage: blender --background --python blender_export.py -- <video_path> <world_id> <output.gltf> [seed] [prompt]"
        )

    video_path = user_args[0]
    world_id = user_args[1]
    output_path = Path(user_args[2]).resolve()

    if len(user_args) >= 4:
        seed = int(user_args[3])
    else:
        seed = int(hashlib.sha256(world_id.encode("utf-8")).hexdigest()[:8], 16)

    prompt = user_args[4] if len(user_args) >= 5 else f"seedance-reference:{video_path}"
    return video_path, world_id, output_path, seed, prompt


def main(argv: list[str]) -> int:
    video_path, world_id, output_path, seed, prompt = parse_blender_args(argv)

    clear_scene()
    build_seeded_trench_scene(prompt=prompt, seed=seed, mesh_hint=video_path)
    scene = bpy.context.scene
    scene["truth_world_id"] = world_id
    scene["truth_video_reference"] = video_path
    export_scene(output_path)

    print(f"Exported deterministic GLTF: {output_path}")
    print(f"Video reference captured: {video_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
