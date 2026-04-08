# rend/sdk/domain_randomizer.py
import random
import numpy as np

class DomainRandomizer:
    """
    Sovereign Domain Randomization (DR) Utility.
    Closes the Sim-to-Real gap by randomizing physics and sensor noise.
    """
    def __init__(self, config=None):
        self.config = config or {
            "gravity": (9.0, 10.0),
            "mass_variation": (0.9, 1.1),
            "sensor_noise": 0.05,
            "latency_jitter": (2, 8)
        }

    def randomize_env(self, env_cfg):
        """
        Applies randomization to the simulation configuration before reset.
        """
        for key, range_val in self.config.items():
            if isinstance(range_val, tuple):
                env_cfg[key] = random.uniform(*range_val)
        return env_cfg

    def apply_sensor_noise(self, observation):
        """
        Adds Gaussian noise to YAML/Observation vectors to prevent 
        overfitting to the perfect simulation truth.
        """
        noise = np.random.normal(0, self.config["sensor_noise"], observation.shape)
        return observation + noise

# Example usage in trainer loop:
# dr = DomainRandomizer()
# cfg = dr.randomize_env(DefaultConfig)
# obs, _ = env.reset(options=cfg)
