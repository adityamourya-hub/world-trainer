# rend/sdk/wrappers/sb3_wrapper.py
# =============================================================================
# THE REND — STABLE BASELINES 3 WRAPPER
# =============================================================================
try:
    import gymnasium as gym
    from stable_baselines3.common.vec_env import VecEnv
except ImportError:
    VecEnv = object

class SB3SovereignWrapper(VecEnv):
    """
    Standardize The Rend's vectorized environment for SB3 compatibility.
    Allows training with PPO, SAC, and DQN out-of-the-box.
    """
    def __init__(self, rend_vector_env):
        self.venv = rend_vector_env
        self.num_envs = rend_vector_env.num_envs
        self.observation_space = gym.spaces.Box(low=-np.inf, high=np.inf, shape=(62,), dtype=np.float32)
        self.action_space = gym.spaces.Box(low=-1.0, high=1.0, shape=(3,), dtype=np.float32)

    def reset(self):
        return self.venv.reset()

    def step_async(self, actions):
        self._actions = actions

    def step_wait(self):
        return self.venv.step(self._actions)

    def close(self):
        pass

    def get_attr(self, attr_name, indices=None):
        pass

    def set_attr(self, attr_name, value, indices=None):
        pass

    def env_method(self, method_name, *method_args, indices=None, **method_kwargs):
        pass

    def env_is_wrapped(self, wrapper_class, indices=None):
        return [False] * self.num_envs
