#!/usr/bin/env python3
"""TruthForge core pipeline (direct text-to-3D first, deterministic by seed)."""

from __future__ import annotations

import argparse
import hashlib
import importlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

from sanskrit_parser import BoundaryRules, derive_boundary_controls, parse_skt_to_boundary_rules


def world_id_for(prompt: str, seed: int) -> str:
    return hashlib.sha256(f"{prompt}:{seed}".encode("utf-8")).hexdigest()[:16]


def request_json(method: str, url: str, payload: dict[str, Any] | None, headers: dict[str, str], timeout: int) -> dict[str, Any]:
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(url=url, method=method, data=body, headers=headers)
    with urllib.request.urlopen(request, timeout=timeout) as response:
        raw = response.read().decode("utf-8")
        return {} if not raw.strip() else json.loads(raw)


def deep_find_string(data: Any, keys: tuple[str, ...]) -> str | None:
    if isinstance(data, dict):
        for key in keys:
            value = data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
        for value in data.values():
            nested = deep_find_string(value, keys)
            if nested:
                return nested
    if isinstance(data, list):
        for value in data:
            nested = deep_find_string(value, keys)
            if nested:
                return nested
    return None


def maybe_poll_url(status_url: str, headers: dict[str, str], timeout_seconds: int) -> str | None:
    end = time.time() + timeout_seconds
    while time.time() < end:
        payload = request_json("GET", status_url, None, headers, timeout=30)
        direct = deep_find_string(payload, ("mesh_url", "asset_url", "gltf_url", "url"))
        if direct:
            return direct
        state = deep_find_string(payload, ("status", "state"))
        if state and state.lower() in {"failed", "error", "cancelled"}:
            raise RuntimeError(f"Remote text-to-3d failed with status '{state}'")
        time.sleep(2)
    return None


def text_to_3d(
    provider: str,
    prompt: str,
    seed: int,
    api_key: str | None,
    endpoint_url: str,
    timeout_seconds: int,
    simulate: bool,
) -> dict[str, Any]:
    if simulate:
        return {
            "provider": provider,
            "mesh_hint": f"mesh_hint_{provider}_{seed}",
            "mesh_url": None,
            "simulated": True,
        }

    if provider == "mock":
        return {
            "provider": provider,
            "mesh_hint": f"mesh_hint_{provider}_{seed}",
            "mesh_url": None,
            "simulated": False,
        }

    if not api_key:
        raise ValueError("Direct text-to-3D requires --api-key unless --simulate or --provider=mock is used")

    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {api_key}",
        "x-api-key": api_key,
    }
    payload = {
        "provider": provider,
        "prompt": prompt,
        "seed": seed,
        "format": "gltf",
    }

    response = request_json("POST", endpoint_url, payload, headers, timeout=60)
    mesh_url = deep_find_string(response, ("mesh_url", "asset_url", "gltf_url", "url"))
    if mesh_url:
        return {
            "provider": provider,
            "mesh_hint": f"mesh_from_{provider}_{seed}",
            "mesh_url": mesh_url,
            "simulated": False,
        }

    status_url = deep_find_string(response, ("status_url", "poll_url"))
    if status_url:
        polled = maybe_poll_url(status_url, headers=headers, timeout_seconds=timeout_seconds)
        if polled:
            return {
                "provider": provider,
                "mesh_hint": f"mesh_from_{provider}_{seed}",
                "mesh_url": polled,
                "simulated": False,
            }

    return {
        "provider": provider,
        "mesh_hint": f"mesh_hint_{provider}_{seed}",
        "mesh_url": None,
        "simulated": False,
    }


