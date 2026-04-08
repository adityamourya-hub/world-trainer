# rend/sdk/managers/observation.py
import torch
import numpy as np
from collections import deque

class ObservationManager:
    """
    Isaac Lab-style Observation Manager.
    Groups sensors and maintains HISTORY for temporal velocity perception.
    """
    def __init__(self, history_length=3):
        self.history_length = history_length
        self.history = deque(maxlen=history_length)

    def compute(self, raw_data):
        """
        Groups raw JSON-style data into a structured observation vector.
        Includes Position, Velocity, Stats, and History.
        """
        # 1. Extract Current State
        current_obs = torch.cat([
            torch.tensor([raw_data["xwing_pos"]["x"], raw_data["xwing_pos"]["y"], raw_data["xwing_pos"]["z"]]),
            torch.tensor([raw_data.get("velocity", {"x": 0, "y": 0, "z": 0})[k] for k in ["x", "y", "z"]]),
            torch.tensor(raw_data["xwing_stats"]),
            torch.tensor(raw_data.get("lidar", [0.0]*32))
        ], dim=-1)
        
        # 2. Update History
        if len(self.history) == 0:
            for _ in range(self.history_length):
                self.history.append(current_obs)
        else:
            self.history.append(current_obs)
            
        # 3. Stack History (temporal context)
        return torch.cat(list(self.history), dim=-1)
