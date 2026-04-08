# rend/sdk/config.py
from dataclasses import dataclass, field
from typing import Any, Dict

@dataclass
class EnvConfig:
    name: str = "TheRend-v0"
    num_envs: int = 4
    seed: int = 42
    api_url: str = "http://localhost:4190"

@dataclass
class RLConfig:
    algorithm: str = "DreamerV3"
    total_steps: int = 1000000
    learning_rate: float = 3e-4
    horizon: int = 15
    batch_size: int = 64
    checkpoint_interval: int = 1000

@dataclass
class SovereignConfig:
    env: EnvConfig = field(default_factory=EnvConfig)
    rl: RLConfig = field(default_factory=RLConfig)
    metadata: Dict[str, Any] = field(default_factory=lambda: {"version": "0.8.8"})