def comfyui_stage(
    output_dir: Path,
    world_id: str,
    comfyui_url: str | None,
    workflow_path: str | None,
    prompt: str,
    seed: int,
    simulate: bool,
) -> dict[str, Any]:
    baked_maps_dir = output_dir / f"{world_id}_maps"
    baked_maps_dir.mkdir(parents=True, exist_ok=True)

    if simulate or not comfyui_url:
        map_files = {
            "depth": str((baked_maps_dir / "depth.exr").resolve()),
            "normal": str((baked_maps_dir / "normal.exr").resolve()),
            "emission": str((baked_maps_dir / "emission.exr").resolve()),
        }
        for path in map_files.values():
            Path(path).write_text(
                f"simulated map\nworld_id={world_id}\nprompt={prompt}\nseed={seed}\n",
                encoding="utf-8",
            )
        return {
            "ran": False,
            "simulated": True,
            "workflow": workflow_path,
            "maps": map_files,
        }

    headers = {"Content-Type": "application/json"}
    payload = {
        "prompt": prompt,
        "seed": seed,
        "workflow": workflow_path,
        "world_id": world_id,
    }
    try:
        response = request_json("POST", comfyui_url, payload, headers, timeout=120)
    except urllib.error.URLError as error:
        raise RuntimeError(f"ComfyUI stage failed: {error}") from error

    return {
        "ran": True,
        "simulated": False,
        "workflow": workflow_path,
        "response": response,
        "maps": {
            "depth": str((baked_maps_dir / "depth.exr").resolve()),
            "normal": str((baked_maps_dir / "normal.exr").resolve()),
            "emission": str((baked_maps_dir / "emission.exr").resolve()),
        },
    }


def topological_postprocess(prompt: str, seed: int, controls: dict[str, Any]) -> dict[str, Any]:
    signature = hashlib.sha256(f"{prompt}:{seed}:topology".encode("utf-8")).hexdigest()
    baseline = int(signature[:8], 16)

    # Deterministic fallback invariants.
    betti_0 = 1 + (baseline % 3)
    betti_1 = int(controls["topological_voids"])
    betti_2 = (baseline // 13) % 5

    result = {
        "signature": signature[:16],
        "betti_numbers": {
            "b0": betti_0,
            "b1": betti_1,
            "b2": betti_2,
        },
        "holographic_lensing_strength": controls["lensing_strength"],
        "field_excitation": controls["field_excitation"],
        "backend": "deterministic-fallback",
    }

    try:
        importlib.import_module("gudhi")
        result["backend"] = "gudhi-available"
    except ModuleNotFoundError:
        pass

    return result


def run_blender(
    blender_bin: str,
    script_path: Path,
    prompt: str,
    seed: int,
    output_path: Path,
    mesh_hint: str,
    lensing_strength: float,
    topological_voids: int,
) -> None:
    command = [
        blender_bin,
        "--background",
        "--python",
        str(script_path),
        "--",
        prompt,
        str(seed),
        str(output_path),
        mesh_hint,
        str(lensing_strength),
        str(topological_voids),
    ]

    try:
        subprocess.run(command, check=True)
    except FileNotFoundError as error:
        raise RuntimeError("Blender executable not found. Use --simulate or pass --blender-bin.") from error
    except subprocess.CalledProcessError as error:
        raise RuntimeError(f"Blender export failed with exit code {error.returncode}") from error


def write_placeholder_gltf(path: Path, world_id: str, prompt: str, seed: int, controls: dict[str, Any]) -> None:
    payload = {
        "asset": {
            "version": "2.0",
            "generator": "truthforge-sim",
        },
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [
            {
                "name": "TruthForgePlaceholder",
                "extras": {
                    "world_id": world_id,
                    "prompt": prompt,
                    "seed": seed,
                    "lensing_strength": controls["lensing_strength"],
                    "topological_voids": controls["topological_voids"],
                },
            }
        ],
    }
    path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def physics_bake(world_id: str, metadata_path: Path, custom_cmd: str | None, simulate: bool) -> dict[str, Any]:
    if custom_cmd:
        command = custom_cmd.format(world_id=world_id, metadata=str(metadata_path))
        subprocess.run(command, shell=True, check=True)
        return {
            "ran": True,
            "command": command,
            "simulated": False,
        }

    return {
        "ran": False,
        "simulated": True if simulate else False,
        "collision_meshes": [f"{world_id}_collision_0", f"{world_id}_collision_1"],
        "field_textures": [f"{world_id}_field_density", f"{world_id}_field_emission"],
    }


def read_boundary(args: argparse.Namespace) -> tuple[str, BoundaryRules, dict[str, Any]]:
    if args.skt_file:
        content = Path(args.skt_file).read_text(encoding="utf-8")
        rules = parse_skt_to_boundary_rules(content, args.seed)
        default_prompt = args.prompt or "skt-driven-world"
        controls = derive_boundary_controls(rules, default_prompt)
        return controls["prompt"], rules, controls

    if not args.prompt:
        raise ValueError("Provide --prompt or --skt-file")

    rules = BoundaryRules()
    controls = derive_boundary_controls(rules, args.prompt)
    return args.prompt, rules, controls


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="TruthForge direct text-to-3D pipeline")
    parser.add_argument("--prompt", help="World prompt. Optional if --skt-file is provided")
    parser.add_argument("--skt-file", help="Optional Sanskrit/transliteration rule file")
    parser.add_argument("--seed", type=int, default=42, help="Deterministic seed")
    parser.add_argument("--output", default="artifacts/worlds", help="Output folder or .gltf path")

    parser.add_argument("--provider", choices=("triposr", "meshy", "luma", "mock"), default="mock")
    parser.add_argument("--t3d-url", default=os.environ.get("T3D_URL", "https://api.example.com/v1/text-to-3d"))
    parser.add_argument("--api-key", default=os.environ.get("T3D_API_KEY"))

    parser.add_argument("--comfyui-url", default=os.environ.get("COMFYUI_URL"))
    parser.add_argument("--comfyui-workflow", help="Path to ComfyUI workflow JSON")

    parser.add_argument("--blender-bin", default=os.environ.get("BLENDER_BIN", "blender"))
    parser.add_argument("--simulate", action="store_true", help="Skip external APIs and Blender")

    parser.add_argument("--physics-bake-cmd", help="Optional shell command to run physics baking")
    parser.add_argument("--timeout-seconds", type=int, default=180)
    return parser.parse_args(argv)


