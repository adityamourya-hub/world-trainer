# rend/sdk/managers/action.py
import torch

class ActionManager:
    """
    Isaac Lab-style Action Manager.
    Maps normalized actions to actuator commands with Smoothing and Limits.
    """
    def __init__(self, smoothing=0.3):
        self.smoothing = smoothing
        self.prev_action = None
        self.action_scale = 1.0

    def process(self, raw_actions):
        """
        Transforms [-1, 1] actions into commands with Low-Pass Filtering.
        Prevents robotic 'mechanical snap'.
        """
        if self.prev_action is None:
            self.prev_action = raw_actions
            
        # Apply smoothing (Low-Pass Filter)
        smoothed_action = (1.0 - self.smoothing) * raw_actions + self.smoothing * self.prev_action
        self.prev_action = smoothed_action
        
        return smoothed_action * self.action_scale
