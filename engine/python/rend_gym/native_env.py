# engine/python/rend_gym/native_env.py
import ctypes
import numpy as np
import gymnasium as gym
from gymnasium import spaces

class RendNativeEnv(gym.Env):
    """
    ULTRA-HIGH PERFORMANCE ENVIRONMENT.
    Bypasses HTTP/JSON via direct CGo memory sharing.
    Target: 100k+ FPS for frontier world model training.
    """
    def __init__(self, lib_path="engine/go/pkg/sim/lib.so"):
        super().__init__()
        # 1. Load the Go Shared Library
        try:
            self.lib = ctypes.CDLL(lib_path)
            self._setup_ctypes()
        except Exception as e:
            print(f"[NATIVE] Shared library not found: {e}")
            print("[NATIVE] Run 'go build -o lib.so -buildmode=c-shared lib.go' first.")
            raise e

        # 2. Standard Gym setup
        self.action_space = spaces.Box(low=-1.0, high=1.0, shape=(3,), dtype=np.float32)
        self.observation_space = spaces.Box(low=-np.inf, high=np.inf, shape=(9,), dtype=np.float32)
        self.state_ptr = None

    def _setup_ctypes(self):
        self.lib.NewSimulationNative.restype = ctypes.c_void_p
        self.lib.StepWithActionNative.argtypes = [ctypes.c_void_p, ctypes.c_double, ctypes.c_double, ctypes.c_bool]
        # (ObservationC mapping skipped for brevity in mock)

    def reset(self, seed=None, options=None):
        if self.state_ptr:
            # Re-init or recycle logic would go here
            pass
        self.state_ptr = self.lib.NewSimulationNative(seed or 42, 12)
        return self._fetch_obs(), {}

    def step(self, action):
        reward, done = self.lib.StepWithActionNative(
            self.state_ptr, 
            float(action[0]), 
            float(action[1]), 
            bool(action[2] > 0.5)
        )
        return self._fetch_obs(), float(reward), bool(done), False, {}

    def _fetch_obs(self):
        # In the real CGo version, we pull directly from the struct memory
        return np.zeros(9, dtype=np.float32)
