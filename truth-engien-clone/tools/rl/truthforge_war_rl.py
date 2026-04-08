#!/usr/bin/env python3
"""TruthForge-WarRL Python wrapper.

PettingZoo-style parallel multi-agent env over the TypeScript deterministic simulator.
Works with RLlib/CleanRL/JaxMARL pipelines that accept ParallelEnv-compatible APIs.
"""

from __future__ import annotations

import json
import os
import subprocess
from dataclasses import dataclass
from typing import Dict, Any, Optional


try:
    from pettingzoo import ParallelEnv  # type: ignore
except Exception:  # pragma: no cover
    class ParallelEnv:  # minimal fallback
        metadata = {}


try:
    import gymnasium as gym
    from gymnasium import spaces
except Exception:  # pragma: no cover
    gym = None
    spaces = None


@dataclass
class EnvConfig:
    seed: int = 42
    num_blue: int = 8
    num_red: int = 12
    scenario: str = "urban canyon battlefield with cover"
    max_frames: int = 1800
    enable_truthforge_reset: bool = False
    truthforge_provider: str = "mock"
    use_aec_mode: bool = False


class TruthForgeWarRLEnv(ParallelEnv):
    metadata = {"name": "TruthForge-WarRL-v0"}

    def __init__(self, config: Optional[EnvConfig] = None, repo_root: Optional[str] = None) -> None:
        self.config = config or EnvConfig()
        self.repo_root = repo_root or os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        self.proc: Optional[subprocess.Popen[str]] = None
        self.possible_agents = []
        self.agents = []

        self._start_bridge()

    def _start_bridge(self) -> None:
        cmd = ["npx", "ts-node", "src/rl/robowar_bridge.ts"]
        self.proc = subprocess.Popen(
            cmd,
            cwd=self.repo_root,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            bufsize=1,
        )
        self._send({"cmd": "init", "config": {
            "seed": self.config.seed,
            "numBlue": self.config.num_blue,
            "numRed": self.config.num_red,
            "scenario": self.config.scenario,
            "maxFrames": self.config.max_frames,
            "enableTruthForgeReset": self.config.enable_truthforge_reset,
            "truthForgeProvider": self.config.truthforge_provider,
            "useAecMode": self.config.use_aec_mode,
        }})
        msg = self._recv()
        if not msg.get("ok"):
            raise RuntimeError(f"bridge init failed: {msg}")

    def _send(self, payload: Dict[str, Any]) -> None:
        if not self.proc or not self.proc.stdin:
            raise RuntimeError("bridge process unavailable")
        self.proc.stdin.write(json.dumps(payload) + "\n")
        self.proc.stdin.flush()

    def _recv(self) -> Dict[str, Any]:
        if not self.proc or not self.proc.stdout:
            raise RuntimeError("bridge process unavailable")
        line = self.proc.stdout.readline()
        if not line:
            err = ""
            if self.proc.stderr:
                err = self.proc.stderr.read()
            raise RuntimeError(f"bridge terminated unexpectedly: {err}")
        return json.loads(line)

    def reset(self, seed: Optional[int] = None, options: Optional[Dict[str, Any]] = None):
        self._send({"cmd": "reset", "seed": seed if seed is not None else self.config.seed})
        msg = self._recv()
        if not msg.get("ok"):
            raise RuntimeError(f"reset failed: {msg}")

        self.possible_agents = list(msg.get("possible_agents", []))
        self.agents = list(self.possible_agents)

        obs = {
            aid: msg["observations"][aid]["vector"]
            for aid in self.possible_agents
        }
        info = {aid: msg.get("info", {}) for aid in self.possible_agents}
        return obs, info

    def step(self, actions: Dict[str, Dict[str, Any]]):
        self._send({"cmd": "step", "actions": actions})
        msg = self._recv()
        if not msg.get("ok"):
            raise RuntimeError(f"step failed: {msg}")

        observations = {aid: v["vector"] for aid, v in msg.get("observations", {}).items()}
        rewards = msg.get("rewards", {})
        terminations = msg.get("terminations", {})
        truncations = msg.get("truncations", {})
        infos = {aid: msg.get("info", {}) for aid in observations.keys()}

        self.agents = list(msg.get("agents", []))
        return observations, rewards, terminations, truncations, infos

    def close(self):
        if self.proc:
            try:
                self._send({"cmd": "close"})
                _ = self._recv()
            except Exception:
                pass
            self.proc.kill()
            self.proc = None

    def observation_space(self, agent: str):
        if spaces is None:
            return None
        return spaces.Box(low=-1.0, high=1.0, shape=(160,), dtype=float)

    def action_space(self, agent: str):
        if spaces is None:
            return None
        return spaces.Dict({
            "thrustX": spaces.Box(low=-1.0, high=1.0, shape=()),
            "thrustY": spaces.Box(low=-1.0, high=1.0, shape=()),
            "thrustZ": spaces.Box(low=-1.0, high=1.0, shape=()),
            "torqueX": spaces.Box(low=-1.0, high=1.0, shape=()),
            "torqueY": spaces.Box(low=-1.0, high=1.0, shape=()),
            "torqueZ": spaces.Box(low=-1.0, high=1.0, shape=()),
            "headingTarget": spaces.Box(low=-1.0, high=1.0, shape=()),
            "fireWeapon": spaces.Discrete(2),
            "switchTarget": spaces.Discrete(2),
            "requestComms": spaces.Discrete(2),
            "selfDestruct": spaces.Discrete(2),
        })


if __name__ == "__main__":
    env = TruthForgeWarRLEnv()
    obs, info = env.reset(seed=123)
    print("agents:", len(obs))

    zero = {
        "thrustX": 0.0,
        "thrustY": 0.0,
        "thrustZ": 0.0,
        "torqueX": 0.0,
        "torqueY": 0.0,
        "torqueZ": 0.0,
        "headingTarget": 0.0,
        "fireWeapon": False,
        "switchTarget": False,
        "requestComms": False,
        "selfDestruct": False,
    }

    for _ in range(8):
        actions = {a: zero for a in env.agents}
        obs, rewards, terms, truncs, infos = env.step(actions)
        print("step agents:", len(obs), "sample reward:", next(iter(rewards.values())) if rewards else None)
        if all(terms.values()) or all(truncs.values()):
            break

    env.close()
