#!/usr/bin/env python3
"""TruthForge Blender exporter for deterministic trench-like worlds."""

from __future__ import annotations

import importlib
import random
import sys
from pathlib import Path

bpy = importlib.import_module("bpy")


def parse_args(argv: list[str]) -> tuple[str, int, Path, str, float, int]:
    if "--" not in argv:
        raise SystemExit("Expected args after '--'")

    values = argv[argv.index("--") + 1 :]
    if len(values) < 3:
        raise SystemExit(
            "Usage: blender --background --python blender_truthforge_export.py -- '<prompt>' <seed> <output.gltf> [mesh_hint] [lensing_strength] [topological_voids]"
        )

    prompt = values[0]
    seed = int(values[1])
    output_path = Path(values[2]).resolve()
    mesh_hint = values[3] if len(values) >= 4 else ""
    lensing_strength = float(values[4]) if len(values) >= 5 else 0.2
    topological_voids = int(values[5]) if len(values) >= 6 else 8

    return prompt, seed, output_path, mesh_hint, lensing_strength, max(1, topological_voids)


def clear_scene() -> None:
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)

    for collection in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for item in list(collection):
            if item.users == 0:
                collection.remove(item)


def new_material(name: str, color: tuple[float, float, float, float], roughness: float, metallic: float):
    material = bpy.data.materials.new(name=name)
    material.use_nodes = True
    bsdf = material.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return material


def set_material(obj, material) -> None:
    if len(obj.data.materials) == 0:
        obj.data.materials.append(material)
    else:
        obj.data.materials[0] = material


def build_scene(prompt: str, seed: int, mesh_hint: str, lensing_strength: float, topological_voids: int) -> None:
    rng = random.Random(seed)

    base_color = (
        0.22 + rng.random() * 0.2,
        0.26 + rng.random() * 0.2,
        0.38 + rng.random() * 0.2,
        1.0,
    )

    floor_mat = new_material("TruthFloor", base_color, roughness=0.9, metallic=0.12)
    wall_mat = new_material("TruthWall", (0.34, 0.4, 0.58, 1.0), roughness=0.77, metallic=0.24)
    accent_mat = new_material("TruthAccent", (0.88, 0.25, 0.2, 1.0), roughness=0.42, metallic=0.64)

    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    floor.scale = (460.0, 46.0, 1.0)
    floor.name = "TruthForgeFloor"
    set_material(floor, floor_mat)

    wall_count = 170
    spacing = 5.2
    for index in range(wall_count):
        x = (index - wall_count / 2) * spacing
        for side in (-1, 1):
            y = side * 20.5 + rng.uniform(-1.8, 1.8)
            height = 5.0 + rng.uniform(0.0, 9.0)
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(x, y, height * 0.5))
            wall = bpy.context.active_object
            wall.scale = (2.4, 2.1, height * 0.5)
            set_material(wall, wall_mat)

    # Topological void proxies: deterministic set of trench cutouts.
    for _ in range(topological_voids):
        x = rng.uniform(-390.0, 390.0)
        y = rng.uniform(-10.0, 10.0)
        z = rng.uniform(1.0, 7.0)
        radius = rng.uniform(0.5, 1.5)
        depth = rng.uniform(1.5, 5.0)
        bpy.ops.mesh.primitive_torus_add(
            major_radius=radius,
            minor_radius=max(0.15, radius * 0.27),
            location=(x, y, z),
            rotation=(rng.random() * 3.14, rng.random() * 3.14, rng.random() * 3.14),
        )
        torus = bpy.context.active_object
        set_material(torus, accent_mat)
        torus.scale = (1.0, 1.0, max(0.4, depth * 0.15))

    # Dynamic obstacles with mild field-like offsets.
    for _ in range(140):
        x = rng.uniform(-400.0, 400.0)
        y = rng.uniform(-13.0, 13.0)
        z = rng.uniform(1.0, 8.5)
        size = rng.uniform(0.2, 1.0)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=size, location=(x, y, z))
        obstacle = bpy.context.active_object
        set_material(obstacle, accent_mat)

    bpy.ops.object.light_add(type="SUN", location=(40.0, -120.0, 130.0))
    sun = bpy.context.active_object
    sun.data.energy = 3.2 + lensing_strength * 2.1

    bpy.ops.object.light_add(type="POINT", location=(0.0, 0.0, 24.0))
    point = bpy.context.active_object
    point.data.energy = 200.0 + lensing_strength * 180.0
    point.data.color = (0.8 + lensing_strength * 0.1, 0.3, 0.24)

    bpy.ops.object.camera_add(location=(-240.0, -100.0, 52.0), rotation=(1.18, 0.0, -1.1))
    camera = bpy.context.active_object
    bpy.context.scene.camera = camera

    scene = bpy.context.scene
    scene["truthforge_prompt"] = prompt
    scene["truthforge_seed"] = seed
    scene["truthforge_mesh_hint"] = mesh_hint
    scene["truthforge_lensing_strength"] = lensing_strength
    scene["truthforge_topological_voids"] = topological_voids


def export_scene(output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        check_existing=False,
        export_format="GLTF_SEPARATE",
        export_apply=True,
        export_yup=True,
    )


def main(argv: list[str]) -> int:
    prompt, seed, output_path, mesh_hint, lensing_strength, topological_voids = parse_args(argv)
    clear_scene()
    build_scene(prompt, seed, mesh_hint, lensing_strength, topological_voids)
    export_scene(output_path)
    print(f"TruthForge exported: {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
