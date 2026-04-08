#!/usr/bin/env python3
"""Seeded Blender export script for fast procedural world generation."""

from __future__ import annotations

import hashlib
import importlib
import random
import sys
from pathlib import Path

try:
    bpy = importlib.import_module("bpy")
except ModuleNotFoundError as error:
    raise RuntimeError("This script must run from Blender: blender --background --python blender_fast_export.py -- ...") from error


def parse_blender_args(argv: list[str]) -> tuple[str, int, Path, str]:
    if "--" not in argv:
        raise SystemExit("Expected arguments after '--'")

    user_args = argv[argv.index("--") + 1 :]
    if len(user_args) < 3:
        raise SystemExit(
            "Usage: blender --background --python blender_fast_export.py -- '<prompt>' <seed> <output.gltf> [mesh_hint]"
        )

    prompt = user_args[0]
    seed = int(user_args[1])
    output_path = Path(user_args[2]).resolve()
    mesh_hint = user_args[3] if len(user_args) >= 4 else ""
    return prompt, seed, output_path, mesh_hint


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    for data_collection in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for block in list(data_collection):
            if block.users == 0:
                data_collection.remove(block)


def color_from_prompt(prompt: str, seed: int) -> tuple[float, float, float, float]:
    digest = hashlib.sha256(f"{prompt}:{seed}".encode("utf-8")).digest()
    r = 0.2 + (digest[0] / 255.0) * 0.5
    g = 0.2 + (digest[1] / 255.0) * 0.5
    b = 0.2 + (digest[2] / 255.0) * 0.5
    return (r, g, b, 1.0)


def create_material(name: str, color: tuple[float, float, float, float], roughness: float, metallic: float):
    material = bpy.data.materials.new(name=name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return material


def set_material(obj, material) -> None:
    if not obj.data.materials:
        obj.data.materials.append(material)
    else:
        obj.data.materials[0] = material


def build_seeded_trench_scene(prompt: str, seed: int, mesh_hint: str) -> None:
    rng = random.Random(seed)
    base_color = color_from_prompt(prompt, seed)

    floor_material = create_material("TrenchFloor", base_color, roughness=0.88, metallic=0.15)
    wall_material = create_material(
        "TrenchWall",
        (min(base_color[0] + 0.1, 0.95), min(base_color[1] + 0.1, 0.95), min(base_color[2] + 0.1, 0.95), 1.0),
        roughness=0.75,
        metallic=0.25,
    )
    obstacle_material = create_material("TrenchObstacle", (0.82, 0.16, 0.14, 1.0), roughness=0.48, metallic=0.65)

    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 0.0, 0.0))
    trench_floor = bpy.context.active_object
    trench_floor.name = "TrenchFloor"
    trench_floor.scale = (420.0, 42.0, 1.0)
    set_material(trench_floor, floor_material)

    segment_count = 150
    spacing = 5.6
    for index in range(segment_count):
        x = (index - segment_count / 2) * spacing
        for side in (-1.0, 1.0):
            y = side * 19.0 + rng.uniform(-1.6, 1.6)
            height = 5.0 + rng.uniform(0.0, 8.0)
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y, height * 0.5))
            wall = bpy.context.active_object
            wall.scale = (2.6, 2.2, height * 0.5)
            set_material(wall, wall_material)

    for _ in range(120):
        x = rng.uniform(-380.0, 380.0)
        y = rng.uniform(-12.5, 12.5)
        z = rng.uniform(1.0, 6.0)
        radius = rng.uniform(0.25, 0.9)
        depth = rng.uniform(0.8, 3.2)
        bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, location=(x, y, z))
        obstacle = bpy.context.active_object
        set_material(obstacle, obstacle_material)

    bpy.ops.object.light_add(type="SUN", radius=1.0, location=(40.0, -80.0, 120.0))
    sun = bpy.context.active_object
    sun.data.energy = 4.5

    bpy.ops.object.light_add(type="POINT", radius=1.0, location=(0.0, 0.0, 20.0))
    point = bpy.context.active_object
    point.data.energy = 350.0
    point.data.color = (0.9, 0.25, 0.2)

    bpy.ops.object.camera_add(location=(-210.0, -90.0, 48.0), rotation=(1.18, 0.0, -1.1))
    camera = bpy.context.active_object
    bpy.context.scene.camera = camera

    scene = bpy.context.scene
    scene["truth_prompt"] = prompt
    scene["truth_seed"] = seed
    scene["truth_mesh_hint"] = mesh_hint


def export_scene(output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        check_existing=False,
        export_format="GLTF_SEPARATE",
        export_yup=True,
        export_apply=True,
    )


def main(argv: list[str]) -> int:
    prompt, seed, output_path, mesh_hint = parse_blender_args(argv)
    clear_scene()
    build_seeded_trench_scene(prompt, seed, mesh_hint)
    export_scene(output_path)
    print(f"Exported deterministic GLTF: {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
