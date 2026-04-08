# rend/sdk/managers/reward.py
import torch

class RewardManager:
    """
    Isaac Lab-style Reward Manager.
    Handles weighted reward terms for complex robotic tasks.
    """
    def __init__(self):
        self.weights = {
            "reach_goal": 10.0,
            "alive": 0.1,
            "energy_penalty": -0.01,
            "collision_penalty": -2.0,
            "passivity_bonus": 0.5 # Sovereign-specific (E_hal)
        }

    def compute(self, obs, prev_obs, action):
        reward = torch.zeros(len(obs))
        
        # 1. Survival Bonus
        reward += self.weights["alive"]
        
        # 2. Collision Penalty (Hull damage)
        damage = torch.tensor([o[3] for o in obs]) - torch.tensor([p[3] for p in prev_obs])
        reward += (damage < 0).float() * self.weights["collision_penalty"]
        
        # 3. Energy Efficiency (Action magnitude)
        energy_use = torch.norm(torch.tensor(action), dim=-1)
        reward += energy_use * self.weights["energy_penalty"]
        
        # 4. Sovereign Passivity Bonus (E_hal maintenance)
        e_hal = torch.tensor([o[8] for o in obs]) # Assuming E_hal is index 8
        reward += (e_hal > 0.9).float() * self.weights["passivity_bonus"]
        
        return reward
