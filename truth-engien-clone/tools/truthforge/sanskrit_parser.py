#!/usr/bin/env python3
"""Minimal deterministic Sanskrit/transliteration boundary parser for TruthForge."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

RULE_PATTERN = re.compile(r"^\s*([^(\s]+)\s*\((.*)\)\s*$")
KV_PATTERN = re.compile(r"\s*([^:,]+)\s*:\s*([^,]+)\s*")


@dataclass
class BoundaryRules:
    avastha: list[dict[str, Any]] = field(default_factory=list)
    gati: list[dict[str, Any]] = field(default_factory=list)
    sangharsha: list[dict[str, Any]] = field(default_factory=list)
    vibhaga: list[dict[str, Any]] = field(default_factory=list)
    mapana: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "avastha": self.avastha,
            "gati": self.gati,
            "sangharsha": self.sangharsha,
            "vibhaga": self.vibhaga,
            "mapana": self.mapana,
        }


def _normalize_rule_name(name: str) -> str:
    lowered = name.strip().lower()
    synonyms = {
        "avastha": "avastha",
        "अवस्था": "avastha",
        "gati": "gati",
        "गति": "gati",
        "sangharsha": "sangharsha",
        "संघर्ष": "sangharsha",
        "संघर्ष_नियम": "sangharsha",
        "vibhaga": "vibhaga",
        "विभाग": "vibhaga",
        "mapana": "mapana",
        "मापन": "mapana",
    }
    return synonyms.get(lowered, lowered)


def _coerce_value(raw_value: str) -> Any:
    value = raw_value.strip()
    if value.lower() in {"true", "yes", "satya", "सत्य"}:
        return True
    if value.lower() in {"false", "no", "asatya", "असत्य"}:
        return False

    try:
        if "." in value:
            return float(value)
        return int(value)
    except ValueError:
        return value


def parse_skt_to_boundary_rules(skt_content: str, world_seed: int) -> BoundaryRules:
    rules = BoundaryRules()

    for raw_line in skt_content.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or line.startswith("//"):
            continue

        if "//" in line:
            line = line.split("//", 1)[0].strip()

        match = RULE_PATTERN.match(line)
        if not match:
            continue

        rule_name = _normalize_rule_name(match.group(1))
        argument_blob = match.group(2)

        parsed_args: dict[str, Any] = {"seed": world_seed}
        for raw_pair in argument_blob.split(","):
            kv_match = KV_PATTERN.match(raw_pair)
            if not kv_match:
                continue
            key = kv_match.group(1).strip()
            value = _coerce_value(kv_match.group(2))
            parsed_args[key] = value

        if hasattr(rules, rule_name):
            getattr(rules, rule_name).append(parsed_args)

    return rules


def derive_boundary_controls(rules: BoundaryRules, default_prompt: str) -> dict[str, Any]:
    lensing_strength = 0.2
    topological_voids = 8
    field_excitation = 0.15

    for entry in rules.avastha:
        lens_value = entry.get("लेंस", entry.get("lensing", entry.get("lens")))
        if isinstance(lens_value, (int, float)):
            lensing_strength = float(lens_value)

    for entry in rules.vibhaga:
        void_count = entry.get("संख्या", entry.get("count", entry.get("voids")))
        if isinstance(void_count, int):
            topological_voids = max(1, min(64, void_count))

    for entry in rules.mapana:
        excitation = entry.get("excitation", entry.get("क्षेत्र", entry.get("field")))
        if isinstance(excitation, (int, float)):
            field_excitation = float(excitation)

    return {
        "prompt": default_prompt,
        "lensing_strength": round(max(0.0, min(2.0, lensing_strength)), 4),
        "topological_voids": topological_voids,
        "field_excitation": round(max(0.0, min(2.0, field_excitation)), 4),
        "rules": rules.to_dict(),
    }
