import gymnasium as gym
from gymnasium import spaces
import numpy as np
import requests
import time
from rend.sdk.managers.reward import RewardManager
from rend.sdk.managers.observation import ObservationManager

class RendEnv(gym.Env):
    """
    Gymnasium wrapper for The Rend deterministic simulation engine.
    Connects to the Go API server (sim-api).
    """
    metadata = {"render_modes": ["human", "rgb_array"]}

    def __init__(self, api_url="http://localhost:4190", config=None):
        super().__init__()
        self.api_url = api_url
        self.config = config or {"initialSeed": 42, "tieCount": 12}
        
        self.reward_manager = RewardManager()
        self.obs_manager = ObservationManager()
        self.prev_obs = None
        # Yaw/Pitch: -1.0 to 1.0, Fire: > 0.5 is True
        self.action_space = spaces.Box(
            low=np.array([-1.0, -1.0, 0.0]), 
            high=np.array([1.0, 1.0, 1.0]), 
            dtype=np.float32
        )
        
        # Observation space: 
        # [X, Y, Z, Hull, Shields, ClosestTieRelX, ClosestTieRelY, ClosestTieRelZ, TieCount]
        self.observation_space = spaces.Box(
            low=-np.inf, 
            high=np.inf, 
            shape=(9,), 
            dtype=np.float32
        )
        
        self.session_id = None

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        if seed:
            self.config["initialSeed"] = seed
            
        # Create a new simulation session on the Go server
        response = requests.post(f"{self.api_url}/api/simulate/reset", json=self.config)
        data = response.json()
        self.session_id = data["session_id"]
        
        obs = self._parse_obs(data["observation"])
        return obs, {}

    def step(self, action):
        # action is [yaw, pitch, fire]
        payload = {
            "session_id": self.session_id,
            "action": {
                "yaw": float(action[0]),
                "pitch": float(action[1]),
                "fire": bool(action[2] > 0.5)
            }
        }
        
        response = requests.post(f"{self.api_url}/api/simulate/step", json=payload)
        data = response.json()
        
        obs = self.obs_manager.compute(data["observation"])
        reward = self.reward_manager.compute([obs], [self.prev_obs] if self.prev_obs is not None else [obs], action)[0].item()
        
        self.prev_obs = obs
        terminated = data["done"]
        truncated = False
        
        return obs, reward, terminated, truncated, {}

    def _parse_obs(self, obs_data):
        # Flatten the observation from the API
        return np.array([
            obs_data["xwing_pos"]["x"],
            obs_data["xwing_pos"]["y"],
            obs_data["xwing_pos"]["z"],
            obs_data["xwing_stats"][0], # Hull
            obs_data["xwing_stats"][1], # Shields
            obs_data["closest_tie_rel"]["x"],
            obs_data["closest_tie_rel"]["y"],
            obs_data["closest_tie_rel"]["z"],
            obs_data["tie_count"]
        ], dtype=np.float32)

    def render(self):
        # In a real setup, this would trigger the SolidDark UI or return a pixel array
        pass