def resolve_output(output_arg: str, world_id: str) -> tuple[Path, Path]:
    path = Path(output_arg)
    gltf_path = path if path.suffix.lower() in {".gltf", ".glb"} else path / f"{world_id}.gltf"
    return gltf_path, gltf_path.with_suffix(".json")


def main(argv: list[str]) -> int:
    args = parse_args(argv)

    prompt, rules, controls = read_boundary(args)
    world_id = world_id_for(prompt, args.seed)

    gltf_path, metadata_path = resolve_output(args.output, world_id)
    gltf_path.parent.mkdir(parents=True, exist_ok=True)

    t3d = text_to_3d(
        provider=args.provider,
        prompt=prompt,
        seed=args.seed,
        api_key=args.api_key,
        endpoint_url=args.t3d_url,
        timeout_seconds=args.timeout_seconds,
        simulate=args.simulate,
    )

    comfyui = comfyui_stage(
        output_dir=gltf_path.parent,
        world_id=world_id,
        comfyui_url=args.comfyui_url,
        workflow_path=args.comfyui_workflow,
        prompt=prompt,
        seed=args.seed,
        simulate=args.simulate,
    )

    topology = topological_postprocess(prompt=prompt, seed=args.seed, controls=controls)

    script_path = Path(__file__).resolve().parent / "blender_truthforge_export.py"
    if args.simulate:
        write_placeholder_gltf(gltf_path, world_id, prompt, args.seed, controls)
    else:
        run_blender(
            blender_bin=args.blender_bin,
            script_path=script_path,
            prompt=prompt,
            seed=args.seed,
            output_path=gltf_path,
            mesh_hint=t3d["mesh_hint"],
            lensing_strength=float(controls["lensing_strength"]),
            topological_voids=int(controls["topological_voids"]),
        )

    if not gltf_path.exists():
        raise RuntimeError(f"Expected output file was not generated: {gltf_path}")

    physics = physics_bake(world_id, metadata_path, custom_cmd=args.physics_bake_cmd, simulate=args.simulate)

    metadata = {
        "world_id": world_id,
        "seed": args.seed,
        "prompt": prompt,
        "input": {
            "skt_file": args.skt_file,
            "boundary_rules": rules.to_dict(),
            "boundary_controls": controls,
        },
        "pipeline": {
            "text_to_3d": t3d,
            "comfyui": comfyui,
            "topological_holographic_postprocess": topology,
            "physics_bake": physics,
        },
        "runtime": {
            "target": "Truth Engine Runtime (CinematicVFXRenderer + Go physics)",
        },
        "generated_at": int(time.time()),
    }
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    print(f"TruthForge world generated: {gltf_path}")
    print(f"TruthForge metadata: {metadata_path}")
    print(f"World ID: {world_id}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main(sys.argv[1:]))
    except Exception as error:  # pylint: disable=broad-except
        print(f"truthforge failed: {error}", file=sys.stderr)
        raise SystemExit(1)
