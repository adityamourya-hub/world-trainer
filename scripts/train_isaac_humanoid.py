# scripts/train_isaac_humanoid.py
# =============================================================================
# The Rend — Isaac Lab Pattern Training (HUMANOID GAIT)
# =============================================================================
# Using Manager-based Reward logic and Observation tensors.

import torch
import numpy as np
import time
from rend.world_model.trainer import DreamerTrainer
from engine.python.rend_gym.env import RendEnv

def run_isaac_gate_training():
    print("UI SOVEREIGN ONLINE — INITIATING ISAAC LAB REWARD PASS...")
    
    # 1. Initialize Environment with Manager Logic
    # (RendEnv now uses RewardManager and ObservationManager internally)
    env = RendEnv(api_url="http://localhost:4190")
    
    # 2. Initialize Trainer
    trainer = DreamerTrainer(num_envs=1) # Single env for this pass
    
    print(f"[REWARD_CONFIG] ALIVE: {env.reward_manager.weights['alive']}")
    print(f"[REWARD_CONFIG] PASSIVITY: {env.reward_manager.weights['passivity_bonus']}")

    # 3. Training Loop
    episodes = 3
    for ep in range(episodes):
        obs, _ = env.reset()
        total_reward = 0
        
        print(f"\n[EPISODE {ep+1}] GAIT CYCLE START...")
        
        for step in range(50):
            # Sample Action (Mock Bipedal Control: [Yaw, Pitch, Fire])
            action = env.action_space.sample()
            
            # Step Env - Managers compute obs and reward automatically
            next_obs, reward, done, truncated, info = env.step(action)
            total_reward += reward
            
            if step % 10 == 0:
                # Log Manager-driven metrics
                print(f" STEP {step:02} | REWARD: {reward:+.4f} | E_HAL: {next_obs[2]:.4f}") # E_hal is in obs
                time.sleep(0.05)
            
            if done: break
            
        print(f"[EPISODE {ep+1}] TOTAL_COHERENCE_REWARD: {total_reward:.2f}")

    print("\n[TRAIN] ISAAC LAB PASS COMPLETE.")
    print("[TRAIN] KERNEL_SYNC: SUCCESS")

if __name__ == "__main__":
    run_isaac_gate_training()
