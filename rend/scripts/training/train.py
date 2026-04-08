# rend/scripts/training/train.py
# =============================================================================
# THE REND — REINFORCEMENT LEARNING TRAINER (ISAAC LAB LEVEL)
# =============================================================================
# Updated with WandB and Tensorboard support for professional telemetry.

import argparse
import torch
import gymnasium as gym
from rend.sdk.config import SovereignConfig
from rend.sdk.registry import register_sovereign_envs
from rend.world_model.trainer import DreamerTrainer

try:
    import wandb
    WANDB_AVAILABLE = True
except ImportError:
    WANDB_AVAILABLE = False

def main():
    parser = argparse.ArgumentParser(description="Train Sovereign RL Agents in The Rend.")
    parser.add_argument("--task", type=str, default="Rend-Humanoid-v0", help="Task name")
    parser.add_argument("--num_envs", type=int, default=8, help="Parallel environments")
    parser.add_argument("--seed", type=int, default=42, help="Random seed")
    parser.add_argument("--use_wandb", action="store_true", help="Enable WandB logging")
    parser.add_argument("--project", type=str, default="the-rend", help="WandB project name")
    args = parser.parse_args()

    # 1. Initialization
    register_sovereign_envs()
    torch.manual_seed(args.seed)
    
    if args.use_wandb and WANDB_AVAILABLE:
        wandb.init(project=args.project, config=vars(args))
        print("[WANDB] TELEMETRY CHANNEL OPEN.")

    # 2. Execution
    trainer = DreamerTrainer(num_envs=args.num_envs)
    
    print("UI SOVEREIGN ONLINE — INITIATING TRAINING LOOP...")
    
    for i in range(50):
        trainer.collect_data(steps=20)
        loss = trainer.train_step()
        
        # Professional Telemetry
        if args.use_wandb and WANDB_AVAILABLE:
            wandb.log({"train/loss": loss, "iteration": i})
            
        print(f" ITERATION {i:03} | LOSS: {loss:.4f}")

if __name__ == "__main__":
    main()
