# rend/sdk/vector_env.py
import numpy as np
import requests
from engine.python.rend_gym.env import RendEnv

class RendVectorEnv:
    """
    Sovereign Vectorized Environment.
    Wraps multiple Rend sessions into a single batched interface.
    """
    def __init__(self, num_envs=8, api_url="http://localhost:4190"):
        self.num_envs = num_envs
        self.api_url = api_url
        self.envs = [RendEnv(api_url=api_url) for _ in range(num_envs)]
        self.session_ids = [None] * num_envs

    def reset(self):
        obs_list = []
        for i, env in enumerate(self.envs):
            obs, _ = env.reset(seed=42 + i)
            self.session_ids[i] = env.session_id
            obs_list.append(obs)
        return np.stack(obs_list)

    def step(self, actions):
        # actions is [num_envs, action_dim]
        payload = {"steps": []}
        for i in range(self.num_envs):
            payload["steps"].append({
                "session_id": self.session_ids[i],
                "action": {
                    "yaw": float(actions[i, 0]),
                    "pitch": float(actions[i, 1]),
                    "fire": bool(actions[i, 2] > 0.5)
                }
            })
            
        response = requests.post(f"{self.api_url}/api/simulate/batch/step", json=payload)
        data = response.json()["results"]
        
        obs_list, rewards, dones = [], [], []
        for i in range(self.num_envs):
            res = data[i]
            obs_list.append(self.envs[i]._parse_obs(res["observation"]))
            rewards.append(res["reward"])
            dones.append(res["done"])
            
            # Auto-reset if done
            if res["done"]:
                new_obs, _ = self.envs[i].reset()
                obs_list[-1] = new_obs
        
        return np.stack(obs_list), np.array(rewards), np.array(dones), {}
