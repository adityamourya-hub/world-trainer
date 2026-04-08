# rend/sdk/registry.py
import gymnasium as gym
from engine.python.rend_gym.env import RendEnv

def register_sovereign_envs():
    """
    Registers all 'The Rend' environments with Gymnasium.
    Follows Isaac Lab modular patterns.
    """
    gym.register(
        id="Rend-Humanoid-v0",
        entry_point="engine.python.rend_gym.env:RendEnv",
        max_episode_steps=500,
        kwargs={"api_url": "http://localhost:4190"}
    )
    
    print("[REGISTRY] SUCCEEDED: Rend-Humanoid-v0 indexed.")
