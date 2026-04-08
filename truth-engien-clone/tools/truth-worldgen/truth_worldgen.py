#!/usr/bin/env python3
"""Deterministic prompt-to-world generator for Truth Engine."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Iterable


def hash_prompt(prompt: str, seed: int) -> str:
    """Create a deterministic world id from prompt + seed."""
    combined = f"{prompt}_{seed}"
    return hashlib.sha256(combined.encode("utf-8")).hexdigest()[:16]


def parse_tags(tags_value: str) -> list[str]:
    return [tag.strip() for tag in tags_value.split(",") if tag.strip()]


def parse_spawn_points(values: Iterable[str]) -> list[dict[str, float]]:
    spawn_points: list[dict[str, float]] = []
    for raw_value in values:
        parts = [segment.strip() for segment in raw_value.split(",")]
        if len(parts) != 3:
            raise ValueError(f"Invalid --spawn-point value: {raw_value}. Expected x,y,z")
        x, y, z = (float(parts[0]), float(parts[1]), float(parts[2]))
        spawn_points.append({"x": x, "y": y, "z": z})
    return spawn_points


def resolve_output_paths(output_arg: str, world_id: str) -> tuple[Path, Path]:
    output_path = Path(output_arg)
    if output_path.suffix.lower() in {".gltf", ".glb"}:
        gltf_path = output_path
    else:
        gltf_path = output_path / f"{world_id}.gltf"
    metadata_path = gltf_path.with_suffix(".json")
    return gltf_path, metadata_path


def request_json(
    method: str,
    url: str,
    payload: dict[str, Any] | None,
    headers: dict[str, str],
    timeout_seconds: int,
) -> dict[str, Any]:
    body = None if payload is None else json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(url=url, method=method, data=body, headers=headers)
    with urllib.request.urlopen(request, timeout=timeout_seconds) as response:
        raw_response = response.read().decode("utf-8")
        if not raw_response.strip():
            return {}
        return json.loads(raw_response)


def find_string_value(data: Any, keys: tuple[str, ...]) -> str | None:
    if isinstance(data, dict):
        for key in keys:
            value = data.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
        for value in data.values():
            nested = find_string_value(value, keys)
            if nested:
                return nested
    if isinstance(data, list):
        for item in data:
            nested = find_string_value(item, keys)
            if nested:
                return nested
    return None


def poll_for_media_url(
    status_url: str,
    headers: dict[str, str],
    timeout_seconds: int,
) -> str | None:
    end_time = time.time() + timeout_seconds
    while time.time() < end_time:
        response = request_json("GET", status_url, payload=None, headers=headers, timeout_seconds=30)
        media_url = find_string_value(response, ("video_url", "mesh_url", "asset_url", "url"))
        if media_url:
            return media_url
        status = find_string_value(response, ("status", "state"))
        if status and status.lower() in {"failed", "error", "cancelled"}:
            raise RuntimeError(f"Remote generation failed with status '{status}'")
        time.sleep(3)
    return None


def call_seedance(
    prompt: str,
    seed: int,
    api_key: str | None,
    seedance_url: str,
    duration: int,
    motion_strength: float,
    poll_timeout_seconds: int,
    simulate: bool,
) -> str:
    if simulate:
        reference = f"reference_{seed}.mp4"
        print(f"[simulate] Seedance video reference: {reference}")
        return reference

    if not api_key:
        raise ValueError("Missing Seedance API key. Provide --api-key or set SEEDANCE_API_KEY, or run with --simulate.")

    payload = {
        "prompt": prompt,
        "seed": seed,
        "duration": duration,
        "motionStrength": motion_strength,
    }
    headers = {
        "Content-Type": "application/json",
        "x-api-key": api_key,
        "Authorization": f"Bearer {api_key}",
    }

    try:
        response = request_json("POST", seedance_url, payload=payload, headers=headers, timeout_seconds=60)
    except urllib.error.URLError as error:
        raise RuntimeError(f"Seedance request failed: {error}") from error

    video_url = find_string_value(response, ("video_url", "output_url", "reference_video", "url"))
    if video_url:
        return video_url

    status_url = find_string_value(response, ("status_url", "poll_url"))
    if status_url:
        polled_video_url = poll_for_media_url(status_url, headers=headers, timeout_seconds=poll_timeout_seconds)
        if polled_video_url:
            return polled_video_url

    raise RuntimeError("Seedance response did not contain a video URL.")


def call_text_to_3d(
    prompt: str,
    seed: int,
    api_key: str | None,
    t3d_url: str,
    poll_timeout_seconds: int,
    simulate: bool,
) -> str:
    if simulate:
        mesh_hint = f"mesh_hint_{seed}"
        print(f"[simulate] Text-to-3D mesh hint: {mesh_hint}")
        return mesh_hint

    if not api_key:
        print("[warn] No Text-to-3D API key provided. Continuing with procedural Blender generation only.")
        return f"mesh_hint_{seed}"

    payload = {
        "prompt": prompt,
        "seed": seed,
        "format": "gltf",
    }
    headers = {
        "Content-Type": "application/json",
        "x-api-key": api_key,
        "Authorization": f"Bearer {api_key}",
    }

    try:
        response = request_json("POST", t3d_url, payload=payload, headers=headers, timeout_seconds=60)
    except urllib.error.URLError as error:
        raise RuntimeError(f"Text-to-3D request failed: {error}") from error

    mesh_url = find_string_value(response, ("mesh_url", "asset_url", "gltf_url", "url"))
    if mesh_url:
        return mesh_url

    status_url = find_string_value(response, ("status_url", "poll_url"))
    if status_url:
        polled_mesh_url = poll_for_media_url(status_url, headers=headers, timeout_seconds=poll_timeout_seconds)
        if polled_mesh_url:
            return polled_mesh_url

    return f"mesh_hint_{seed}"


def run_blender(script_path: Path, script_args: list[str], blender_bin: str) -> None:
    command = [
        blender_bin,
        "--background",
        "--python",
        str(script_path),
        "--",
        *[value for value in script_args if value],
    ]
    try:
        subprocess.run(command, check=True)
    except FileNotFoundError as error:
        raise RuntimeError(
            "Blender executable not found. Install Blender or pass --blender-bin with a valid path."
        ) from error
    except subprocess.CalledProcessError as error:
        raise RuntimeError(f"Blender pipeline failed with exit code {error.returncode}") from error


def write_placeholder_gltf(gltf_path: Path, world_id: str, prompt: str, seed: int, mode: str) -> None:
    placeholder = {
        "asset": {
            "version": "2.0",
            "generator": "truth-worldgen-sim",
        },
        "scene": 0,
        "scenes": [
            {
                "nodes": [0],
            }
        ],
        "nodes": [
            {
                "name": "PlaceholderWorld",
                "extras": {
                    "world_id": world_id,
                    "prompt": prompt,
                    "seed": seed,
                    "mode": mode,
                },
            }
        ],
    }
    with gltf_path.open("w", encoding="utf-8") as file_handle:
        json.dump(placeholder, file_handle, indent=2)


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Deterministic world generator for Truth Engine")
    parser.add_argument("--prompt", required=True, help="Text prompt for world generation")
    parser.add_argument("--seed", type=int, default=42, help="Deterministic seed")
    parser.add_argument(
        "--output",
        default="worlds",
        help="Output directory or explicit .gltf/.glb filepath",
    )
    parser.add_argument(
        "--mode",
        choices=("standard", "fast"),
        default="standard",
        help="Generation mode",
    )
    parser.add_argument(
        "--fast",
        action="store_true",
        help="Shortcut for --mode=fast",
    )
    parser.add_argument("--api-key", default=os.environ.get("SEEDANCE_API_KEY"), help="Seedance API key")
    parser.add_argument("--t3d-api-key", default=os.environ.get("T3D_API_KEY"), help="Text-to-3D API key")
    parser.add_argument(
        "--seedance-url",
        default=os.environ.get("SEEDANCE_URL", "https://api.wavespeed.ai/v1/seedance-2.0/t2v"),
        help="Seedance endpoint URL",
    )
    parser.add_argument(
        "--t3d-url",
        default=os.environ.get("T3D_URL", "https://api.example.com/v1/text-to-3d"),
        help="Text-to-3D endpoint URL",
    )
    parser.add_argument("--duration", type=int, default=8, help="Reference clip duration for standard mode")
    parser.add_argument("--motion-strength", type=float, default=0.85, help="Seedance motion strength")
    parser.add_argument(
        "--poll-timeout-seconds",
        type=int,
        default=180,
        help="Maximum wait time for async remote generation",
    )
    parser.add_argument(
        "--blender-bin",
        default=os.environ.get("BLENDER_BIN", "blender"),
        help="Blender executable path",
    )
    parser.add_argument(
        "--simulate",
        action="store_true",
        help="Skip external APIs and Blender; create deterministic placeholder files",
    )
    parser.add_argument(
        "--physics-tags",
        default="trench,destructible,procedural",
        help="Comma-separated physics tags for metadata.json",
    )
    parser.add_argument(
        "--spawn-point",
        action="append",
        default=["0,50,-500"],
        help="Spawn point in x,y,z format. Repeat flag to add multiple points.",
    )
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    mode = "fast" if args.fast else args.mode

    world_id = hash_prompt(args.prompt, args.seed)
    gltf_path, metadata_path = resolve_output_paths(args.output, world_id)
    gltf_path.parent.mkdir(parents=True, exist_ok=True)
    metadata_path.parent.mkdir(parents=True, exist_ok=True)

    physics_tags = parse_tags(args.physics_tags)
    spawn_points = parse_spawn_points(args.spawn_point)

    tool_dir = Path(__file__).resolve().parent
    source_payload: dict[str, str] = {}

    if mode == "standard":
        video_reference = call_seedance(
            prompt=args.prompt,
            seed=args.seed,
            api_key=args.api_key,
            seedance_url=args.seedance_url,
            duration=args.duration,
            motion_strength=args.motion_strength,
            poll_timeout_seconds=args.poll_timeout_seconds,
            simulate=args.simulate,
        )
        source_payload["video_reference"] = video_reference

        if args.simulate:
            write_placeholder_gltf(gltf_path, world_id, args.prompt, args.seed, mode)
        else:
            run_blender(
                script_path=tool_dir / "blender_export.py",
                script_args=[video_reference, world_id, str(gltf_path), str(args.seed), args.prompt],
                blender_bin=args.blender_bin,
            )
    else:
        mesh_hint = call_text_to_3d(
            prompt=args.prompt,
            seed=args.seed,
            api_key=args.t3d_api_key,
            t3d_url=args.t3d_url,
            poll_timeout_seconds=args.poll_timeout_seconds,
            simulate=args.simulate,
        )
        source_payload["mesh_hint"] = mesh_hint

        if args.simulate:
            write_placeholder_gltf(gltf_path, world_id, args.prompt, args.seed, mode)
        else:
            run_blender(
                script_path=tool_dir / "blender_fast_export.py",
                script_args=[args.prompt, str(args.seed), str(gltf_path), mesh_hint],
                blender_bin=args.blender_bin,
            )

    if not gltf_path.exists():
        raise RuntimeError(f"Expected output GLTF not found: {gltf_path}")

    metadata = {
        "world_id": world_id,
        "prompt": args.prompt,
        "seed": args.seed,
        "mode": mode,
        "generated_at": int(time.time()),
        "physics_tags": physics_tags,
        "spawn_points": spawn_points,
        "source": source_payload,
    }
    with metadata_path.open("w", encoding="utf-8") as file_handle:
        json.dump(metadata, file_handle, indent=2)

    print(f"World generated: {gltf_path}")
    print(f"Metadata saved: {metadata_path}")
    print(f"World ID: {world_id}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main(sys.argv[1:]))
    except Exception as error:  # pylint: disable=broad-except
        print(f"truth-worldgen failed: {error}", file=sys.stderr)
        raise SystemExit(1)
